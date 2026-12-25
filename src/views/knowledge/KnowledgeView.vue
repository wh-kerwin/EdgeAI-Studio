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

async function onFilesChange(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = ''
  for (const file of files) {
    uploadingName.value = file.name
    await knowledgeStore.ingest(file)
  }
  uploadingName.value = ''
}

async function removeDocument(document: KnowledgeDocument) {
  await knowledgeStore.deleteDocument(document.id)
  Message.success(`已删除《${document.name}》`)
}

async function search() {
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
        <p class="page-subtitle">文档解析、分块、向量化与本地 RAG 检索，全部在浏览器内完成</p>
      </div>
      <a-button type="primary" size="small" :loading="knowledgeStore.ingesting" @click="pickFiles">
        <template #icon><icon-upload /></template>
        上传文档
      </a-button>
      <input
        ref="fileInput"
        type="file"
        accept=".txt,.md,.markdown,.pdf"
        multiple
        hidden
        @change="onFilesChange"
      />
    </header>

    <a-alert v-if="knowledgeStore.error" type="error" class="alert">{{ knowledgeStore.error }}</a-alert>

    <a-row :gutter="[16, 16]">
      <a-col :xs="24" :lg="10">
        <a-card class="panel" title="本地文档">
          <div class="summary">
            <span>共 {{ documents.length }} 篇</span>
            <span>已索引 {{ knowledgeStore.indexedCount() }} 篇</span>
            <span>分块 {{ knowledgeStore.totalChunks() }} 段</span>
          </div>

          <div v-if="knowledgeStore.ingesting" class="ingest-box">
            <div class="ingest-text">
              {{ uploadingName }} · {{ knowledgeStore.ingestProgress?.message }}
            </div>
            <a-progress :percent="progressPercent / 100" size="small" />
          </div>

          <div class="doc-list">
            <div v-for="doc in documents" :key="doc.id" class="doc-row">
              <icon-file class="doc-icon" />
              <div class="doc-main">
                <div class="doc-name">{{ doc.name }}</div>
                <div class="doc-meta">
                  <a-tag size="small" :color="docTypeTag(doc.type)">
                    {{ knowledgeStore.documentTypeLabel(doc.type) }}
                  </a-tag>
                  <span>{{ formatBytes(doc.size) }}</span>
                  <span>{{ doc.chunkCount }} 段</span>
                  <span>{{ formatDateTime(doc.createdAt) }}</span>
                </div>
              </div>
              <a-tag v-if="doc.indexed" size="small" color="green">已索引</a-tag>
              <a-tag v-else size="small" color="orange">未完成</a-tag>
              <a-button type="text" size="mini" status="danger" @click="removeDocument(doc)">
                <template #icon><icon-delete /></template>
              </a-button>
            </div>
            <a-empty v-if="!documents.length" description="上传 TXT / Markdown / PDF 建立知识库" />
          </div>

          <div class="note">
            文档解析限制 20MB；模型权重不写入业务表，向量与分块存储在 IndexedDB。
          </div>
        </a-card>
      </a-col>

      <a-col :xs="24" :lg="14">
        <a-card class="panel" title="检索测试">
          <div class="search-bar">
            <a-input v-model="query" placeholder="输入问题测试相似度检索" @keydown.enter="search" />
            <a-button type="primary" size="small" :loading="knowledgeStore.searching" @click="search">
              <template #icon><icon-search /></template>
              检索
            </a-button>
          </div>

          <div v-if="searchResults.length" class="results">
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
          <a-empty v-else description="检索结果会显示在这里，回答问题时会使用相同链路" />
        </a-card>
      </a-col>
    </a-row>

    <a-card class="panel section" title="RAG 流程">
      <a-steps :current="4" size="small" class="steps">
        <a-step description="上传 TXT / MD / PDF">解析文本</a-step>
        <a-step description="清洗 + 分块">文本处理</a-step>
        <a-step description="Transformers.js">Embedding</a-step>
        <a-step description="IndexedDB + 余弦相似度">检索与引用</a-step>
      </a-steps>
      <div class="note">
        Embedding 模型与 LLM 是两个独立模型，分别加载与卸载，避免互相影响。
      </div>
    </a-card>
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

.alert {
  margin-bottom: 12px;
}

.panel {
  border-radius: 8px;
}

.summary {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 10px;
  font-size: 11px;
  color: var(--color-text-3);
}

.ingest-box {
  padding: 8px 10px;
  margin-bottom: 10px;
  border-radius: 6px;
  background: var(--color-fill-1);
}

.ingest-text {
  font-size: 11px;
  color: var(--color-text-2);
  margin-bottom: 4px;
}

.doc-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 420px;
  overflow: auto;
}

.doc-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 6px;
  background: var(--color-fill-1);
}

.doc-icon {
  font-size: 18px;
  color: rgb(var(--primary-6));
  flex-shrink: 0;
}

.doc-main {
  min-width: 0;
  flex: 1;
}

.doc-name {
  font-size: 12px;
  color: var(--color-text-1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.doc-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 2px;
  font-size: 10px;
  color: var(--color-text-4);
}

.search-bar {
  display: flex;
  gap: 8px;
  margin-bottom: 12px;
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

.section {
  margin-top: 16px;
}

.steps {
  margin-bottom: 12px;
}

.note {
  font-size: 11px;
  color: var(--color-text-4);
  line-height: 1.7;
}
</style>
