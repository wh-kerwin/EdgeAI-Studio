import * as ort from 'onnxruntime-web'
import type { BackendType, LoadProgress, ModelDefinition } from '@/types/model'
import type { RuntimeAdapter, RuntimeConfig, RuntimeOutput, VisionInput } from './RuntimeAdapter'

/**
 * ONNX Runtime Web 适配器。
 * 说明：
 * 1. wasm 运行时文件由 CDN 提供，主版本与 npm 依赖保持一致（^1）。
 * 2. 输入统一为 224x224 的 ImageNet 归一化张量，输出为 softmax 概率。
 * 3. 该适配器用于验证“同一模型、同一输入、不同执行后端”的性能对比。
 */
export class OnnxRuntimeAdapter implements RuntimeAdapter<VisionInput> {
  readonly id: string
  readonly definition: ModelDefinition
  backend: BackendType | null = null
  private session: ort.InferenceSession | null = null
  private labels: string[] = []
  private config: RuntimeConfig = { backend: 'auto' }
  private _isLoaded = false

  constructor(definition: ModelDefinition) {
    this.id = definition.id
    this.definition = definition
    ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1/dist/'
  }

  get isLoaded(): boolean {
    return this._isLoaded
  }

  async init(config: RuntimeConfig): Promise<void> {
    this.config = { ...this.config, ...config }
  }

  async loadModel(definition: ModelDefinition, config?: RuntimeConfig): Promise<void> {
    if (!definition.modelUrl) throw new Error(`模型 ${definition.id} 缺少 modelUrl`)
    if (config) await this.init(config)

    const backend = await this.resolveBackend(definition)
    this.backend = backend

    this.labels = await loadLabels(definition)
    this.config.onProgress?.({ progress: 5, loaded: 0, total: 0, status: 'init-session' })

    this.session = await ort.InferenceSession.create(definition.modelUrl, {
      executionProviders: [backend === 'webgpu' ? 'webgpu' : 'wasm'],
    })
    this.config.onProgress?.({ progress: 100, loaded: 1, total: 1, status: 'ready' })
    this._isLoaded = true
  }

  async predict(input: VisionInput): Promise<RuntimeOutput> {
    if (!this.session) throw new Error(`模型 ${this.id} 尚未加载`)
    if (input.kind !== 'image') throw new Error('OnnxRuntimeAdapter 仅接受图片输入')

    const tensor = await preprocessImage(input.blob, 224)
    const inputName = this.session.inputNames[0]
    const feeds: Record<string, ort.Tensor> = { [inputName]: tensor }
    const results = await this.session.run(feeds)
    const output = results[this.session.outputNames[0]]
    if (!output) throw new Error('ONNX 推理未返回输出')

    const probabilities = softmax(Array.from(output.data as Float32Array))
    const items = topK(probabilities, this.labels, 10)
    return { kind: 'classification', items }
  }

  async unloadModel(): Promise<void> {
    await this.session?.release()
    this.session = null
    this.labels = []
    this.backend = null
    this._isLoaded = false
  }

  async dispose(): Promise<void> {
    await this.unloadModel()
  }

  private async resolveBackend(definition: ModelDefinition): Promise<BackendType> {
    if (this.config.backend === 'webgpu') {
      if (!definition.supportsWebGPU) throw new Error(`模型 ${definition.name} 不支持 WebGPU`)
      return 'webgpu'
    }
    if (this.config.backend === 'wasm') return 'wasm'
    if (typeof navigator !== 'undefined' && 'gpu' in navigator) {
      try {
        if (await navigator.gpu.requestAdapter()) return 'webgpu'
      } catch {
        // 降级到 WASM
      }
    }
    return 'wasm'
  }
}

async function loadLabels(definition: ModelDefinition): Promise<string[]> {
  if (!definition.labelsUrl) throw new Error(`模型 ${definition.id} 缺少 labelsUrl`)
  const response = await fetch(definition.labelsUrl)
  if (!response.ok) throw new Error(`标签下载失败: ${response.status}`)
  const config = await response.json()
  if (config.id2label) {
    const entries = Object.entries(config.id2label as Record<string, string>)
    return entries
      .sort((a, b) => Number(a[0]) - Number(b[0]))
      .map(([, label]) => label)
  }
  if (Array.isArray(config)) return config.map(String)
  throw new Error('标签文件格式不支持')
}

/**
 * 图片预处理：等比缩放 + 中心裁剪 + ImageNet 归一化 + NCHW 排列。
 * 使用 OffscreenCanvas / createImageBitmap，可在 Worker 中执行。
 */
async function preprocessImage(blob: Blob, size: number): Promise<ort.Tensor> {
  const bitmap = await createImageBitmap(blob)
  const canvas = new OffscreenCanvas(size, size)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('无法创建 OffscreenCanvas 上下文')

  const scale = Math.max(size / bitmap.width, size / bitmap.height)
  const sw = bitmap.width * scale
  const sh = bitmap.height * scale
  ctx.drawImage(bitmap, (size - sw) / 2, (size - sh) / 2, sw, sh)
  bitmap.close()

  const { data } = ctx.getImageData(0, 0, size, size)
  const mean = [0.485, 0.456, 0.406]
  const std = [0.229, 0.224, 0.225]
  const pixelCount = size * size
  const tensorData = new Float32Array(3 * pixelCount)
  for (let i = 0; i < pixelCount; i++) {
    const r = data[i * 4]! / 255
    const g = data[i * 4 + 1]! / 255
    const b = data[i * 4 + 2]! / 255
    tensorData[i] = (r - mean[0]!) / std[0]!
    tensorData[pixelCount + i] = (g - mean[1]!) / std[1]!
    tensorData[2 * pixelCount + i] = (b - mean[2]!) / std[2]!
  }
  return new ort.Tensor('float32', tensorData, [1, 3, size, size])
}

function softmax(values: number[]): number[] {
  const max = Math.max(...values)
  const exps = values.map((v) => Math.exp(v - max))
  const sum = exps.reduce((acc, v) => acc + v, 0)
  return exps.map((v) => v / sum)
}

function topK(probabilities: number[], labels: string[], k: number): { label: string; score: number }[] {
  return probabilities
    .map((score, index) => ({ label: labels[index] ?? `class_${index}`, score }))
    .sort((a, b) => b.score - a.score)
    .slice(0, k)
}

export type { LoadProgress }
