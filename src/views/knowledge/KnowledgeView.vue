<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Message } from '@arco-design/web-vue'
import { IconDelete, IconFile, IconSearch, IconUpload } from '@arco-design/web-vue/es/icon'
import { useKnowledgeStore } from '@/stores/knowledge'
import { formatBytes, formatDateTime, formatPercent } from '@/utils/format'
import type { KnowledgeDocument } from '@/types/rag'

const knowledgeStore = useKnowledgeStore()

const fileInput = ref<HTMLInputElement | null>(null)
const query = ref('')
const uploadingName = ref('')

const documents = computed(() => knowledgeStore.documents)
const searchResults = computed(() => knowledgeStore.searchResults)
const progressPercent = computed(() => {
  const progress = knowledgeStore.ingestProgress
  if (!progress || progress.total === 0) return 0
  return Math.round((progress.processed / progress.total) * 100)
})

onMounted(async () => {
  await knowledgeStore.loadDocuments()
})

function pickFiles() {
  fileInput.value?.click()
}

async function onFilesChange(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  if (!files.length) return
  for (const file of files) {
    uploadingName.value = file.name
    const document = await knowledgeStore.ingest(file)
    if (document) {
      Message.success(`${file.name} 已索引，共 ${document.chunkCount} 个分块`)
    } else if (knowledgeStore.error) {
      Message.error(knowledgeStore.error)
    }
  }
  input.value = ''
  uploadingName.value = ''
}

async function onDelete(document: KnowledgeDocument): Promise<void> {
  await knowledgeStore.deleteDocument(document.id)
  Message.success(`已删除 ${document.name}`)
}

async function onSearch(): Promise<void> {
  if (!query.value.trim()) return
  await knowledgeStore.testSearch(query.value, 5)
}

function docTypeTag(type: string): string {
  if (type === 'pdf') return 'red'
  if (type === 'md') return 'arcoblue'
  return 'gray'
}
</script>

<template>
  <div class="knowledge-view">
    <header class="page-header">
      <div>
        <h1 class="page-title">Knowledge Base</h1>
        <p class="page-subtitle">文档解析 → 分块 → 本地向量化 → 语义检索，全部在浏览器内完成</p>
      </div>
      <a-button type="primary" :loading="knowledgeStore.ingesting" @click="pickFiles">
        <template #icon><icon-upload /></template>
        {{ knowledgeStore.ingesting ? uploadingName : '上传文档' }}
      </a-button>
      <input ref="fileInput" type="file" accept=".txt,.md,.markdown,.pdf" multiple hidden @change="onFilesChange" />
    </header>

    <a-row :gutter="[16, 16]">
      <a-col :xs="24" :lg="14">
        <a-card title="文档列表" class="panel">
          <div class="doc-summary">
            <a-tag size="small">文档 {{ documents.length }}</a-tag>
            <a-tag size="small" color="green">已索引 {{ knowledgeStore.indexedCount() }}</a-tag>
            <a-tag size="small" color="arcoblue">分块 {{ knowledgeStore.totalChunks() }}</a-tag>
          </div>

          <a-progress v-if="knowledgeStore.ingesting" :percent="progressPercent / 100" size="small" />
          <div v-if="knowledgeStore.ingestProgress" class="progress-text">
            {{ knowledgeStore.ingestProgress.message }} · {{ knowledgeStore.ingestProgress.processed }}/{{ knowledgeStore.ingestProgress.total }}
          </div>

          <a-empty v-if="!documents.length" description="还没有上传文档" />
          <div v-else class="doc-list">
            <div v-for="doc in documents" :key="doc.id" class="doc-item">
              <icon-file class="doc-icon" />
              <div class="doc-info">
                <div class="doc-name">{{ doc.name }}</div>
                <div class="doc-meta">
                  <a-tag size="small" :color="docTypeTag(doc.type)">{{ knowledgeStore.documentTypeLabel(doc.type) }}</a-tag>
                  <span>{{ formatBytes(doc.size) }}</span>
                  <span>{{ doc.chunkCount }} 块</span>
                  <span>{{ formatDateTime(doc.createdAt) }}</span>
                  <a-tag v-if="!doc.indexed" size="small" color="orange">索引中</a-tag>
                </div>
              </div>
              <a-button type="text" size="mini" status="danger" @click="onDelete(doc)">
                <template #icon><icon-delete /></template>
              </a-button>
            </div>
          </div>

          <div class="note">
            支持 TXT / Markdown / PDF，单文件不超过 20MB；分块与向量仅保存在本机 IndexedDB。
          </div>
        </a-card>
      </a-col>

      <a-col :xs="24" :lg="10">
        <a-card title="检索测试" class="panel">
          <a-input-search v-model="query" placeholder="输入问题，检索本地文档片段" search-button :loading="knowledgeStore.searching" @search="onSearch" />
          <a-empty v-if="!searchResults.length" description="检索结果将显示在这里" />
          <div v-else class="results">
            <div v-for="(result, index) in searchResults" :key="result.chunkId" class="result-item">
              <div class="result-head">
                <span class="result-index">{{ index + 1 }}</span>
                <span class="result-doc">{{ result.documentName }}</span>
                <span class="result-chunk">第 {{ result.chunkIndex + 1 }} 段</span>
                <span class="result-score">{{ formatPercent(result.score) }}</span>
              </div>
              <div class="result-content">{{ result.content }}</div>
            </div>
          </div>
          <div v-if="knowledgeStore.error" class="error-text">{{ knowledgeStore.error }}</div>
        </a-card>
      </a-col>
    </a-row>
  </div>
</template>

<style scoped>
.page-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 16px;
}

.page-title {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
}

.page-subtitle {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--color-text-3);
}

.panel {
  border-radius: 8px;
}

.doc-summary {
  display: flex;
  gap: 6px;
  margin-bottom: 8px;
}

.progress-text {
  font-size: 11px;
  color: var(--color-text-3);
  margin-bottom: 8px;
}

.doc-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-height: 520px;
  overflow: auto;
}

.doc-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 6px;
  background: var(--color-fill-1);
}

.doc-icon {
  font-size: 18px;
  color: rgb(var(--primary-6));
  flex-shrink: 0;
}

.doc-info {
  min-width: 0;
  flex: 1;
}

.doc-name {
  font-size: 13px;
  color: var(--color-text-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.doc-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 4px;
  font-size: 11px;
  color: var(--color-text-4);
}

.note {
  margin-top: 12px;
  font-size: 11px;
  color: var(--color-text-4);
  line-height: 1.7;
}

.results {
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-height: 520px;
  overflow: auto;
}

.result-item {
  padding: 10px 12px;
  border-radius: 6px;
  background: var(--color-fill-1);
}

.result-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
  font-size: 11px;
}

.result-index {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  border-radius: 3px;
  background: var(--color-fill-3);
  font-size: 10px;
}

.result-doc {
  color: var(--color-text-1);
}

.result-chunk {
  color: var(--color-text-4);
}

.result-score {
  margin-left: auto;
  color: rgb(var(--primary-6));
  font-variant-numeric: tabular-nums;
}

.result-content {
  font-size: 12px;
  line-height: 1.7;
  color: var(--color-text-2);
}

.error-text {
  margin-top: 8px;
  font-size: 11px;
  color: rgb(var(--danger-6));
}
</style>
