<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import {
  IconSend,
  IconStop,
  IconRefresh,
  IconDelete,
  IconPlus,
  IconBook,
  IconTool,
  IconUser,
  IconRobot,
} from '@arco-design/web-vue/es/icon'
import { Message } from '@arco-design/web-vue'
import { useChatStore } from '@/stores/chat'
import { useModelStore } from '@/stores/model'
import { useKnowledgeStore } from '@/stores/knowledge'
import MarkdownView from '@/components/common/MarkdownView.vue'
import StatusTag from '@/components/common/StatusTag.vue'
import { formatDateTime, formatPercent } from '@/utils/format'

const router = useRouter()
const chatStore = useChatStore()
const modelStore = useModelStore()
const knowledgeStore = useKnowledgeStore()

const draft = ref('')
const useRag = ref(false)
const messagesEl = ref<HTMLElement | null>(null)
const selectedModelId = ref('')

const llmModels = computed(() => modelStore.definitions.filter((m) => m.category === 'llm'))
const hasDocuments = computed(() => knowledgeStore.documents.some((doc) => doc.indexed))

onMounted(async () => {
  await chatStore.loadSessions()
  await knowledgeStore.loadDocuments()
  if (chatStore.loadedModelId) {
    const model = llmModels.value.find((m) => m.repo === chatStore.loadedModelId)
    if (model) selectedModelId.value = model.id
  }
})

watch(
  () => chatStore.messages.length,
  async () => {
    await nextTick()
    if (messagesEl.value) {
      messagesEl.value.scrollTop = messagesEl.value.scrollHeight
    }
  },
)

async function loadSelectedModel(): Promise<void> {
  if (!selectedModelId.value) {
    Message.warning('请选择模型')
    return
  }
  try {
    await chatStore.loadModel(selectedModelId.value)
    Message.success('模型加载完成')
  } catch (error) {
    Message.error(error instanceof Error ? error.message : '加载失败')
  }
}

async function send(): Promise<void> {
  const query = draft.value.trim()
  if (!query || chatStore.streaming) return
  if (!chatStore.isModelReady) {
    Message.warning('请先加载 LLM 模型')
    return
  }
  draft.value = ''
  await chatStore.generate(query, { useRag: useRag.value })
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault()
    void send()
  }
}

function newSession(): void {
  if (!selectedModelId.value) {
    Message.warning('请先选择模型')
    return
  }
  void chatStore.createSession(selectedModelId.value)
}

async function deleteSession(id: string): Promise<void> {
  await chatStore.deleteSession(id)
}

async function clearContext(): Promise<void> {
  await chatStore.clearContext()
}
</script>

