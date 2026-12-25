import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { performanceService } from '@/services/performance.service'
import type { BackendType, InferenceLog, InferenceStats, InferenceTaskType } from '@/types/inference'

/**
 * 性能监控 Store：推理日志、统计指标与报告导出。
 */
export const usePerformanceStore = defineStore('performance', () => {
  const logs = ref<InferenceLog[]>([])
  const loaded = ref(false)

  const overallStats = computed<InferenceStats>(() => performanceService.computeStats())
  const webgpuStats = computed<InferenceStats>(() => performanceService.computeStats({ backend: 'webgpu' }))
  const wasmStats = computed<InferenceStats>(() => performanceService.computeStats({ backend: 'wasm' }))
  const visionStats = computed<InferenceStats>(() =>
    performanceService.computeStats({ taskType: 'image-classification' }),
  )
  const failedLogs = computed(() => logs.value.filter((log) => log.status === 'FAILED'))

  async function init(): Promise<void> {
    if (loaded.value) return
    logs.value = await performanceService.loadRecent(100)
    performanceService.subscribe((next) => {
      logs.value = next
    })
    loaded.value = true
  }

  async function recordInference(input: {
    modelId: string
    taskType: InferenceTaskType
    backend: BackendType
    duration: number
    status: InferenceLog['status']
    detail?: string
  }): Promise<void> {
    await performanceService.record(input)
  }

  async function clear(): Promise<void> {
    await performanceService.clear()
    logs.value = []
  }

  /** 导出性能测试报告（JSON） */
  async function exportReport(): Promise<void> {
    const report = {
      exportedAt: new Date().toISOString(),
      userAgent: navigator.userAgent,
      environment: {
        webgpu: 'gpu' in navigator,
        crossOriginIsolated: self.crossOriginIsolated,
      },
      stats: {
        overall: overallStats.value,
        webgpu: webgpuStats.value,
        wasm: wasmStats.value,
      },
      recentLogs: logs.value,
      note: '所有指标均在当前浏览器与设备上采集，不同硬件之间不可直接比较。',
    }
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `edgeai-performance-${Date.now()}.json`
    anchor.click()
    URL.revokeObjectURL(url)
  }

  return {
    logs,
    overallStats,
    webgpuStats,
    wasmStats,
    visionStats,
    failedLogs,
    init,
    recordInference,
    clear,
    exportReport,
  }
})
