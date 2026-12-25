import { describe, expect, it } from 'vitest'
import { cosineSimilarity, normalizeVector, topKByScore } from '@/utils/math'

describe('cosineSimilarity', () => {
  it('相同向量为 1', () => {
    expect(cosineSimilarity([1, 0, 1], [1, 0, 1])).toBeCloseTo(1)
  })

  it('正交向量为 0', () => {
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0)
  })

  it('长度不一致时返回 0', () => {
    expect(cosineSimilarity([1, 2], [1])).toBe(0)
  })

  it('零向量返回 0', () => {
    expect(cosineSimilarity([0, 0], [1, 1])).toBe(0)
  })
})

describe('normalizeVector', () => {
  it('归一化后长度为 1', () => {
    const vector = normalizeVector([3, 4])
    expect(Math.sqrt(vector[0]! ** 2 + vector[1]! ** 2)).toBeCloseTo(1)
  })

  it('零向量保持不变', () => {
    expect(normalizeVector([0, 0])).toEqual([0, 0])
  })
})

describe('topKByScore', () => {
  it('按分数降序取前 K', () => {
    const items = [{ id: 'a', score: 1 }, { id: 'b', score: 3 }, { id: 'c', score: 2 }]
    const result = topKByScore(items, (item) => item.score, 2)
    expect(result.map((item) => item.id)).toEqual(['b', 'c'])
  })
})
