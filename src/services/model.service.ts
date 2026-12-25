import { listModels, getModelDefinition } from '@/core/model-manager/model-registry'
import type { BackendType, LoadProgress, ModelDefinition, ModelRecord } from '@/types/model'
import type { ClassificationOutput, DetectionOutput, RuntimeOutput } from '@/core/runtime/RuntimeAdapter'
import { workerService } from './worker.service'

export interface VisionPrediction {
  output: RuntimeOutput
  duration: number
  backend: BackendType | null
}

export interface ModelCacheInfo {
  cacheNames: string[]
  entryCount: number
  usageBytes: number
  quotaBytes: number
}

/**
 * 模型服务：主线程侧的统一入口。
 * 视觉 / 向量模型通过 Worker 运行，LLM 由 ChatService 管理。
 */
class ModelService {
  listDefinitions(): ModelDefinition[] {
    return listModels()
  }

  getDefinition(id: string): ModelDefinition | undefined {
    return getModelDefinition(id)
  }

  async loadVisionModel(
    modelId: string,
    backend: BackendType | 'auto',
    onProgress?: (p: LoadProgress) => void,
  ): Promise<void> {
    const worker = workerService.getVision()
    await worker.load(modelId, backend, workerService.proxyProgress(onProgress))
  }

  async predictVision(modelId: string, blob: Blob): Promise<VisionPrediction> {
    const worker = workerService.getVision()
    const result = await worker.predict(modelId, blob)
    const record = (await worker.getStatus()) as ModelRecord[]
    const current = record.find((item) => item.definition.id === modelId)
    return {
      output: result.output as RuntimeOutput,
      duration: result.duration,
      backend: current?.backend ?? null,
    }
  }

  async getVisionStatus(): Promise<ModelRecord[]> {
    return (await workerService.getVision().getStatus()) as ModelRecord[]
  }

  async unloadVisionModel(modelId: string): Promise<void> {
    await workerService.getVision().unload(modelId)
  }

  async loadEmbeddingModel(
    backend: BackendType | 'auto',
    onProgress?: (p: LoadProgress) => void,
  ): Promise<void> {
    await workerService.getEmbedding().load(backend, workerService.proxyProgress(onProgress))
  }

  async isEmbeddingLoaded(): Promise<boolean> {
    return workerService.getEmbedding().isLoaded()
  }

  async embedTexts(texts: string[]): Promise<number[][]> {
    return workerService.getEmbedding().embed(texts)
  }

  async unloadEmbeddingModel(): Promise<void> {
    await workerService.getEmbedding().unload()
  }

  async resetVisionWorker(): Promise<void> {
    workerService.reset('vision')
  }

  /** 统计浏览器缓存中的模型资源（尽力而为，不代表精确占用） */
  async getModelCacheInfo(): Promise<ModelCacheInfo> {
    const names = typeof caches !== 'undefined' ? await caches.keys() : []
    let entryCount = 0
    let usageBytes = 0
    for (const name of names) {
      const cache = await caches.open(name)
      const keys = await cache.keys()
      entryCount += keys.length
      for (const request of keys) {
        const response = await cache.match(request)
        if (!response) continue
        const length = Number(response.headers.get('content-length') ?? 0)
        if (length) usageBytes += length
      }
    }
    const estimate = await navigator.storage?.estimate?.()
    return {
      cacheNames: names,
      entryCount,
      usageBytes: estimate?.usage ?? usageBytes,
      quotaBytes: estimate?.quota ?? 0,
    }
  }

  /** 仅删除模型缓存，不动业务数据 */
  async clearModelCache(): Promise<string[]> {
    const removed: string[] = []
    const pattern = /transformers|onnx|webllm|huggingface|mlc/i
    for (const name of await caches.keys()) {
      if (pattern.test(name)) {
        await caches.delete(name)
        removed.push(name)
      }
    }
    return removed
  }

  disposeWorkers(): Promise<void> {
    return workerService.dispose('all')
  }
}

export const modelService = new ModelService()

export function isClassification(output: RuntimeOutput): output is ClassificationOutput {
  return output.kind === 'classification'
}

export function isDetection(output: RuntimeOutput): output is DetectionOutput {
  return output.kind === 'detection'
}
