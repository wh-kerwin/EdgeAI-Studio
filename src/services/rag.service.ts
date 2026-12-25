import * as pdfjs from 'pdfjs-dist'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { DocumentType, DocumentChunk, KnowledgeDocument, SearchResult } from '@/types/rag'
import { chunkText, cleanText } from '@/utils/text'
import { cosineSimilarity } from '@/utils/math'
import { createId } from '@/utils/format'
import { modelService } from './model.service'
import { storageService } from './storage.service'

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl

/** 单文件大小上限，防止超大文档阻塞浏览器 */
export const MAX_DOCUMENT_BYTES = 20 * 1024 * 1024

export interface IngestProgress {
  stage: 'reading' | 'chunking' | 'embedding' | 'done'
  processed: number
  total: number
  message: string
}

function resolveDocumentType(file: File): DocumentType {
  const extension = file.name.split('.').pop()?.toLowerCase()
  if (extension === 'pdf' || file.type === 'application/pdf') return 'pdf'
  if (extension === 'md' || extension === 'markdown') return 'md'
  return 'txt'
}

/** 文本提取：TXT / Markdown 直接读取，PDF 使用 pdf.js */
export async function extractText(file: File): Promise<string> {
  const type = resolveDocumentType(file)
  if (type === 'pdf') {
    return extractPdfText(file)
  }
  return file.text()
}

async function extractPdfText(file: File): Promise<string> {
  const buffer = await file.arrayBuffer()
  const document = await pdfjs.getDocument({ data: new Uint8Array(buffer) }).promise
  const pages: string[] = []
  for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
    const page = await document.getPage(pageNumber)
    const content = await page.getTextContent()
    pages.push(content.items.map((item) => ('str' in item ? item.str : '')).join(' '))
  }
  await document.destroy()
  return pages.join('\n\n')
}

/**
 * 本地 RAG 服务（PRD 2.4 功能二）。
 * 全链路在浏览器内完成：解析 -> 分块 -> Embedding -> IndexedDB -> 余弦检索 -> LLM 上下文。
 */
class RagService {
  async ingest(
    file: File,
    onProgress?: (progress: IngestProgress) => void,
  ): Promise<KnowledgeDocument> {
    if (file.size > MAX_DOCUMENT_BYTES) {
      throw new Error(`文件超过 ${Math.round(MAX_DOCUMENT_BYTES / 1024 / 1024)}MB 上限`)
    }

    onProgress?.({ stage: 'reading', processed: 0, total: 1, message: '解析文档内容' })
    const rawText = cleanText(await extractText(file))
    if (!rawText) throw new Error('文档未提取到有效文本')

    onProgress?.({ stage: 'chunking', processed: 0, total: 1, message: '文本分块' })
    const textChunks = chunkText(rawText, { chunkSize: 500, overlap: 80 })
    if (!textChunks.length) throw new Error('文档分块结果为空')

    const documentId = createId('doc')
    const document: KnowledgeDocument = {
      id: documentId,
      name: file.name,
      type: resolveDocumentType(file),
      size: file.size,
      chunkCount: textChunks.length,
      createdAt: Date.now(),
      indexed: false,
    }
    await storageService.saveDocument(document)

    onProgress?.({ stage: 'embedding', processed: 0, total: textChunks.length, message: '向量化分块' })
    if (!(await modelService.isEmbeddingLoaded())) {
      await modelService.loadEmbeddingModel('auto')
    }

    const chunks: DocumentChunk[] = []
    const batchSize = 16
    for (let i = 0; i < textChunks.length; i += batchSize) {
      const batch = textChunks.slice(i, i + batchSize)
      const embeddings = await modelService.embedTexts(batch)
      batch.forEach((content, index) => {
        chunks.push({
          id: `${documentId}-chunk-${i + index}`,
          documentId,
          content,
          embedding: embeddings[index] ?? [],
          metadata: {
            index: i + index,
            documentName: file.name,
            charCount: content.length,
          },
        })
      })
      onProgress?.({
        stage: 'embedding',
        processed: Math.min(i + batchSize, textChunks.length),
        total: textChunks.length,
        message: '向量化分块',
      })
    }

    await storageService.saveChunks(chunks)
    const indexed: KnowledgeDocument = { ...document, indexed: true }
    await storageService.saveDocument(indexed)

    onProgress?.({ stage: 'done', processed: textChunks.length, total: textChunks.length, message: '索引完成' })
    return indexed
  }

  /** 向量检索：问题向量化 + 余弦相似度 TopK */
  async search(query: string, topK = 4): Promise<SearchResult[]> {
    if (!query.trim()) return []
    if (!(await modelService.isEmbeddingLoaded())) {
      await modelService.loadEmbeddingModel('auto')
    }
    const [queryEmbedding] = await modelService.embedTexts([query])
    if (!queryEmbedding?.length) return []

    const chunks = await storageService.getAllChunks()
    return chunks
      .map((chunk) => ({
        chunkId: chunk.id,
        documentId: chunk.documentId,
        documentName: chunk.metadata.documentName,
        content: chunk.content,
        chunkIndex: chunk.metadata.index,
        score: cosineSimilarity(queryEmbedding, chunk.embedding),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, topK)
  }

  /** 将检索结果组织为 LLM 上下文，带编号引用标记 */
  buildContext(query: string, results: SearchResult[]): string {
    if (!results.length) {
      return `用户问题：${query}\n\n（未检索到相关本地文档内容，请基于通用知识回答，并说明没有本地资料支撑。）`
    }
    const blocks = results
      .map((result, index) => `[${index + 1}] 来源《${result.documentName}》第 ${result.chunkIndex + 1} 段：\n${result.content}`)
      .join('\n\n')
    return [
      '以下是与用户问题最相关的本地文档片段，回答时请使用 [编号] 标注引用来源。',
      blocks,
      `用户问题：${query}`,
    ].join('\n\n')
  }

  async listDocuments(): Promise<KnowledgeDocument[]> {
    return storageService.listDocuments()
  }

  async deleteDocument(documentId: string): Promise<void> {
    await storageService.deleteDocument(documentId)
  }

  /** 检索测试用：返回片段与得分 */
  async testSearch(query: string, topK = 5): Promise<SearchResult[]> {
    return this.search(query, topK)
  }
}

export const ragService = new RagService()
