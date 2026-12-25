export type DocumentType = 'txt' | 'md' | 'pdf'

export interface KnowledgeDocument {
  id: string
  name: string
  type: DocumentType
  size: number
  chunkCount: number
  createdAt: number
  /** 向量状态 */
  indexed: boolean
  error?: string
}

export interface DocumentChunk {
  id: string
  documentId: string
  content: string
  embedding: number[]
  metadata: {
    index: number
    documentName: string
    charCount: number
  }
}

export interface SearchResult {
  chunkId: string
  documentId: string
  documentName: string
  content: string
  score: number
  chunkIndex: number
}

export interface RagContext {
  query: string
  results: SearchResult[]
  contextText: string
}
