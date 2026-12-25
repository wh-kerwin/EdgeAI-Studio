import * as Comlink from 'comlink'
import type { BackendType, LoadProgress } from '@/types/model'
import type { VisionWorkerApi } from '@/workers/vision.worker'
import type { EmbeddingWorkerApi } from '@/workers/embedding.worker'
import type { WorkerKind } from '@/types/worker'

type Remote<T> = Comlink.Remote<T>

/**
 * Worker 管理器（PRD 3.4）。
 * Vue 组件不直接创建模型实例，统一通过 WorkerService 访问 Worker 内的 ModelManager。
 * Comlink 负责请求 / 响应 ID 对应、Transferable 与错误传递。
 */
class WorkerService {
  private vision: Remote<VisionWorkerApi> | null = null
  private embedding: Remote<EmbeddingWorkerApi> | null = null
  private terminating = false

  getVision(): Remote<VisionWorkerApi> {
    if (!this.vision) {
      const worker = new Worker(new URL('../workers/vision.worker.ts', import.meta.url), {
        type: 'module',
        name: 'edgeai-vision-worker',
      })
      this.vision = Comlink.wrap<VisionWorkerApi>(worker)
    }
    return this.vision
  }

  getEmbedding(): Remote<EmbeddingWorkerApi> {
    if (!this.embedding) {
      const worker = new Worker(new URL('../workers/embedding.worker.ts', import.meta.url), {
        type: 'module',
        name: 'edgeai-embedding-worker',
      })
      this.embedding = Comlink.wrap<EmbeddingWorkerApi>(worker)
    }
    return this.embedding
  }

  /** 包装进度回调，避免普通函数无法结构化克隆 */
  proxyProgress(onProgress?: (p: LoadProgress) => void) {
    return onProgress ? Comlink.proxy(onProgress) : undefined
  }

  async dispose(kind?: WorkerKind | 'all'): Promise<void> {
    this.terminating = true
    try {
      if (!kind || kind === 'all' || kind === 'vision') {
        await this.vision?.dispose().catch(() => undefined)
        this.vision = null
      }
      if (!kind || kind === 'all' || kind === 'embedding') {
        await this.embedding?.unload().catch(() => undefined)
        this.embedding = null
      }
    } finally {
      this.terminating = false
    }
  }

  /** Worker 异常后的恢复：丢弃旧引用，下次调用时重新创建 */
  reset(kind: WorkerKind): void {
    if (kind === 'vision') this.vision = null
    else this.embedding = null
  }

  get isTerminating(): boolean {
    return this.terminating
  }
}

export const workerService = new WorkerService()
export type { BackendType }
