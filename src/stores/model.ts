import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import type { BackendType, LoadProgress, ModelDefinition, ModelRecord, ModelStatus } from '@/types/model'
import type { ClassificationOutput, DetectionOutput, RuntimeOutput } from '@/core/runtime/RuntimeAdapter'
import { modelService } from '@/services/model.service'
import { useChatStore } from './chat'
import { usePerformanceStore } from './performance'

export interface VisionResult {
  modelId: string
  output: RuntimeOutput
  duration: number
  backend: BackendType | null
  timestamp: number
}

export interface VisionHistoryItem {
  id: string
  modelId: string
  modelName: string
  taskType: string
  backend: BackendType | null
  duration: number
  topLabel: string
  timestamp: number
}

export interface BenchmarkPoint {
  backend: BackendType
  avgDuration: number
  samples: number
  min: number
  max: number
}

/**
 * 模型中心 Store：聚合 Worker 端模型状态与主线程 LLM 状态。
 * 组件只通过 store 调用模型能力，不直接接触模型实例。
 */
export const useModelStore = defineStore('model', () => {
  const definitions = ref<ModelDefinition[]>(modelService.listDefinitions())
  const records = ref<ModelRecord[]>([])
  const progress = ref<Record<string, LoadProgress>>({})
  const error = ref<string | null>(null)
  const lastResult = ref<VisionResult | null>(null)
  const history = ref<VisionHistoryItem[]>([])
  const benchmarking = ref(false)
  const benchmarkResult = ref<BenchmarkPoint[]>([])

  const visionRecords = computed(() => records.value.filter((r) => r.definition.category === 'vision'))
  const llmModels = computed(() => definitions.value.filter((m) => m.category === 'llm'))
  const embeddingModels = computed(() => definitions.value.filter((m) => m.category === 'embedding'))

  function getRecord(modelId: string): ModelRecord | undefined {
    return records.value.find((record) => record.definition.id === modelId)
  }

  function getStatus(modelId: string): ModelStatus {
    return getRecord(modelId)?.status ?? 'NOT_LOADED'
  }

  async function refreshStatus(): Promise<void> {
    try {
      records.value = await modelService.getVisionStatus()
    } catch (err) {
      error.value = err instanceof Error ? err.message : String(err)
    }
  }

  async function loadModel(modelId: string, backend?: BackendType | 'auto'): Promise<void> {
    const definition = definitions.value.find((item) => item.id === modelId)
    if (!definition) throw new Error(`未知模型: ${modelId}`)
    error.value = null
    const onProgress = (p: LoadProgress) => {
      progress.value = { ...progress.value, [modelId]: p }
    }
    try {
      if (definition.category === 'llm') {
        const chatStore = useChatStore()
        await chatStore.loadModel(modelId, backend, onProgress)
      } else if (definition.category === 'embedding') {
        await modelService.loadEmbeddingModel(backend ?? 'auto', onProgress)
        await refreshStatus()
      } else {
        await modelService.loadVisionModel(modelId, backend ?? 'auto', onProgress)
        await refreshStatus()
      }
    } catch (err) {
      error.value = err instanceof Error ? err.message : String(err)
      throw err
    } finally {
      const { [modelId]: _done, ...rest } = progress.value
      progress.value = rest
    }
  }

  async function unloadModel(modelId: string): Promise<void> {
    const definition = definitions.value.find((item) => item.id === modelId)
    if (!definition) return
    if (definition.category === 'llm') {
      await useChatStore().unloadModel()
    } else if (definition.category === 'embedding') {
      await modelService.unloadEmbeddingModel()
    } else {
      await modelService.unloadVisionModel(modelId)
    }
    await refreshStatus()
  }

  async function predictImage(modelId: string, blob: Blob, taskType?: string): Promise<VisionResult> {
    const prediction = await modelService.predictVision(modelId, blob)
    const definition = definitions.value.find((item) => item.id === modelId)
    const result: VisionResult = {
      modelId,
      output: prediction.output,
      duration: prediction.duration,
      backend: prediction.backend,
      timestamp: Date.now(),
    }
    lastResult.value = result

    const performanceStore = usePerformanceStore()
    await performanceStore.recordInference({
      modelId,
      taskType: (taskType as never) ?? inferTaskType(prediction.output),
      backend: prediction.backend ?? 'wasm',
      duration: prediction.duration,
      status: 'SUCCESS',
      detail: `backend=${prediction.backend ?? 'unknown'}`,
    })

    if (definition) {
      history.value.unshift({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        modelId,
        modelName: definition.name,
        taskType: inferTaskType(prediction.output),
        backend: prediction.backend,
        duration: prediction.duration,
        topLabel: topLabelOf(prediction.output),
        timestamp: Date.now(),
      })
      if (history.value.length > 20) history.value.length = 20
    }
    await refreshStatus()
    return result
  }

  /** 同一模型 / 同一输入的 WebGPU 与 WASM 对比测试 */
  async function runBenchmark(modelId: string, blob: Blob, samples = 5): Promise<BenchmarkPoint[]> {
    benchmarking.value = true
    benchmarkResult.value = []
    try {
      const points: BenchmarkPoint[] = []
      for (const backend of ['webgpu', 'wasm'] as const) {
        await loadModel(modelId, backend)
        const durations: number[] = []
        for (let i = 0; i < samples; i++) {
          const result = await modelService.predictVision(modelId, blob)
          durations.push(result.duration)
        }
        const avg = durations.reduce((acc, v) => acc + v, 0) / durations.length
        points.push({
          backend,
          avgDuration: Math.round(avg),
          samples,
          min: Math.round(Math.min(...durations)),
          max: Math.round(Math.max(...durations)),
        })
        benchmarkResult.value = [...points]
        await usePerformanceStore().recordInference({
          modelId,
          taskType: 'benchmark',
          backend,
          duration: avg,
          status: 'SUCCESS',
          detail: `samples=${samples}`,
        })
      }
      return points
    } finally {
      benchmarking.value = false
      await refreshStatus()
    }
  }

  function inferTaskType(output: RuntimeOutput): string {
    if (output.kind === 'detection') return 'object-detection'
    if (output.kind === 'classification') return 'image-classification'
    return 'text-embedding'
  }

  function topLabelOf(output: RuntimeOutput): string {
    if (output.kind === 'detection') {
      const item = (output as DetectionOutput).items[0]
      return item ? item.label : '-'
    }
    if (output.kind === 'classification') {
      const item = (output as ClassificationOutput).items[0]
      return item ? item.label : '-'
    }
    return '-'
  }

  function clearHistory(): void {
    history.value = []
  }

  return {
    definitions,
    records,
    progress,
    error,
    lastResult,
    history,
    benchmarking,
    benchmarkResult,
    visionRecords,
    llmModels,
    embeddingModels,
    getRecord,
    getStatus,
    refreshStatus,
    loadModel,
    unloadModel,
    predictImage,
    runBenchmark,
    clearHistory,
    inferTaskType,
    topLabelOf,
  }
})
