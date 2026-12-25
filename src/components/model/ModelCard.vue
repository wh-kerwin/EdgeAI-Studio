<script setup lang="ts">
import { computed } from 'vue'
import { IconDownload, IconLaunch, IconPauseCircle, IconStorage } from '@arco-design/web-vue/es/icon'
import type { LoadProgress, ModelDefinition, ModelRecord } from '@/types/model'
import { formatBytes } from '@/utils/format'
import StatusTag from '@/components/common/StatusTag.vue'

const props = defineProps<{
  model: ModelDefinition
  record?: ModelRecord
  progress?: LoadProgress
  loading?: boolean
  selectable?: boolean
}>()

const emit = defineEmits<{
  load: [backend?: 'webgpu' | 'wasm']
  unload: []
}>()

const status = computed(() => props.record?.status ?? 'NOT_LOADED')
const progressPercent = computed(() => props.progress?.progress ?? 0)
const isBusy = computed(() => status.value === 'DOWNLOADING' || status.value === 'LOADING' || status.value === 'UNLOADING')
const canUnload = computed(() => ['READY', 'RUNNING', 'ERROR'].includes(status.value))

const runtimeLabel = computed(() => {
  if (props.model.runtime === 'onnx') return 'ONNX Runtime Web'
  if (props.model.runtime === 'transformers') return 'Transformers.js'
  return 'WebLLM'
})

const categoryLabel = computed(() => {
  if (props.model.category === 'vision') return '视觉'
  if (props.model.category === 'llm') return 'LLM'
  if (props.model.category === 'embedding') return 'Embedding'
  if (props.model.category === 'nlp') return 'NLP'
  return 'OCR'
})

function onLoad() {
  if (canUnload.value) return
  emit('load', 'auto')
}

function onLoadWebGPU() {
  emit('load', 'webgpu')
}

function onLoadWasm() {
  emit('load', 'wasm')
}
</script>

<template>
  <a-card class="model-card" :class="{ selectable }" :hoverable="selectable">
    <template #title>
      <div class="card-title">
        <span class="model-name">{{ model.name }}</span>
        <a-tag size="small" color="arcoblue" class="category-tag">{{ categoryLabel }}</a-tag>
      </div>
    </template>

    <p class="description">{{ model.description }}</p>

    <div class="meta">
      <span class="meta-item">
        <icon-storage />
        {{ runtimeLabel }}
      </span>
      <span class="meta-item">{{ formatBytes(model.sizeMB * 1024 * 1024) }}</span>
      <span class="meta-item">{{ model.license }}</span>
      <span class="meta-item">{{ model.version }}</span>
    </div>

    <div class="runtime-info">
      <span class="backend-badge">{{ record?.backend?.toUpperCase() ?? '未选择后端' }}</span>
      <StatusTag :status="status" />
      <span v-if="isBusy" class="loading-text">处理中…</span>
    </div>

    <div v-if="isBusy && progress" class="progress-block">
      <a-progress :percent="progressPercent / 100" :show-text="false" size="small" status="normal" />
      <div class="progress-text">{{ progress.status }} {{ progressPercent }}%</div>
    </div>

    <div v-if="record?.lastError" class="error-text">{{ record.lastError }}</div>

    <div class="actions">
      <a-button
        v-if="!canUnload"
        type="primary"
        size="small"
        :loading="loading"
        :disabled="isBusy"
        @click="onLoad"
      >
        <template #icon><icon-download /></template>
        加载
      </a-button>
      <a-button v-else size="small" status="danger" :disabled="isBusy" @click="emit('unload')">
        <template #icon><icon-pause-circle /></template>
        卸载
      </a-button>

      <a-dropdown v-if="model.supportsWebGPU || model.supportsWasm" position="bottom" @select="(key) => emit('load', key as 'webgpu' | 'wasm')">
        <a-button size="small" :disabled="isBusy">
          <template #icon><icon-launch /></template>
          切换后端
        </a-button>
        <template #content>
          <a-doption v-if="model.supportsWebGPU" value="webgpu">WebGPU</a-doption>
          <a-doption v-if="model.supportsWasm" value="wasm">WASM</a-doption>
        </template>
      </a-dropdown>

      <a-link class="repo-link" :href="`https://huggingface.co/${model.repo}`" target="_blank">
        模型主页
      </a-link>
    </div>
  </a-card>
</template>

<style scoped>
.model-card {
  height: 100%;
  border-radius: 8px;
}

.card-title {
  display: flex;
  align-items: center;
  gap: 8px;
}

.model-name {
  font-size: 15px;
  font-weight: 600;
}

.category-tag {
  flex-shrink: 0;
}

.description {
  margin: 0 0 8px;
  font-size: 12px;
  color: var(--color-text-3);
  line-height: 1.6;
  min-height: 38px;
}

.meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 12px;
  margin-bottom: 8px;
}

.meta-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--color-text-3);
}

.progress-block {
  margin: 8px 0;
}

.progress-text {
  font-size: 11px;
  color: var(--color-text-3);
  margin-top: 2px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.error-text {
  font-size: 11px;
  color: rgb(var(--danger-6));
  margin: 6px 0;
  word-break: break-all;
}

.runtime-info {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 6px 0;
  font-size: 11px;
  color: var(--color-text-3);
}

.backend-badge {
  padding: 1px 6px;
  border-radius: 3px;
  background: rgb(64 128 255 / 15%);
  color: rgb(var(--primary-6));
}

.actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--color-border-1);
}

.repo-link {
  font-size: 11px;
  margin-left: auto;
}
</style>
