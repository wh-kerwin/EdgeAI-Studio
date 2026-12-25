import type { BackendType, InferenceLog, InferenceStats, TaskStatus, InferenceTaskType } from '@/types/inference'
import { storageService } from './storage.service'

let logSequence = 0

/** 性能监控服务（PRD 2.5）：推理日志、统计指标与后端对比测试 */
class PerformanceService {
  private recent: InferenceLog[] = []
  private listeners = new Set<(logs: InferenceLog[]) => void>()

  subscribe(listener: (logs: InferenceLog[]) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  async loadRecent(limit = 100): Promise<InferenceLog[]> {
    this.recent = await storageService.listInferenceLogs(limit)
    this.emit()
    return this.recent
  }

  async record(input: {
    modelId: string
    taskType: InferenceTaskType
    backend: BackendType
    duration: number
    status: TaskStatus
    detail?: string
  }): Promise<InferenceLog> {
    logSequence += 1
    const log: InferenceLog = {
      id: `log-${Date.now()}-${logSequence}`,
      createdAt: Date.now(),
      ...input,
    }
    this.recent.unshift(log)
    if (this.recent.length > 100) this.recent.length = 100
    this.emit()
    await storageService.addInferenceLog(log)
    return log
  }

  async clear(): Promise<void> {
    this.recent = []
    this.emit()
    await storageService.clearInferenceLogs()
  }

  getRecent(): InferenceLog[] {
    return [...this.recent]
  }

  computeStats(filter?: { backend?: BackendType; taskType?: InferenceTaskType }): InferenceStats {
    const logs = this.recent.filter(
      (log) =>
        (!filter?.backend || log.backend === filter.backend) &&
        (!filter?.taskType || log.taskType === filter.taskType),
    )
    const success = logs.filter((log) => log.status === 'SUCCESS')
    const durations = success.map((log) => log.duration).sort((a, b) => a - b)
    const avg = durations.length ? durations.reduce((acc, v) => acc + v, 0) / durations.length : 0
    const p95Index = durations.length ? Math.min(durations.length - 1, Math.floor(durations.length * 0.95)) : 0
    return {
      total: logs.length,
      success: success.length,
      failed: logs.filter((log) => log.status === 'FAILED').length,
      successRate: logs.length ? success.length / logs.length : 0,
      avgLatency: Math.round(avg),
      p95Latency: Math.round(durations[p95Index] ?? 0),
      lastLatency: Math.round(durations[durations.length - 1] ?? 0),
      fps: avg > 0 ? 1000 / avg : 0,
    }
  }

  private emit(): void {
    this.listeners.forEach((listener) => listener([...this.recent]))
  }
}

export const performanceService = new PerformanceService()
