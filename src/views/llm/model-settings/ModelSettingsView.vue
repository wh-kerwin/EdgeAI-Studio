<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { Message } from '@arco-design/web-vue'
import { IconArrowLeft, IconDownload, IconPauseCircle } from '@arco-design/web-vue/es/icon'
import { useChatStore } from '@/stores/chat'
import { useModelStore } from '@/stores/model'
import { formatBytes } from '@/utils/format'
import StatusTag from '@/components/common/StatusTag.vue'
import type { ToolDefinition } from '@/types/chat'

const router = useRouter()
const chatStore = useChatStore()
const modelStore = useModelStore()
const loadingIds = ref<Record<string, boolean>>({})

const llmModels = computed(() => modelStore.definitions.filter((m) => m.category === 'llm'))
const toolDefinitions = computed(() => chatStore.toolDefinitions)

async function load(modelId: string) {
  loadingIds.value = { ...loadingIds.value, [modelId]: true }
  try {
    await chatStore.loadModel(modelId)
    Message.success('模型加载完成，可以开始对话')
  } catch (error) {
    Message.error(error instanceof Error ? error.message : '加载失败')
  } finally {
    loadingIds.value = { ...loadingIds.value, [modelId]: false }
  }
}

async function unload() {
  await chatStore.unloadModel()
  Message.success('模型已卸载')
}

onMounted(() => {
  if (chatStore.loadedModelId) {
    const model = llmModels.value.find((m) => m.repo === chatStore.loadedModelId)
    if (model && !chatStore.llmStatus[model.id]) {
      chatStore.llmStatus[model.id] = 'READY'
    }
  }
})

function toolOf(record: unknown): ToolDefinition {
  return record as ToolDefinition
}
</script>

<template>
  <div class="llm-settings">
    <header class="page-header">
      <div>
        <h1 class="page-title">LLM 模型管理</h1>
        <p class="page-subtitle">本地大模型下载、加载、切换与卸载（WebLLM）</p>
      </div>
      <a-button type="text" size="small" @click="router.push({ name: 'chat' })">
        <template #icon><icon-arrow-left /></template>
        返回对话
      </a-button>
    </header>

    <a-alert type="info" class="alert">
      本地 LLM 需要 WebGPU 支持与足够的显存 / 内存；首次下载模型需要网络，之后可离线运行。
    </a-alert>

    <a-row :gutter="[16, 16]">
      <a-col v-for="model in llmModels" :key="model.id" :xs="24" :md="12" :xl="8">
        <a-card class="model-card">
          <div class="card-header">
            <span class="model-name">{{ model.name }}</span>
            <StatusTag :status="chatStore.llmStatus[model.id] ?? 'NOT_LOADED'" />
          </div>
          <p class="description">{{ model.description }}</p>
          <div class="meta">
            <span>{{ formatBytes(model.sizeMB * 1024 * 1024) }}</span>
            <span>{{ model.repo }}</span>
            <span>{{ model.license }}</span>
          </div>

          <a-progress
            v-if="chatStore.llmProgress && chatStore.llmStatus[model.id] === 'LOADING'"
            :percent="chatStore.llmProgress.progress / 100"
            size="small"
          />
          <div
            v-if="chatStore.llmProgress && chatStore.llmStatus[model.id] === 'LOADING'"
            class="progress-text"
          >
            {{ chatStore.llmProgress.status }}
          </div>

          <div class="actions">
            <a-button
              v-if="chatStore.llmStatus[model.id] !== 'READY'"
              type="primary"
              size="small"
              :loading="loadingIds[model.id]"
              @click="load(model.id)"
            >
              <template #icon><icon-download /></template>
              下载并加载
            </a-button>
            <a-button v-else size="small" status="danger" @click="unload">
              <template #icon><icon-pause-circle /></template>
              卸载
            </a-button>
            <a-link :href="`https://huggingface.co/${model.repo}`" target="_blank" class="repo-link">
              模型主页
            </a-link>
          </div>
        </a-card>
      </a-col>
    </a-row>

    <a-card title="已注册工具（白名单）" class="section">
      <a-table :data="toolDefinitions" :pagination="false" size="small" row-key="name">
        <a-table-column title="工具名" data-index="name" :width="180" />
        <a-table-column title="说明" data-index="description" />
        <a-table-column title="参数" :width="240">
          <template #cell="{ record }">
            <a-tag v-for="key in Object.keys(toolOf(record).parameters)" :key="key" size="small" color="gray">
              {{ key }}
            </a-tag>
            <span v-if="!Object.keys(toolOf(record).parameters).length" class="hint">无参数</span>
          </template>
        </a-table-column>
      </a-table>
      <div class="hint">
        说明：工具调用采用白名单注册 + 参数校验，模型只能触发已注册工具，不能执行任意代码。
      </div>
    </a-card>
  </div>
</template>

<style scoped>
.page-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  margin-bottom: 14px;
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
  margin-bottom: 14px;
}

.model-card {
  border-radius: 8px;
  height: 100%;
}

.card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}

.model-name {
  font-size: 15px;
  font-weight: 600;
}

.description {
  margin: 0 0 8px;
  font-size: 12px;
  color: var(--color-text-3);
  line-height: 1.6;
  min-height: 40px;
}

.meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 11px;
  color: var(--color-text-4);
  margin-bottom: 8px;
}

.progress-text {
  font-size: 10px;
  color: var(--color-text-4);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--color-border-1);
}

.repo-link {
  font-size: 11px;
  margin-left: auto;
}

.section {
  margin-top: 16px;
  border-radius: 8px;
}

.hint {
  font-size: 11px;
  color: var(--color-text-4);
  margin-top: 8px;
}
</style>
