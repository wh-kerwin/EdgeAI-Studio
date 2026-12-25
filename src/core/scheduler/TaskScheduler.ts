import type { TaskStatus } from '@/types/inference'

export interface TaskMeta {
  type: string
  label?: string
  signal?: AbortSignal
}

export interface TaskRecord {
  id: string
  type: string
  label: string
  status: TaskStatus
  createdAt: number
  startedAt?: number
  finishedAt?: number
  durationMs?: number
  error?: string
}

export interface SchedulerStats {
  queueLength: number
  active: number
  total: number
  success: number
  failed: number
  cancelled: number
  avgDurationMs: number
}

/**
 * 任务调度器（PRD 3.5）。
 * 默认单并发串行执行，保证同一时刻只有一个推理任务占用模型；
 * 需要多模型并发时可传入更大的 maxConcurrent。
 * 记录最近 100 个任务用于性能统计。
 */
export class TaskScheduler {
  private active = 0
  private queue: Array<() => Promise<void>> = []
  private records: TaskRecord[] = []
  private stats = { total: 0, success: 0, failed: 0, cancelled: 0, durationSum: 0 }

  constructor(private readonly maxConcurrent = 1) {}

  async submit<T>(fn: () => Promise<T>, meta: TaskMeta): Promise<T> {
    const record: TaskRecord = {
      id: createTaskId(),
      type: meta.type,
      label: meta.label ?? meta.type,
      status: 'PENDING',
      createdAt: Date.now(),
    }
    this.records.push(record)
    this.trimRecords()

    if (meta.signal?.aborted) {
      record.status = 'CANCELLED'
      this.stats.cancelled++
      throw new Error('任务已被取消')
    }

    return new Promise<T>((resolve, reject) => {
      const run = async () => {
        if (meta.signal?.aborted) {
          record.status = 'CANCELLED'
          record.finishedAt = Date.now()
          this.stats.cancelled++
          reject(new Error('任务已被取消'))
          return
        }
        record.status = 'RUNNING'
        record.startedAt = performance.now()
        this.stats.total++
        try {
          const result = await fn()
          record.status = 'SUCCESS'
          this.stats.success++
          resolve(result)
        } catch (error) {
          record.status = 'FAILED'
          record.error = error instanceof Error ? error.message : String(error)
          this.stats.failed++
          reject(error)
        } finally {
          record.finishedAt = Date.now()
          record.durationMs = Math.round(performance.now() - record.startedAt!)
          this.stats.durationSum += record.durationMs
        }
      }

      this.enqueue(run)
    })
  }

  getStats(): SchedulerStats {
    return {
      queueLength: this.queue.length,
      active: this.active,
      total: this.stats.total,
      success: this.stats.success,
      failed: this.stats.failed,
      cancelled: this.stats.cancelled,
      avgDurationMs: this.stats.total > 0 ? this.stats.durationSum / this.stats.total : 0,
    }
  }

  getRecentRecords(limit = 20): TaskRecord[] {
    return [...this.records].reverse().slice(0, limit)
  }

  clear(): void {
    this.queue = []
  }

  private enqueue(run: () => Promise<void>): void {
    this.queue.push(run)
    this.drain()
  }

  private drain(): void {
    while (this.active < this.maxConcurrent && this.queue.length > 0) {
      const next = this.queue.shift()
      if (!next) continue
      this.active++
      void next().finally(() => {
        this.active--
        this.drain()
      })
    }
  }

  private trimRecords(): void {
    if (this.records.length > 100) this.records = this.records.slice(-100)
  }
}

let taskSequence = 0
function createTaskId(): string {
  taskSequence += 1
  return `task-${Date.now()}-${taskSequence}`
}
