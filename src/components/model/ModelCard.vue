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

const backendSupport = computed(() => {
  const items: string[] = []
  if (props.model.supportsWebGPU) items.push('WebGPU')
  if (props.model.supportsWasm) items.push('WASM')
  return items.join(' / ')
})

const loadedBackend = computed(() => props.record?.backend?.toUpperCase() ?? null)
</script>

<template>
  <a-card class="model-card" :class="{ 'is-active': status === 'READY' }" :hoverable="false">
    <div class="card-header">
      <div class="title-block">
        <span class="model-name">{{ model.name }}</span>
        <a-tag size="small" color="arcoblue" class="category-tag">{{ model.category.toUpperCase() }}</a-tag>
      </div>
      <StatusTag :status="status" />
    </div>

    <p class="description">{{ model.description }}</p>

    <div class="meta">
      <span class="meta-item"><icon-storage /> {{ runtimeLabel }}</span>
      <span class="meta-item">约 {{ formatBytes(model.sizeMB * 1024 * 1024) }}</span>
      <span class="meta-item">{{ backendSupport }}</span>
    </div>

    <div v-if="progress" class="progress-block">
      <a-progress :percent="progressPercent / 100" :stroke-width="6" size="small" />
      <div class="progress-text">
        {{ progress.status }} · {{ progressPercent.toFixed(0) }}%
      </div>
    </div>

    <div v-if="record?.lastError" class="error-text">{{ record.lastError }}</div>

    <div v-if="record" class="runtime-info">
      <span v-if="loadedBackend" class="backend-badge">当前后端 {{ loadedBackend }}</span>
      <span v-if="record.loadDurationMs">加载 {{ (record.loadDurationMs / 1000).toFixed(1) }}s</span>
      <span v-if="record.inferenceCount">推理 {{ record.inferenceCount }} 次</span>
    </div>

    <div class="actions">
      <template v-if="canUnload">
        <a-button size="small" status="danger" :disabled="isBusy" @click="emit('unload')">
          <template #icon><icon-pause-circle /></template>
          卸载
        </a-button>
        <a-button
          v-if="model.supportsWebGPU"
          size="small"
          :disabled="isBusy"
          @click="emit('load', 'webgpu')"
        >
          WebGPU
        </a-button>
        <a-button
          v-if="model.supportsWasm"
          size="small"
          :disabled="isBusy"
          @click="emit('load', 'wasm')"
        >
          WASM
        </a-button>
      </template>
      <template v-else>
        <a-button type="primary" size="small" :loading="loading" @click="emit('load')">
          <template #icon><icon-download /></template>
          加载模型
        </a-button>
        <a-button
          v-if="model.supportsWasm && model.supportsWebGPU"
          size="small"
          :disabled="loading"
          @click="emit('load', 'wasm')"
        >
          WASM
        </a-button>
      </template>
      <slot name="extra" />
      <a-link v-if="model.repo" :href="`https://huggingface.co/${model.repo}`" target="_blank" class="repo-link">
        模型主页 <icon-launch />
      </a-link>
    </div>
  </a-card>
</template>

<style scoped>
.model-card {
  height: 100%;
  border-radius: 8px;
  transition: border-color 0.2s;
}

.model-card.is-active {
  border-color: rgb(64 128 255 / 45%);
}

.card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}

.title-block {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.model-name {
  font-size: 15px;
  font-weight: 600;
  color: var(--color-text-1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.category-tag {
  font-size: 10px;
}

.description {
  margin: 0 0 10px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--color-text-3);
  min-height: 38px;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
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
