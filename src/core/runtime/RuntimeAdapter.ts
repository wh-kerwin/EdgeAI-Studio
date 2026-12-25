import type { BackendType, LoadProgress, ModelDefinition } from '@/types/model'

export interface RuntimeConfig {
  /** 'auto' 时优先 WebGPU，失败降级 WASM */
  backend: BackendType | 'auto'
  /**
   * 进度回调。Worker 中使用时通过 Comlink 的 proxy 包裹，
   * 因此这里限制为单参数函数，避免结构化克隆失败。
   */
  onProgress?: (progress: LoadProgress) => void
}

export interface TextEmbeddingInput {
  kind: 'text'
  texts: string[]
}

export interface ImageInput {
  kind: 'image'
  blob: Blob
}

export type VisionInput = ImageInput

export interface ClassificationOutput {
  kind: 'classification'
  items: { label: string; score: number }[]
}

export interface DetectionOutput {
  kind: 'detection'
  items: {
    label: string
    score: number
    box: { x: number; y: number; width: number; height: number }
  }[]
}

export interface EmbeddingOutput {
  kind: 'embedding'
  embeddings: number[][]
}

export type RuntimeOutput = ClassificationOutput | DetectionOutput | EmbeddingOutput

/**
 * 统一推理适配层（PRD 3.3）。
 * UI 层不直接接触底层模型实例，统一通过 RuntimeAdapter -> ModelManager 访问。
 */
export interface RuntimeAdapter<TInput extends VisionInput | TextEmbeddingInput = VisionInput> {
  readonly id: string
  readonly definition: ModelDefinition
  readonly backend: BackendType | null
  readonly isLoaded: boolean

  init(config: RuntimeConfig): Promise<void>
  loadModel(definition: ModelDefinition, config?: RuntimeConfig): Promise<void>
  predict(input: TInput): Promise<RuntimeOutput>
  unloadModel(): Promise<void>
  dispose(): Promise<void>
}
