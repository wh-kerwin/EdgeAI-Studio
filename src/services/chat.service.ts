import { WebLLMAdapter } from '@/core/runtime/WebLLMAdapter'
import { TaskScheduler } from '@/core/scheduler/TaskScheduler'
import type { LoadProgress, ModelDefinition } from '@/types/model'
import type { ChatMessage } from '@/types/chat'

export interface ChatGenerateOptions {
  temperature?: number
  maxTokens?: number
  signal?: AbortSignal
  onToken?: (token: string) => void
}

/**
 * 本地 LLM 对话服务。
 * 模型实例由 WebLLMAdapter 管理，生成任务经 TaskScheduler 串行调度。
 */
class ChatService {
  private adapter = new WebLLMAdapter()
  private scheduler = new TaskScheduler(1)

  get isLoaded(): boolean {
    return this.adapter.isLoaded
  }

  get loadedModelId(): string | null {
    return this.adapter.modelId
  }

  getScheduler(): TaskScheduler {
    return this.scheduler
  }

  async loadModel(definition: ModelDefinition, onProgress?: (p: LoadProgress) => void): Promise<void> {
    await this.scheduler.submit(
      () => this.adapter.loadModel(definition, onProgress),
      { type: 'llm-load', label: `加载 ${definition.name}` },
    )
  }

  async generate(messages: ChatMessage[], options: ChatGenerateOptions = {}): Promise<void> {
    return this.scheduler.submit(
      async () => {
        for await (const token of this.adapter.generateStream(messages, options)) {
          options.onToken?.(token)
        }
      },
      { type: 'chat', label: 'LLM 生成', signal: options.signal },
    )
  }

  interrupt(): void {
    this.adapter.interrupt()
  }

  async unload(): Promise<void> {
    await this.adapter.unload()
  }

  async dispose(): Promise<void> {
    await this.adapter.dispose()
  }
}

export const chatService = new ChatService()