<template>
  <div class="chat-view">
    <aside class="sessions">
      <div class="sessions-header">
        <span>会话</span>
        <a-button type="text" size="mini" @click="newSession">
          <template #icon><icon-plus /></template>
          新建
        </a-button>
      </div>

      <div class="model-select">
        <a-select v-model="selectedModelId" size="small" placeholder="选择 LLM 模型" :style="{ width: '100%' }">
          <a-option v-for="model in llmModels" :key="model.id" :value="model.id">{{ model.name }}</a-option>
        </a-select>
        <a-button size="mini" type="primary" long :loading="chatStore.llmStatus[selectedModelId] === 'LOADING'" @click="loadSelectedModel">
          {{ chatStore.isModelReady ? '重新加载' : '加载模型' }}
        </a-button>
      </div>

      <div class="session-list">
        <div
          v-for="session in chatStore.sessions"
          :key="session.id"
          class="session-item"
          :class="{ active: session.id === chatStore.activeSessionId }"
          @click="chatStore.switchSession(session.id)"
        >
          <icon-message class="session-icon" />
          <div class="session-info">
            <div class="session-title">{{ session.title }}</div>
            <div class="session-meta">{{ formatDateTime(session.updatedAt) }}</div>
          </div>
          <a-button class="session-delete" type="text" size="mini" status="danger" @click.stop="deleteSession(session.id)">
            <template #icon><icon-delete /></template>
          </a-button>
        </div>
        <a-empty v-if="!chatStore.sessions.length" description="暂无会话" />
      </div>
    </aside>

    <section class="conversation">
      <header class="conversation-header">
        <div class="conversation-title">
          {{ chatStore.activeSession?.title ?? '本地对话' }}
          <StatusTag :status="chatStore.llmStatus[selectedModelId] ?? (chatStore.isModelReady ? 'READY' : 'NOT_LOADED')" />
        </div>
        <div class="conversation-actions">
          <a-button size="mini" :disabled="chatStore.streaming || !chatStore.messages.length" @click="chatStore.regenerate()">
            <template #icon><icon-refresh /></template>
            重新生成
          </a-button>
          <a-popconfirm content="清空当前会话上下文？" @ok="clearContext">
            <a-button size="mini" status="danger" :disabled="chatStore.streaming">
              <template #icon><icon-delete /></template>
              清空上下文
            </a-button>
          </a-popconfirm>
        </div>
      </header>

      <div ref="messagesEl" class="messages">
        <div v-if="!chatStore.messages.length" class="empty-state">
          <icon-robot class="empty-icon" />
          <div class="empty-title">开始本地对话</div>
          <div class="empty-desc">模型下载后全程在浏览器内推理，数据不会离开设备</div>
        </div>

        <div
          v-for="message in chatStore.messages"
          :key="message.id"
          class="message"
          :class="message.role"
        >
          <div class="message-avatar">
            <icon-user v-if="message.role === 'user'" />
            <icon-robot v-else />
          </div>
          <div class="message-body">
            <MarkdownView
              :content="message.content"
              :streaming="chatStore.streaming && message === chatStore.messages[chatStore.messages.length - 1]"
            />

            <div v-if="message.toolCalls?.length" class="tool-calls">
              <a-tag v-for="call in message.toolCalls" :key="call.name" size="small" :color="call.success ? 'green' : 'red'">
                <template #icon><icon-tool /></template>
                {{ call.name }}
              </a-tag>
            </div>

            <div v-if="message.citations?.length" class="citations">
              <div class="citations-title">
                <icon-book />
                引用来源（{{ message.citations.length }}）
              </div>
              <div v-for="(citation, index) in message.citations" :key="`${citation.documentId}-${citation.chunkIndex}`" class="citation">
                <span class="citation-index">[{{ index + 1 }}]</span>
                <span class="citation-name">{{ citation.documentName }}</span>
                <span class="citation-snippet">{{ citation.snippet }}</span>
                <span class="citation-score">{{ formatPercent(citation.score) }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="composer">
        <div class="composer-options">
          <a-checkbox v-model="useRag" :disabled="!hasDocuments">
            <template #icon><icon-book /></template>
            使用知识库检索
          </a-checkbox>
          <span class="hint" v-if="!hasDocuments">（暂无已索引文档）</span>
          <a-button v-if="chatStore.streaming" size="mini" status="danger" @click="chatStore.interrupt()">
            <template #icon><icon-stop /></template>
            停止
          </a-button>
        </div>

        <div class="composer-input">
          <a-textarea
            v-model="draft"
            placeholder="输入消息，Enter 发送，Shift + Enter 换行"
            :auto-size="{ minRows: 2, maxRows: 6 }"
            :disabled="chatStore.streaming"
            @keydown="onKeydown"
          />
          <a-button
            type="primary"
            :disabled="!draft.trim() || chatStore.streaming"
            @click="send"
          >
            <template #icon><icon-send /></template>
          </a-button>
        </div>

        <div v-if="chatStore.llmProgress" class="progress-text">
          模型下载：{{ chatStore.llmProgress.progress }}%
        </div>
        <div v-if="chatStore.error" class="error-text">{{ chatStore.error }}</div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.chat-view {
  display: grid;
  grid-template-columns: 260px 1fr;
  gap: 16px;
  height: calc(100vh - 128px);
}

.sessions {
  display: flex;
  flex-direction: column;
  border-radius: 8px;
  border: 1px solid var(--color-border-2);
  background: var(--color-bg-2);
  overflow: hidden;
}

.sessions-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  border-bottom: 1px solid var(--color-border-1);
  font-size: 13px;
  font-weight: 600;
}

