import { ref } from 'vue'
import { defineStore } from 'pinia'
import { ragService, type IngestProgress, MAX_DOCUMENT_BYTES } from '@/services/rag.service'
import type { DocumentType, KnowledgeDocument, SearchResult } from '@/types/rag'

/**
 * 知识库 Store：文档管理、索引进度与检索测试。
 */
export const useKnowledgeStore = defineStore('knowledge', () => {
  const documents = ref<KnowledgeDocument[]>([])
  const ingestProgress = ref<IngestProgress | null>(null)
  const ingesting = ref(false)
  const searchResults = ref<SearchResult[]>([])
  const searching = ref(false)
  const error = ref<string | null>(null)

  const indexedCount = () => documents.value.filter((d) => d.indexed).length
  const totalChunks = () => documents.value.reduce((acc, doc) => acc + doc.chunkCount, 0)

  async function loadDocuments(): Promise<void> {
    documents.value = await ragService.listDocuments()
  }

  async function ingest(file: File): Promise<KnowledgeDocument | null> {
    error.value = null
    if (file.size > MAX_DOCUMENT_BYTES) {
      error.value = `文件超过 ${Math.round(MAX_DOCUMENT_BYTES / 1024 / 1024)}MB 上限`
      return null
    }
    ingesting.value = true
    ingestProgress.value = { stage: 'reading', processed: 0, total: 1, message: '准备解析' }
    try {
      const document = await ragService.ingest(file, (progress) => {
        ingestProgress.value = progress
      })
      documents.value = await ragService.listDocuments()
      return document
    } catch (err) {
      error.value = err instanceof Error ? err.message : String(err)
      return null
    } finally {
      ingesting.value = false
    }
  }

  async function deleteDocument(id: string): Promise<void> {
    await ragService.deleteDocument(id)
    documents.value = documents.value.filter((doc) => doc.id !== id)
  }

  async function testSearch(query: string, topK = 5): Promise<void> {
    error.value = null
    searching.value = true
    try {
      searchResults.value = await ragService.testSearch(query, topK)
    } catch (err) {
      error.value = err instanceof Error ? err.message : String(err)
      searchResults.value = []
    } finally {
      searching.value = false
    }
  }

  function documentTypeLabel(type: DocumentType): string {
    if (type === 'pdf') return 'PDF'
    if (type === 'md') return 'Markdown'
    return 'TXT'
  }

  return {
    documents,
    ingestProgress,
    ingesting,
    searchResults,
    searching,
    error,
    indexedCount,
    totalChunks,
    loadDocuments,
    ingest,
    deleteDocument,
    testSearch,
    documentTypeLabel,
  }
})
