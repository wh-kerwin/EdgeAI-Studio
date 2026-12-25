import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { chatService } from '@/services/chat.service'
import { ragService } from '@/services/rag.service'
import { storageService } from '@/services/storage.service'
import { buildToolDefinitions, registerBuiltinTools, registerDocumentSearchTool } from '@/services/tools'
import { ToolRegistry } from '@/core/registry/ToolRegistry'
import { getModelDefinition, listModels } from '@/core/model-manager/model-registry'
import type { BackendType, LoadProgress, ModelStatus } from '@/types/model'
import type { ChatMessage, ChatSession, Citation, ToolCallRecord } from '@/types/chat'
import { createId } from '@/utils/format'
import { markdownToPlainText } from '@/utils/markdown'

export interface ChatGenerateOptions {
  useRag?: boolean
  onCitations?: (citations: Citation[]) => void
}

const SYSTEM_PROMPT =
  '你是 EdgeAI Studio 的本地 AI 助手，全部推理均运行在当前浏览器中。' +
  '回答请使用 Markdown，必要时给出要点列表。' +
  '如果调用了工具，请在最终回答中说明工具返回的结果。'

/**
 * 对话 Store：会话管理、流式输出、中断、重试、RAG 上下文与工具调用。
 */
export const useChatStore = defineStore('chat', () => {
  const sessions = ref<ChatSession[]>([])
  const messages = ref<ChatMessage[]>([])
  const activeSessionId = ref<string | null>(null)
  const llmStatus = ref<Record<string, ModelStatus>>({})
  const llmProgress = ref<LoadProgress | null>(null)
  const streaming = ref(false)
  const error = ref<string | null>(null)
  const registry = new ToolRegistry()

  registerBuiltinTools(registry)
  registerDocumentSearchTool(registry, {
    search: (query, topK) => ragService.search(query, topK),
  })

  const activeSession = computed(() => sessions.value.find((s) => s.id === activeSessionId.value) ?? null)
  const loadedModelId = computed(() => chatService.loadedModelId)
  const isModelReady = computed(() => chatService.isLoaded)
  const toolDefinitions = computed(() => buildToolDefinitions(registry))

  async function loadSessions(): Promise<void> {
    sessions.value = await storageService.listSessions()
    if (!activeSessionId.value && sessions.value.length) {
      await switchSession(sessions.value[0]!.id)
    }
  }

  async function createSession(modelId: string, title = '新会话'): Promise<ChatSession> {
    const session: ChatSession = {
      id: createId('session'),
      title,
      modelId,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }
    sessions.value.unshift(session)
    await storageService.saveSession(session)
    await switchSession(session.id)
    return session
  }

  async function switchSession(sessionId: string): Promise<void> {
    if (streaming.value) interrupt()
    activeSessionId.value = sessionId
    messages.value = await storageService.listMessages(sessionId)
  }

  async function deleteSession(sessionId: string): Promise<void> {
    await storageService.deleteSession(sessionId)
    sessions.value = sessions.value.filter((s) => s.id !== sessionId)
    if (activeSessionId.value === sessionId) {
      const next = sessions.value[0]
      activeSessionId.value = next?.id ?? null
      messages.value = next ? await storageService.listMessages(next.id) : []
    }
  }

  async function clearContext(): Promise<void> {
    if (!activeSessionId.value) return
    await storageService.clearSessionMessages(activeSessionId.value)
    messages.value = []
  }

  async function loadModel(
    modelId: string,
    _backend?: BackendType | 'auto',
    onProgress?: (p: LoadProgress) => void,
  ): Promise<void> {
    const definition = getModelDefinition(modelId)
    if (!definition) throw new Error(`未知模型: ${modelId}`)
    llmStatus.value = { ...llmStatus.value, [modelId]: 'LOADING' }
    try {
      await chatService.loadModel(definition, (p) => {
        llmProgress.value = p
        onProgress?.(p)
      })
      llmStatus.value = { ...llmStatus.value, [modelId]: 'READY' }
    } catch (err) {
      llmStatus.value = { ...llmStatus.value, [modelId]: 'ERROR' }
      error.value = err instanceof Error ? err.message : String(err)
      throw err
    } finally {
      llmProgress.value = null
    }
  }

  async function unloadModel(): Promise<void> {
    await chatService.unload()
    llmStatus.value = {}
  }

  async function generate(query: string, options: ChatGenerateOptions = {}): Promise<void> {
    if (!activeSessionId.value) {
      const modelId = listModels('llm')[0]?.id ?? ''
      await createSession(modelId, query.slice(0, 20))
    }
    const sessionId = activeSessionId.value!
    error.value = null

    // RAG 检索：把命中片段作为上下文注入最后一条用户消息
    let citations: Citation[] = []
    let context = ''
    if (options.useRag) {
      const results = await ragService.search(query, 4)
      citations = results.map((r) => ({
        documentId: r.documentId,
        documentName: r.documentName,
        chunkIndex: r.chunkIndex,
        snippet: r.content.slice(0, 120),
        score: r.score,
      }))
      context = ragService.buildContext(query, results)
    }

    await appendMessage(sessionId, 'user', query)
    options.onCitations?.(citations)

    const assistant = await appendMessage(sessionId, 'assistant', '', { citations })
    streaming.value = true

    try {
      await chatService.generate(buildRequestMessages(context), {
        onToken: (token) => {
          assistant.content += token
          messages.value = [...messages.value]
        },
      })

      // 简单工具调用协议：模型输出 ```tool-call 代码块时执行白名单工具并继续生成
      const toolCalls = await tryExecuteToolCalls(assistant.content)
      if (toolCalls.length) {
        assistant.toolCalls = toolCalls
        await finalizeMessage(sessionId, assistant)
        const toolContext = toolCalls
          .map((call) => `工具 ${call.name} 返回：${call.success ? call.result : `失败（${call.result}）`}`)
          .join('\n')
        const followUp = await appendMessage(sessionId, 'assistant', '', { toolCalls, citations })
        await chatService.generate(buildRequestMessages(`${context}\n\n${toolContext}`), {
          onToken: (token) => {
            followUp.content += token
            messages.value = [...messages.value]
          },
        })
        await finalizeMessage(sessionId, followUp)
      } else {
        await finalizeMessage(sessionId, assistant)
      }
      await touchSession(sessionId, query)
    } catch (err) {
      assistant.content = assistant.content || '（生成失败）'
      await storageService.saveMessage(assistant)
      error.value = err instanceof Error ? err.message : String(err)
    } finally {
      streaming.value = false
    }
  }

  async function regenerate(): Promise<void> {
    if (streaming.value) return
    const lastUser = [...messages.value].reverse().find((m) => m.role === 'user')
    if (!lastUser) return
    const lastAssistant = [...messages.value].reverse().find((m) => m.role === 'assistant')
    if (lastAssistant) await storageService.deleteMessage(lastAssistant.id)
    messages.value = messages.value.filter((m) => m.id !== lastAssistant?.id)
    await generate(lastUser.content)
  }

  function interrupt(): void {
    chatService.interrupt()
    streaming.value = false
  }

  async function tryExecuteToolCalls(content: string): Promise<ToolCallRecord[]> {
    const blocks = [...content.matchAll(/```tool-call\s*\n([\s\S]*?)```/g)]
    if (!blocks.length) return []
    const calls: ToolCallRecord[] = []
    for (const match of blocks) {
      try {
        const parsed = JSON.parse(match[1] ?? '') as { name?: string; arguments?: Record<string, unknown> }
        if (!parsed.name) continue
        const result = await registry.execute(parsed.name, parsed.arguments ?? {})
        calls.push({
          name: parsed.name,
          arguments: parsed.arguments ?? {},
          result: result.success ? JSON.stringify(result.data ?? '') : result.error ?? '执行失败',
          success: result.success,
        })
      } catch {
        // 工具调用解析失败时忽略，避免阻塞对话
      }
    }
    return calls
  }

  async function appendMessage(
    sessionId: string,
    role: ChatMessage['role'],
    content: string,
    extra: Partial<ChatMessage> = {},
  ): Promise<ChatMessage> {
    const message: ChatMessage = {
      id: createId('msg'),
      sessionId,
      role,
      content,
      createdAt: Date.now(),
      ...extra,
    }
    messages.value = [...messages.value, message]
    await storageService.saveMessage(message)
    return message
  }

  async function finalizeMessage(sessionId: string, message: ChatMessage): Promise<void> {
    message.content = message.content || '（空回复）'
    await storageService.saveMessage(message)
    await touchSession(sessionId, '')
  }

  async function touchSession(sessionId: string, query: string): Promise<void> {
    const session = sessions.value.find((s) => s.id === sessionId)
    if (!session) return
    session.updatedAt = Date.now()
    if (query && (!session.title || session.title === '新会话')) {
      session.title = markdownToPlainText(query).slice(0, 24) || '新会话'
    }
    await storageService.saveSession(session)
  }

  function buildRequestMessages(extraContext?: string): ChatMessage[] {
    const system: ChatMessage = {
      id: 'system',
      sessionId: activeSessionId.value ?? '',
      role: 'system',
      content: SYSTEM_PROMPT,
      createdAt: 0,
    }
    const history = messages.value
      .filter((m) => m.role !== 'tool' && m.content)
      .slice(-8)
      .map((m) => ({ ...m }))
    if (extraContext && history.length) {
      const last = history[history.length - 1]!
      history[history.length - 1] = {
        ...last,
        content: `${extraContext}\n\n${last.content}`,
      }
    }
    return [system, ...history]
  }

  return {
    sessions,
    messages,
    activeSessionId,
    llmStatus,
    llmProgress,
    streaming,
    error,
    activeSession,
    loadedModelId,
    isModelReady,
    toolDefinitions,
    loadSessions,
    createSession,
    switchSession,
    deleteSession,
    clearContext,
    loadModel,
    unloadModel,
    generate,
    regenerate,
    interrupt,
  }
})
