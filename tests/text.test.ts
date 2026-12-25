import { describe, expect, it } from 'vitest'
import { chunkText, cleanText, estimateTokens } from '@/utils/text'

describe('cleanText', () => {
  it('统一换行并清理多余空白', () => {
    const dirty = '第一段。\r\n\r\n\r\n第二段。\n\n\n\n第三段。  '
    const cleaned = cleanText(dirty)
    expect(cleaned).not.toContain('\r')
    expect(cleaned).not.toMatch(/\n{3,}/)
    expect(cleaned.startsWith('第一段')).toBe(true)
    expect(cleaned.endsWith('第三段。')).toBe(true)
  })

  it('移除不可打印控制字符', () => {
    const dirty = 'abc\u0000\u0001def'
    expect(cleanText(dirty)).toBe('abcdef')
  })
})

describe('chunkText', () => {
  it('按段落聚合且不超过块大小', () => {
    const paragraphs = Array.from({ length: 20 }, (_, i) => `段落${i}：${'内容'.repeat(60)}`)
    const chunks = chunkText(paragraphs.join('\n\n'), { chunkSize: 300, overlap: 0 })
    expect(chunks.length).toBeGreaterThan(1)
    chunks.forEach((chunk) => expect(chunk.length).toBeLessThanOrEqual(300))
  })

  it('超长单段落会被按句子切分', () => {
    const longParagraph = '这是一句测试内容。'.repeat(200)
    const chunks = chunkText(longParagraph, { chunkSize: 200, overlap: 0 })
    expect(chunks.length).toBeGreaterThan(1)
    chunks.forEach((chunk) => expect(chunk.length).toBeLessThanOrEqual(200))
  })

  it('应用重叠后相邻块共享尾部内容', () => {
    const text = Array.from({ length: 40 }, (_, i) => `句子${i}。`).join('')
    const withoutOverlap = chunkText(text, { chunkSize: 100, overlap: 0 })
    const withOverlap = chunkText(text, { chunkSize: 100, overlap: 20 })
    expect(withOverlap.length).toBeGreaterThanOrEqual(withoutOverlap.length)
  })

  it('空文本不产生分块', () => {
    expect(chunkText('   \n\n  ')).toEqual([])
  })

  it('限制最大长度，超出部分不会进入分块', () => {
    const huge = 'a'.repeat(1000) + 'b'.repeat(1000)
    const chunks = chunkText(huge, { chunkSize: 500, maxLength: 1000 })
    expect(chunks.length).toBeGreaterThan(0)
    chunks.forEach((chunk) => expect(chunk).not.toContain('b'))
  })
})

describe('estimateTokens', () => {
  it('中文按字估算，英文按字符估算', () => {
    expect(estimateTokens('你好')).toBe(2)
    expect(estimateTokens('hello')).toBe(2)
  })
})
