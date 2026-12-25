/** 模型分类 */
export type ModelCategory = 'vision' | 'nlp' | 'embedding' | 'llm' | 'ocr'

/** 底层推理引擎 */
export type ModelRuntime = 'onnx' | 'transformers' | 'webllm'

/** 模型生命周期状态（与 PRD 2.2 一致） */
export type ModelStatus =
  | 'NOT_LOADED'
  | 'DOWNLOADING'
  | 'LOADING'
  | 'READY'
  | 'RUNNING'
  | 'ERROR'
  | 'UNLOADING'

/** 推理执行后端 */
export type BackendType = 'webgpu' | 'wasm'

/** 具体任务类型，用于选择 Transformers.js pipeline */
export type PipelineTask =
  | 'image-classification'
  | 'object-detection'
  | 'feature-extraction'
  | 'text-classification'

/** 模型输入形态 */
export type ModelInput = 'image' | 'text' | 'chat'

export interface LoadProgress {
  /** 0-100 */
  progress: number
  loaded: number
  total: number
  status: string
}

/** 静态模型定义：注册表中的“商品”，不包含运行时状态 */
export interface ModelDefinition {
  id: string
  name: string
  description: string
  category: ModelCategory
  runtime: ModelRuntime
  /** Transformers.js / WebLLM 模型仓库 */
  repo?: string
  /** ONNX 权重地址（runtime = onnx 时必填） */
  modelUrl?: string
  /** 标签来源：config.json 中 id2label 或纯文本列表 */
  labelsUrl?: string
  pipelineTask?: PipelineTask
  input: ModelInput
  /** 估算模型体积（MB） */
  sizeMB: number
  version: string
  license: string
  /** 是否支持 WebGPU */
  supportsWebGPU: boolean
  /** 是否支持 WASM */
  supportsWasm: boolean
  /** 推荐/默认的 dtype，影响体积与精度 */
  dtype?: string
  tags?: string[]
}

/** 运行时状态记录 */
export interface ModelRecord {
  definition: ModelDefinition
  status: ModelStatus
  backend: BackendType | null
  loadedAt?: number
  loadDurationMs?: number
  inferenceCount: number
  lastError?: string
  progress?: LoadProgress
}

export interface BackendCapability {
  webgpu: boolean
  wasm: boolean
  /** WebGPU adapter 信息，仅在支持时存在 */
  adapterInfo?: {
    vendor?: string
    architecture?: string
    description?: string
  }
  /** 实际 GPU 型号通常无法读取，仅作参考 */
  isEstimated: boolean
}
