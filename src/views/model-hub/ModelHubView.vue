<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Message } from '@arco-design/web-vue'
import type { ModelCategory, ModelDefinition, ModelRecord } from '@/types/model'
import { useModelStore } from '@/stores/model'
import { useChatStore } from '@/stores/chat'
import { modelService } from '@/services/model.service'
import ModelCard from '@/components/model/ModelCard.vue'

const modelStore = useModelStore()
const chatStore = useChatStore()

const category = ref<ModelCategory | 'all'>('all')
const loadingIds = ref<Record<string, boolean>>({})
const embeddingLoaded = ref(false)

const categories: Array<{ value: ModelCategory | 'all'; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'vision', label: 'Vision' },
  { value: 'llm', label: 'LLM' },
  { value: 'embedding', label: 'Embedding' },
  { value: 'nlp', label: 'NLP' },
  { value: 'ocr', label: 'OCR' },
]

const filtered = computed(() =>
  modelStore.definitions.filter((model) => category.value === 'all' || model.category === category.value),
)

onMounted(async () => {
  await modelStore.refreshStatus()
  embeddingLoaded.value = await modelService.isEmbeddingLoaded()
})

function recordOf(model: ModelDefinition): ModelRecord | undefined {
  if (model.category === 'vision') return modelStore.getRecord(model.id)
  if (model.category === 'embedding') {
    return {
      definition: model,
      status: embeddingLoaded.value ? 'READY' : 'NOT_LOADED',
      backend: embeddingLoaded.value ? 'webgpu' : null,
      inferenceCount: 0,
    }
  }
  if (model.category === 'llm') {
    return {
      definition: model,
      status: chatStore.llmStatus[model.id] ?? (chatStore.loadedModelId === model.repo ? 'READY' : 'NOT_LOADED'),
      backend: chatStore.isModelReady ? 'webgpu' : null,
      inferenceCount: 0,
    }
  }
  return undefined
}

async function onLoad(model: ModelDefinition, backend?: 'webgpu' | 'wasm') {
  loadingIds.value = { ...loadingIds.value, [model.id]: true }
  try {
    await modelStore.loadModel(model.id, backend ?? 'auto')
    if (model.category === 'embedding') embeddingLoaded.value = await modelService.isEmbeddingLoaded()
    Message.success(`已加载 ${model.name}`)
  } catch (error) {
    Message.error(error instanceof Error ? error.message : '加载失败')
  } finally {
    loadingIds.value = { ...loadingIds.value, [model.id]: false }
  }
}

async function onUnload(model: ModelDefinition) {
  loadingIds.value = { ...loadingIds.value, [model.id]: true }
  try {
    await modelStore.unloadModel(model.id)
    if (model.category === 'embedding') embeddingLoaded.value = false
    Message.success(`已卸载 ${model.name}`)
  } catch (error) {
    Message.error(error instanceof Error ? error.message : '卸载失败')
  } finally {
    loadingIds.value = { ...loadingIds.value, [model.id]: false }
  }
}
</script>

<template>
  <div class="model-hub-view">
    <header class="page-header">
      <h1 class="page-title">Model Hub</h1>
      <p class="page-subtitle">模型目录与生命周期管理：下载、加载、切换后端、卸载</p>
    </header>

    <a-radio-group v-model="category" type="button" size="small" class="filter">
      <a-radio v-for="item in categories" :key="item.value" :value="item.value">{{ item.label }}</a-radio>
    </a-radio-group>

    <a-row :gutter="[16, 16]" class="grid">
      <a-col v-for="model in filtered" :key="model.id" :xs="24" :sm="12" :lg="8" :xl="6">
        <ModelCard
          :model="model"
          :record="recordOf(model)"
          :progress="modelStore.progress[model.id]"
          :loading="loadingIds[model.id]"
          @load="(backend) => onLoad(model, backend)"
          @unload="onUnload(model)"
        />
      </a-col>
    </a-row>

    <a-alert v-if="!filtered.length" type="warning">该分类下暂无内置模型</a-alert>
  </div>
</template>

<style scoped>
.page-header {
  margin-bottom: 14px;
}

.page-title {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
  color: var(--color-text-1);
}

.page-subtitle {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--color-text-3);
}

.filter {
  margin-bottom: 16px;
}

.grid {
  margin-bottom: 16px;
}
</style>
