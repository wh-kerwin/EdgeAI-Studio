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

const readyCount = computed(() => modelStore.records.filter((r) => r.status === 'READY').length)

function recordOf(model: ModelDefinition): ModelRecord | undefined {
  const record = modelStore.getRecord(model.id)
  if (record) return record
  if (model.category === 'llm') {
    const status = chatStore.llmStatus[model.id]
    if (status) return { definition: model, status, backend: 'webgpu', inferenceCount: 0 }
  }
  if (model.category === 'embedding' && embeddingLoaded.value) {
    return { definition: model, status: 'READY', backend: null, inferenceCount: 0 }
  }
  return undefined
}

async function onLoad(model: ModelDefinition, backend?: 'webgpu' | 'wasm') {
  loadingIds.value = { ...loadingIds.value, [model.id]: true }
  try {
    await modelStore.loadModel(model.id, backend ?? 'auto')
    if (model.category === 'embedding') embeddingLoaded.value = true
    Message.success(`${model.name} 加载完成`)
  } catch (error) {
    Message.error(error instanceof Error ? error.message : '模型加载失败')
  } finally {
    loadingIds.value = { ...loadingIds.value, [model.id]: false }
  }
}

async function onUnload(model: ModelDefinition) {
  try {
    await modelStore.unloadModel(model.id)
    if (model.category === 'embedding') embeddingLoaded.value = false
    Message.success(`${model.name} 已卸载`)
  } catch (error) {
    Message.error(error instanceof Error ? error.message : '卸载失败')
  }
}

onMounted(async () => {
  await modelStore.refreshStatus()
  embeddingLoaded.value = await modelService.isEmbeddingLoaded()
})
</script>

<template>
  <div class="model-hub">
    <header class="page-header">
      <div>
        <h1 class="page-title">Model Hub</h1>
        <p class="page-subtitle">
          模型加载、卸载、后端切换与运行状态（已就绪 {{ readyCount }} 个）
        </p>
      </div>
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
