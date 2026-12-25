import * as webllm from '@mlc-ai/web-llm'
import type { LoadProgress, ModelDefinition } from '@/types/model'
import type { ChatMessage } from '@/types/chat'

export interface ChatGenerationOptions {
  temperature?: number
  maxTokens?: number
  signal?: AbortSignal
  onToken?: (token: string) => void
}

export interface ToolSpec {
  name: string
  description: string
  parameters: Record<string, unknown>
}

/**
 * WebLLM 适配器（主线程运行）。
 * 说明：WebLLM 内部自行维护 Worker 池，不能再嵌套到业务 Worker 中，
 * 因此 LLM 引擎在主线程由 ChatService 直接管理，视觉 / 向量模型仍在 Worker 中运行。
 */
export class WebLLMAdapter {
  private engine: webllm.MLCEngineInterface | null = null
  private _modelId: string | null = null
  private _isLoaded = false

  get isLoaded(): boolean {
    return this._isLoaded
  }

  get modelId(): string | null {
    return this._modelId
  }

  async init(): Promise<void> {
    if (!this.engine) {
      // 先以最小模型创建引擎，后续按需 reload 到目标模型
      this.engine = await webllm.CreateMLCEngine('SmolLM2-360M-Instruct-q4f16_1-MLC', {
        initProgressCallback: () => undefined,
      })
      this._modelId = 'SmolLM2-360M-Instruct-q4f16_1-MLC'
      this._isLoaded = true
    }
  }

  async loadModel(
    definition: ModelDefinition,
    onProgress?: (progress: LoadProgress) => void,
  ): Promise<void> {
    const modelId = definition.repo
    if (!modelId) throw new Error(`模型 ${definition.id} 缺少 repo 配置`)
    if (!definition.supportsWebGPU) {
      throw new Error(`模型 ${definition.name} 需要 WebGPU 支持`)
    }

    if (!this.engine) {
      this.engine = await webllm.CreateMLCEngine(modelId, {
        initProgressCallback: (report: webllm.InitProgressReport) => {
          onProgress?.(toLoadProgress(report))
        },
      })
    } else if (this._modelId !== modelId) {
      this.engine.setInitProgressCallback((report: webllm.InitProgressReport) => {
        onProgress?.(toLoadProgress(report))
      })
      await this.engine.reload(modelId)
    }
    this._modelId = modelId
    this._isLoaded = true
  }

  async *generateStream(
    messages: ChatMessage[],
    options: ChatGenerationOptions = {},
  ): AsyncGenerator<string> {
    if (!this.engine) throw new Error('LLM 引擎尚未初始化')
    const request = messages
      .filter((m) => m.role !== 'tool')
      .map((m) => ({ role: m.role, content: m.content }))

    const stream = await this.engine.chatCompletion({
      messages: request as webllm.ChatCompletionMessageParam[],
      stream: true,
      temperature: options.temperature ?? 0.7,
      max_tokens: options.maxTokens ?? 1024,
    })

    for await (const chunk of stream) {
      if (options.signal?.aborted) {
        this.engine.interruptGenerate()
        break
      }
      const token = chunk.choices[0]?.delta?.content ?? ''
      if (token) {
        options.onToken?.(token)
        yield token
      }
    }
  }

  interrupt(): void {
    this.engine?.interruptGenerate()
  }

  async unload(): Promise<void> {
    await this.engine?.unload()
    this._modelId = null
    this._isLoaded = false
  }

  async dispose(): Promise<void> {
    await this.engine?.unload()
    this.engine = null
    this._modelId = null
    this._isLoaded = false
  }
}

function toLoadProgress(report: webllm.InitProgressReport): LoadProgress {
  const [loadedText, totalText] = report.text.split('/')
  const parseMb = (text?: string) => {
    const value = parseFloat((text ?? '').replace(/[^\d.]/g, ''))
    return Number.isNaN(value) ? 0 : value
  }
  const loaded = parseMb(loadedText)
  const total = parseMb(totalText)
  return {
    progress: total > 0 ? Math.round((loaded / total) * 100) : 0,
    loaded,
    total,
    status: report.text,
  }
}

export function toWebLLMTools(specs: ToolSpec[]): webllm.ChatCompletionTool[] {
  return specs.map((spec) => ({
    type: 'function' as const,
    function: {
      name: spec.name,
      description: spec.description,
      parameters: spec.parameters as Record<string, unknown>,
    },
  }))
}

export type { webllm }
