export interface ChunkOptions {
  /** 目标块大小（字符数） */
  chunkSize?: number
  /** 相邻块重叠字符数 */
  overlap?: number
  /** 允许的最大字符数，超出截断 */
  maxLength?: number
}

const DEFAULT_MAX_LENGTH = 400_000

/** 文本清洗：去除多余空白、异常控制字符，保留段落结构 */
export function cleanText(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/**
 * 递归字符分块：优先按段落，其次按句子，最后按字符硬切，保证块大小可控。
 */
export function chunkText(text: string, options: ChunkOptions = {}): string[] {
  const chunkSize = options.chunkSize ?? 500
  const overlap = Math.min(options.overlap ?? 80, Math.floor(chunkSize / 2))
  const maxLength = options.maxLength ?? DEFAULT_MAX_LENGTH

  const normalized = cleanText(text).slice(0, maxLength)
  if (!normalized) return []

  const paragraphs = normalized.split(/\n{2,}/)
  const chunks: string[] = []
  let current = ''

  const push = () => {
    if (!current.trim()) return
    chunks.push(current.trim())
    current = ''
  }

  for (const paragraph of paragraphs) {
    const piece = paragraph.trim()
    if (!piece) continue
    if (piece.length > chunkSize) {
      push()
      // 超长段落按句子再切分
      const sentenceChunks = splitLongText(piece, chunkSize, overlap)
      sentenceChunks.forEach((chunk) => chunks.push(chunk))
      continue
    }
    if ((current.length + piece.length + 2) > chunkSize) push()
    current = current ? `${current}\n\n${piece}` : piece
  }
  push()

  return applyOverlap(chunks, overlap)
}

function splitLongText(text: string, chunkSize: number, overlap: number): string[] {
  const sentences = text.match(/[^。！？.!?\n]+[。！？.!?\n]*/g) ?? [text]
  const chunks: string[] = []
  let current = ''
  for (const sentence of sentences) {
    if (sentence.length > chunkSize) {
      if (current) {
        chunks.push(current)
        current = ''
      }
      for (let i = 0; i < sentence.length; i += chunkSize - overlap) {
        chunks.push(sentence.slice(i, i + chunkSize))
      }
      continue
    }
    if (current.length + sentence.length > chunkSize) {
      chunks.push(current)
      current = sentence
    } else {
      current += sentence
    }
  }
  if (current) chunks.push(current)
  return chunks
}

function applyOverlap(chunks: string[], overlap: number): string[] {
  if (overlap <= 0 || chunks.length <= 1) return chunks
  const result: string[] = []
  for (let i = 0; i < chunks.length; i++) {
    const previous = chunks[i - 1]
    if (previous && previous.length > overlap) {
      result.push(`${previous.slice(-overlap)}${chunks[i]}`)
    } else {
      result.push(chunks[i]!)
    }
  }
  return result
}

/** 粗略 token 估算（中文约 1 字 / token，英文约 4 字符 / token） */
export function estimateTokens(text: string): number {
  const cjk = (text.match(/[\u4e00-\u9fa5]/g) ?? []).length
  const other = text.length - cjk
  return Math.ceil(cjk + other / 4)
}
