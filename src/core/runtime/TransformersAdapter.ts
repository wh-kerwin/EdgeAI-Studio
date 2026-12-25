import { env, pipeline, RawImage } from '@huggingface/transformers'
import type { BackendType, LoadProgress, ModelDefinition } from '@/types/model'
import type {
  DetectionOutput,
  EmbeddingOutput,
  RuntimeAdapter,
  RuntimeConfig,
  RuntimeOutput,
  VisionInput,
} from './RuntimeAdapter'

type DType = 'q8' | 'fp32' | 'fp16' | 'q4f16'

// 仅从远端加载模型，并启用浏览器 Cache Storage 缓存
env.allowLocalModels = false
env.useBrowserCache = true

/**
 * Transformers.js 适配器。
 * 支持图片分类 / 目标检测 / 文本向量化，执行设备可选 webgpu 或 wasm。
 */
export class TransformersAdapter implements RuntimeAdapter<VisionInput> {
  readonly id: string
  readonly definition: ModelDefinition
  backend: BackendType | null = null
  private pipe: any = null
  private config: RuntimeConfig = { backend: 'auto' }
  private _isLoaded = false

  constructor(definition: ModelDefinition) {
    this.id = definition.id
    this.definition = definition
  }

  get isLoaded(): boolean {
    return this._isLoaded
  }

  async init(config: RuntimeConfig): Promise<void> {
    this.config = { ...this.config, ...config }
  }

  async loadModel(definition: ModelDefinition, config?: RuntimeConfig): Promise<void> {
    const task = definition.pipelineTask
    if (!task || !definition.repo) {
      throw new Error(`模型 ${definition.id} 缺少 pipelineTask 或 repo 配置`)
    }
    if (config) await this.init(config)

    const device = await resolveDevice(this.config.backend, definition)
    this.backend = device

    const onProgress = this.config.onProgress
    this.pipe = await pipeline(task, definition.repo, {
      device,
      dtype: (definition.dtype ?? (device === 'webgpu' ? 'fp32' : 'q8')) as DType,
      progress_callback: (data: Record<string, unknown>) => {
        if (!onProgress) return
        onProgress(normalizeProgress(data))
      },
    })
    this._isLoaded = true
  }

  async predict(input: VisionInput): Promise<RuntimeOutput> {
    if (!this.pipe) throw new Error(`模型 ${this.id} 尚未加载`)
    if (input.kind !== 'image') throw new Error('TransformersAdapter 当前仅接受图片输入')

    const image = await RawImage.fromBlob(input.blob)
    const output = await this.pipe(image)
    if (this.definition.pipelineTask === 'object-detection') {
      return { kind: 'detection', items: normalizeDetections(output) }
    }
    return { kind: 'classification', items: normalizeClassifications(output) }
  }

  async unloadModel(): Promise<void> {
    this.pipe = null
    this._isLoaded = false
    this.backend = null
  }

  async dispose(): Promise<void> {
    await this.unloadModel()
  }

  /** 单独暴露给 Embedding Worker 使用 */
  async embedTexts(texts: string[]): Promise<EmbeddingOutput> {
    if (!this.pipe) throw new Error(`模型 ${this.id} 尚未加载`)
    const output = await this.pipe(texts, { pooling: 'mean', normalize: true })
    const embeddings: number[][] = (output as any).tolist()
    return { kind: 'embedding', embeddings }
  }
}

async function resolveDevice(
  preference: BackendType | 'auto',
  definition: ModelDefinition,
): Promise<BackendType> {
  if (preference === 'webgpu') {
    if (!definition.supportsWebGPU) throw new Error(`模型 ${definition.name} 不支持 WebGPU`)
    return 'webgpu'
  }
  if (preference === 'wasm') return 'wasm'

  if (definition.supportsWebGPU && typeof navigator !== 'undefined' && 'gpu' in navigator) {
    try {
      const adapter = await navigator.gpu.requestAdapter()
      if (adapter) return 'webgpu'
    } catch {
      // 降级到 WASM
    }
  }
  return 'wasm'
}

function normalizeProgress(data: Record<string, unknown>): LoadProgress {
  const file = String(data.file ?? '')
  const progress = typeof data.progress === 'number' ? data.progress : 0
  const status = String(data.status ?? 'loading')
  return {
    progress: Math.round(Math.min(100, progress)),
    loaded: Number(data.loaded ?? 0),
    total: Number(data.total ?? 0),
    status: status === 'progress' ? file : status,
  }
}

function normalizeClassifications(output: unknown): { label: string; score: number }[] {
  const items = Array.isArray(output) ? output : [output]
  return items
    .map((item) => ({
      label: String((item as any).label ?? 'unknown'),
      score: Number((item as any).score ?? 0),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 10)
}

function normalizeDetections(output: unknown): DetectionOutput['items'] {
  const items = Array.isArray(output) ? output : [output]
  return items
    .map((item) => {
      const box = (item as any).box ?? {}
      const xmin = Number(box.xmin ?? 0)
      const ymin = Number(box.ymin ?? 0)
      return {
        label: String((item as any).label ?? 'unknown'),
        score: Number((item as any).score ?? 0),
        box: {
          x: xmin,
          y: ymin,
          width: Math.max(0, Number(box.xmax ?? 0) - xmin),
          height: Math.max(0, Number(box.ymax ?? 0) - ymin),
        },
      }
    })
    .sort((a, b) => b.score - a.score)
}