.model-select {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--color-border-1);
}

.session-list {
  flex: 1;
  overflow: auto;
  padding: 6px;
}

.session-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px;
  border-radius: 6px;
  cursor: pointer;
}

.session-item:hover {
  background: var(--color-fill-2);
}

.session-item.active {
  background: var(--color-fill-3);
}

.session-icon {
  flex-shrink: 0;
  color: var(--color-text-3);
}

.session-info {
  min-width: 0;
  flex: 1;
}

.session-title {
  font-size: 12px;
  color: var(--color-text-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.session-meta {
  font-size: 10px;
  color: var(--color-text-4);
}

.session-delete {
  opacity: 0;
}

.session-item:hover .session-delete {
  opacity: 1;
}

.conversation {
  display: flex;
  flex-direction: column;
  border-radius: 8px;
  border: 1px solid var(--color-border-2);
  background: var(--color-bg-2);
  overflow: hidden;
}

.conversation-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 16px;
  border-bottom: 1px solid var(--color-border-1);
}

.conversation-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 500;
}

.conversation-actions {
  display: flex;
  gap: 8px;
}

.messages {
  flex: 1;
  overflow: auto;
  padding: 16px;
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 100%;
  gap: 8px;
  color: var(--color-text-3);
}

.empty-icon {
  font-size: 42px;
  color: rgb(var(--primary-6));
  opacity: 0.6;
}

.empty-title {
  font-size: 15px;
  color: var(--color-text-2);
}

.empty-desc {
  font-size: 11px;
  color: var(--color-text-4);
}

.message {
  display: flex;
  gap: 10px;
  margin-bottom: 18px;
}

.message.user {
  flex-direction: row-reverse;
}

.message-avatar {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--color-fill-2);
  flex-shrink: 0;
  font-size: 14px;
  color: var(--color-text-2);
}

.message.user .message-avatar {
  background: rgb(64 128 255 / 15%);
  color: rgb(var(--primary-6));
}

.message-body {
  max-width: 78%;
}

.message.user .message-body {
  background: var(--color-fill-2);
  padding: 8px 12px;
  border-radius: 8px;
}

.tool-calls {
  display: flex;
  gap: 6px;
  margin-top: 8px;
}

.citations {
  margin-top: 8px;
  padding: 8px 10px;
  border-radius: 6px;
  border: 1px solid var(--color-border-1);
  background: var(--color-fill-1);
  font-size: 11px;
}

.citations-title {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-bottom: 4px;
  color: var(--color-text-3);
}

.citation {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 2px 0;
}

.citation-index {
  color: rgb(var(--primary-6));
}

.citation-name {
  color: var(--color-text-2);
}

.citation-snippet {
  color: var(--color-text-4);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 420px;
}

.citation-score {
  color: var(--color-text-4);
  font-variant-numeric: tabular-nums;
}

.composer {
  border-top: 1px solid var(--color-border-1);
  padding: 10px 16px 12px;
}

.composer-options {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}

.hint {
  font-size: 10px;
  color: var(--color-text-4);
}

.composer-input {
  display: flex;
  align-items: flex-end;
  gap: 8px;
}

.composer-input :deep(.arco-textarea) {
  font-size: 13px;
}

.progress-text {
  font-size: 11px;
  color: var(--color-text-3);
  margin-top: 6px;
}

.error-text {
  margin-top: 6px;
  font-size: 11px;
  color: rgb(var(--danger-6));
}

@media (max-width: 900px) {
  .chat-view {
    grid-template-columns: 1fr;
    height: auto;
  }

  .sessions {
    max-height: 240px;
  }
}
</style>
