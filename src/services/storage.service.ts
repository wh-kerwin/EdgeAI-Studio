import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { ChatMessage, ChatSession } from '@/types/chat'
import type { DocumentChunk, KnowledgeDocument } from '@/types/rag'
import type { InferenceLog } from '@/types/inference'

interface EdgeAISchema extends DBSchema {
  model_registry: { key: string; value: { id: string; [key: string]: unknown } }
  model_cache: {
    key: string
    value: { modelId: string; version: string; cacheKey: string; size: number; lastUsedAt: number }
  }
  chat_sessions: { key: string; value: ChatSession; indexes: { 'by-updated': number } }
  chat_messages: { key: string; value: ChatMessage; indexes: { 'by-session': string } }
  knowledge_documents: { key: string; value: KnowledgeDocument }
  document_chunks: { key: string; value: DocumentChunk; indexes: { 'by-document': string } }
  inference_logs: { key: string; value: InferenceLog; indexes: { 'by-created': number } }
  settings: { key: string; value: { key: string; value: unknown } }
}

const DB_NAME = 'edgeai-studio'
const DB_VERSION = 1

class StorageService {
  private dbPromise: Promise<IDBPDatabase<EdgeAISchema>> | null = null

  open(): Promise<IDBPDatabase<EdgeAISchema>> {
    if (!this.dbPromise) {
      this.dbPromise = openDB<EdgeAISchema>(DB_NAME, DB_VERSION, {
        upgrade(db) {
          db.createObjectStore('model_registry', { keyPath: 'id' })
          db.createObjectStore('model_cache', { keyPath: 'modelId' })
          const sessions = db.createObjectStore('chat_sessions', { keyPath: 'id' })
          sessions.createIndex('by-updated', 'updatedAt')
          const messages = db.createObjectStore('chat_messages', { keyPath: 'id' })
          messages.createIndex('by-session', 'sessionId')
          db.createObjectStore('knowledge_documents', { keyPath: 'id' })
          const chunks = db.createObjectStore('document_chunks', { keyPath: 'id' })
          chunks.createIndex('by-document', 'documentId')
          const logs = db.createObjectStore('inference_logs', { keyPath: 'id' })
          logs.createIndex('by-created', 'createdAt')
          db.createObjectStore('settings', { keyPath: 'key' })
        },
      })
    }
    return this.dbPromise
  }

  // ---------- Chat ----------
  async listSessions(): Promise<ChatSession[]> {
    const db = await this.open()
    const all = await db.getAll('chat_sessions')
    return all.sort((a, b) => b.updatedAt - a.updatedAt)
  }

  async saveSession(session: ChatSession): Promise<void> {
    const db = await this.open()
    await db.put('chat_sessions', session)
  }

  async deleteSession(id: string): Promise<void> {
    const db = await this.open()
    const tx = db.transaction(['chat_sessions', 'chat_messages'], 'readwrite')
    await tx.objectStore('chat_sessions').delete(id)
    const keys = await tx.objectStore('chat_messages').index('by-session').getAllKeys(id)
    for (const key of keys) await tx.objectStore('chat_messages').delete(key)
    await tx.done
  }

  async listMessages(sessionId: string): Promise<ChatMessage[]> {
    const db = await this.open()
    const messages = await db.getAllFromIndex('chat_messages', 'by-session', sessionId)
    return messages.sort((a, b) => a.createdAt - b.createdAt)
  }

  async saveMessage(message: ChatMessage): Promise<void> {
    const db = await this.open()
    await db.put('chat_messages', message)
  }

  async deleteMessage(id: string): Promise<void> {
    const db = await this.open()
    await db.delete('chat_messages', id)
  }

  async clearSessionMessages(sessionId: string): Promise<void> {
    const db = await this.open()
    const tx = db.transaction('chat_messages', 'readwrite')
    const keys = await tx.store.index('by-session').getAllKeys(sessionId)
    for (const key of keys) await tx.store.delete(key)
    await tx.done
  }

  // ---------- Knowledge ----------
  async listDocuments(): Promise<KnowledgeDocument[]> {
    const db = await this.open()
    const all = await db.getAll('knowledge_documents')
    return all.sort((a, b) => b.createdAt - a.createdAt)
  }

  async saveDocument(document: KnowledgeDocument): Promise<void> {
    const db = await this.open()
    await db.put('knowledge_documents', document)
  }

  async deleteDocument(id: string): Promise<void> {
    const db = await this.open()
    const tx = db.transaction(['knowledge_documents', 'document_chunks'], 'readwrite')
    await tx.objectStore('knowledge_documents').delete(id)
    const keys = await tx.objectStore('document_chunks').index('by-document').getAllKeys(id)
    for (const key of keys) await tx.objectStore('document_chunks').delete(key)
    await tx.done
  }

  async saveChunks(chunks: DocumentChunk[]): Promise<void> {
    const db = await this.open()
    const tx = db.transaction('document_chunks', 'readwrite')
    for (const chunk of chunks) await tx.store.put(chunk)
    await tx.done
  }

  async getAllChunks(): Promise<DocumentChunk[]> {
    const db = await this.open()
    return db.getAll('document_chunks')
  }

  // ---------- Inference logs ----------
  async addInferenceLog(log: InferenceLog): Promise<void> {
    const db = await this.open()
    await db.put('inference_logs', log)
    // 仅保留最近 500 条
    const count = await db.count('inference_logs')
    if (count > 500) {
      const oldest = await db.getAllFromIndex('inference_logs', 'by-created', undefined, count - 500)
      const tx = db.transaction('inference_logs', 'readwrite')
      for (const item of oldest) await tx.store.delete(item.id)
      await tx.done
    }
  }

  async listInferenceLogs(limit = 100): Promise<InferenceLog[]> {
    const db = await this.open()
    const all = await db.getAll('inference_logs')
    return all.sort((a, b) => b.createdAt - a.createdAt).slice(0, limit)
  }

  async clearInferenceLogs(): Promise<void> {
    const db = await this.open()
    await db.clear('inference_logs')
  }

  // ---------- Settings ----------
  async getSetting<T>(key: string): Promise<T | undefined> {
    const db = await this.open()
    const entry = await db.get('settings', key)
    return entry?.value as T | undefined
  }

  async setSetting<T>(key: string, value: T): Promise<void> {
    const db = await this.open()
    await db.put('settings', { key, value })
  }

  async clearAllData(): Promise<void> {
    const db = await this.open()
    const stores = db.objectStoreNames as unknown as Array<
      'model_registry' | 'model_cache' | 'chat_sessions' | 'chat_messages' | 'knowledge_documents' | 'document_chunks' | 'inference_logs' | 'settings'
    >
    const tx = db.transaction(stores, 'readwrite')
    for (const store of stores) await tx.objectStore(store).clear()
    await tx.done
  }

  async estimateUsage(): Promise<{ usage: number; quota: number }> {
    if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
      return { usage: 0, quota: 0 }
    }
    const estimate = await navigator.storage.estimate()
    return { usage: estimate.usage ?? 0, quota: estimate.quota ?? 0 }
  }
}

export const storageService = new StorageService()
