import { describe, expect, it } from 'vitest'
import { TaskScheduler } from '@/core/scheduler/TaskScheduler'

describe('TaskScheduler', () => {
  it('单并发时按提交顺序串行执行', async () => {
    const scheduler = new TaskScheduler(1)
    const order: number[] = []
    const task = (id: number, delay: number) => async () => {
      await new Promise((resolve) => setTimeout(resolve, delay))
      order.push(id)
      return id
    }

    const results = await Promise.all([
      scheduler.submit(task(1, 20), { type: 'test' }),
      scheduler.submit(task(2, 5), { type: 'test' }),
    ])

    expect(order).toEqual([1, 2])
    expect(results).toEqual([1, 2])
    expect(scheduler.getStats().success).toBe(2)
    expect(scheduler.getStats().queueLength).toBe(0)
  })

  it('任务失败记录错误并继续调度后续任务', async () => {
    const scheduler = new TaskScheduler(1)
    const failing = () =>
      scheduler.submit(
        async () => {
          throw new Error('boom')
        },
        { type: 'failing' },
      )
    const succeeding = () => scheduler.submit(async () => 'ok', { type: 'ok' })

    await expect(failing()).rejects.toThrow('boom')
    await expect(succeeding()).resolves.toBe('ok')

    const stats = scheduler.getStats()
    expect(stats.failed).toBe(1)
    expect(stats.success).toBe(1)
    expect(stats.total).toBe(2)
  })

  it('已取消的任务不会执行', async () => {
    const scheduler = new TaskScheduler(1)
    const controller = new AbortController()
    controller.abort()

    await expect(
      scheduler.submit(async () => 'should-not-run', { type: 'cancelled', signal: controller.signal }),
    ).rejects.toThrow('任务已被取消')
    expect(scheduler.getStats().cancelled).toBe(1)
  })

  it('保留最近任务记录', async () => {
    const scheduler = new TaskScheduler(2)
    await Promise.all([
      scheduler.submit(async () => 1, { type: 'a' }),
      scheduler.submit(async () => 2, { type: 'b' }),
    ])
    expect(scheduler.getRecentRecords(1)).toHaveLength(1)
    expect(scheduler.getRecentRecords(5).length).toBe(2)
  })
})
