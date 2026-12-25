import { expose } from 'comlink'
import { ModelManager } from '@/core/model-manager/ModelManager'
import { getVisionModels } from '@/core/model-manager/model-registry'
import type { BackendType, LoadProgress } from '@/types/model'

export interface VisionWorkerApi {
  load(modelId: string, backend: BackendType | 'auto', onProgress?: (p: LoadProgress) => void): Promise<unknown>
  predict(modelId: string, blob: Blob): Promise<{ output: unknown; duration: number }>
  getStatus(): unknown[]
  unload(modelId: string): Promise<void>
  dispose(): Promise<void>
}

const manager = new ModelManager(getVisionModels())

const api: VisionWorkerApi = {
  async load(modelId, backend, onProgress) {
    return manager.loadModel(modelId, { backend, onProgress })
  },
  async predict(modelId, blob) {
    return manager.predict(modelId, { kind: 'image', blob })
  },
  getStatus() {
    return manager.listRecords()
  },
  async unload(modelId) {
    await manager.unloadModel(modelId)
  },
  async dispose() {
    await manager.disposeAll()
  },
}

expose(api)
