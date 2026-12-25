import type { BackendType, LoadProgress, ModelDefinition, ModelRecord, ModelStatus } from '@/types/model'
import type { RuntimeAdapter, VisionInput } from '@/core/runtime/RuntimeAdapter'
import { OnnxRuntimeAdapter } from '@/core/runtime/OnnxRuntimeAdapter'
import { TransformersAdapter } from '@/core/runtime/TransformersAdapter'

export type StatusListener = (record: ModelRecord) => void

/**
 * 模型生命周期管理器（PRD 2.2）。
 * 设计约束：
 * 1. 单 Worker 内同一时刻仅驻留一个模型，避免显存 / 内存竞争；
 * 2. UI 不直接持有模型实例，统一通过 ModelManager 调用；
 * 3. 状态流转：NOT_LOADED -> DOWNLOADING -> LOADING -> READY -> RUNNING -> UNLOADING。
 */
export class ModelManager {
  private adapters = new Map<string, RuntimeAdapter>()
  private records = new Map<string, ModelRecord>()
  private listeners = new Set<StatusListener>()
  private residentModelId: string | null = null

  constructor(definitions: ModelDefinition[]) {
    definitions.forEach((definition) => {
      this.records.set(definition.id, {
        definition,
        status: 'NOT_LOADED',
        backend: null,
        inferenceCount: 0,
      })
    })
  }

  subscribe(listener: StatusListener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  listRecords(): ModelRecord[] {
    return [...this.records.values()]
  }

  getRecord(modelId: string): ModelRecord | undefined {
    return this.records.get(modelId)
  }

  getResidentModelId(): string | null {
    return this.residentModelId
  }

  async loadModel(
    modelId: string,
    options: {
      backend?: BackendType | 'auto'
      onProgress?: (progress: LoadProgress) => void
    } = {},
  ): Promise<ModelRecord> {
    const record = this.records.get(modelId)
    if (!record) throw new Error(`未注册的模型: ${modelId}`)

    const existing = this.adapters.get(modelId)
    if (this.residentModelId === modelId && existing?.isLoaded) {
      // 已加载且未要求切换后端时直接复用，避免重复下载 / 初始化
      if (!options.backend || options.backend === 'auto' || existing.backend === options.backend) {
        return this.patch(modelId, { status: 'READY' })
      }
      // 后端切换：先卸载再按新后端重新加载
      await this.unloadModel(modelId)
    }

    // 单模型驻留策略：切换前先释放当前模型
    if (this.residentModelId && this.residentModelId !== modelId) {
      await this.unloadModel(this.residentModelId)
    }

    this.patch(modelId, { status: 'LOADING', lastError: undefined })
    const adapter = this.createAdapter(record.definition)
    this.adapters.set(modelId, adapter)

    try {
      await adapter.init({ backend: options.backend ?? 'auto' })
      await adapter.loadModel(record.definition, {
        backend: options.backend ?? 'auto',
        onProgress: (progress) => {
          this.patch(modelId, {
            status: progress.progress >= 100 ? 'LOADING' : 'DOWNLOADING',
            progress,
          })
          options.onProgress?.(progress)
        },
      })
      this.residentModelId = modelId
      return this.patch(modelId, {
        status: 'READY',
        backend: adapter.backend,
        loadedAt: Date.now(),
        progress: undefined,
      })
    } catch (error) {
      this.adapters.delete(modelId)
      this.residentModelId = null
      this.patch(modelId, {
        status: 'ERROR',
        lastError: error instanceof Error ? error.message : String(error),
      })
      throw error
    }
  }

  async predict(modelId: string, input: VisionInput) {
    const adapter = this.adapters.get(modelId)
    if (!adapter?.isLoaded) throw new Error(`模型 ${modelId} 未加载`)
    this.patch(modelId, { status: 'RUNNING' })
    const startedAt = performance.now()
    try {
      const output = await adapter.predict(input)
      const record = this.records.get(modelId)
      this.patch(modelId, {
        status: 'READY',
        inferenceCount: (record?.inferenceCount ?? 0) + 1,
      })
      return { output, duration: performance.now() - startedAt }
    } catch (error) {
      this.patch(modelId, {
        status: 'ERROR',
        lastError: error instanceof Error ? error.message : String(error),
      })
      throw error
    }
  }

  async unloadModel(modelId: string): Promise<void> {
    this.patch(modelId, { status: 'UNLOADING' })
    const adapter = this.adapters.get(modelId)
    try {
      await adapter?.unloadModel()
    } finally {
      this.adapters.delete(modelId)
      if (this.residentModelId === modelId) this.residentModelId = null
      this.patch(modelId, { status: 'NOT_LOADED', backend: null, progress: undefined })
    }
  }

  async unloadAll(): Promise<void> {
    const ids = [...this.adapters.keys()]
    for (const id of ids) {
      await this.unloadModel(id)
    }
  }

  async disposeAll(): Promise<void> {
    for (const adapter of this.adapters.values()) {
      await adapter.dispose()
    }
    this.adapters.clear()
    this.residentModelId = null
    this.records.forEach((record) => {
      this.patch(record.definition.id, { status: 'NOT_LOADED', backend: null })
    })
  }

  private createAdapter(definition: ModelDefinition): RuntimeAdapter {
    switch (definition.runtime) {
      case 'onnx':
        return new OnnxRuntimeAdapter(definition)
      case 'transformers':
        return new TransformersAdapter(definition)
      default:
        throw new Error(`Runtime ${definition.runtime} 不支持在 ModelManager 中加载`)
    }
  }

  private patch(modelId: string, partial: Partial<ModelRecord> & { status?: ModelStatus }): ModelRecord {
    const record = this.records.get(modelId)
    if (!record) throw new Error(`未注册的模型: ${modelId}`)
    const next: ModelRecord = { ...record, ...partial }
    this.records.set(modelId, next)
    this.listeners.forEach((listener) => listener(next))
    return next
  }
}
