import { expose } from 'comlink'
import { TransformersAdapter } from '@/core/runtime/TransformersAdapter'
import { getEmbeddingModel } from '@/core/model-manager/model-registry'
import type { BackendType, LoadProgress } from '@/types/model'

export interface EmbeddingWorkerApi {
  load(backend: BackendType | 'auto', onProgress?: (p: LoadProgress) => void): Promise<void>
  embed(texts: string[]): Promise<number[][]>
  isLoaded(): boolean
  unload(): Promise<void>
}

let adapter: TransformersAdapter | null = null

const api: EmbeddingWorkerApi = {
  async load(backend, onProgress) {
    const definition = getEmbeddingModel()
    const device: BackendType | 'auto' =
      backend === 'auto' ? 'auto' : backend
    adapter = new TransformersAdapter(definition)
    await adapter.init({ backend: device, onProgress })
    await adapter.loadModel(definition, { backend: device, onProgress })
  },
  async embed(texts) {
    if (!adapter?.isLoaded) throw new Error('Embedding 模型尚未加载')
    const output = await adapter.embedTexts(texts)
    return output.embeddings
  },
  isLoaded() {
    return Boolean(adapter?.isLoaded)
  },
  async unload() {
    await adapter?.dispose()
    adapter = null
  },
}

expose(api)
