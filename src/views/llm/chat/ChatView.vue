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
const currentModelStatus = computed(() =>
  selectedModelId.value ? chatStore.llmStatus[selectedModelId.value] : undefined,
)
const canSend = computed(() => draft.value.trim().length > 0 && !chatStore.streaming && chatStore.isModelReady)

watch(
  () => chatStore.loadedModelId,
  (id) => {
    const model = llmModels.value.find((m) => m.repo === id)
    if (model) selectedModelId.value = model.id
  },
  { immediate: true },
)

onMounted(async () => {
  await chatStore.loadSessions()
  await knowledgeStore.loadDocuments()
  const firstModel = llmModels.value[0]
  if (!selectedModelId.value && firstModel) selectedModelId.value = firstModel.id
  await scrollToBottom()
})

async function loadModel() {
  if (!selectedModelId.value) return
  try {
    await chatStore.loadModel(selectedModelId.value)
    Message.success('模型加载完成')
  } catch (error) {
    Message.error(error instanceof Error ? error.message : '加载失败')
  }
}

async function unloadModel() {
  await chatStore.unloadModel()
  Message.success('模型已卸载')
}

async function newSession() {
  await chatStore.createSession(selectedModelId.value)
  draft.value = ''
}

async function switchSession(id: string) {
  await chatStore.switchSession(id)
  await scrollToBottom()
}

async function removeSession(id: string) {
  await chatStore.deleteSession(id)
}

async function send() {
  const query = draft.value.trim()
  if (!query) return
  draft.value = ''
  await chatStore.generate(query, { useRag: useRag.value })
  await scrollToBottom()
}

async function regenerate() {
  await chatStore.regenerate()
  await scrollToBottom()
}

async function clearContext() {
  await chatStore.clearContext()
  Message.success('上下文已清空')
}

function stop() {
  chatStore.interrupt()
}

function onKeyDown(event: KeyboardEvent) {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault()
    void send()
  }
}

async function scrollToBottom() {
  await nextTick()
  if (messagesEl.value) messagesEl.value.scrollTop = messagesEl.value.scrollHeight
}

function toSettings() {
  router.push({ name: 'llm-models' })
}

function formatCitationScore(score: number): string {
  return formatPercent(score)
}
</script>

<template>
  <div class="chat-view">
    <aside class="sessions">
      <div class="sessions-header">
        <span class="sessions-title">会话</span>
        <a-button type="text" size="mini" @click="newSession">
          <template #icon><icon-plus /></template>
        </a-button>
      </div>
      <div class="session-list">
        <div
          v-for="session in chatStore.sessions"
          :key="session.id"
          class="session-item"
          :class="{ active: session.id === chatStore.activeSessionId }"
          @click="switchSession(session.id)"
        >
          <div class="session-name">{{ session.title }}</div>
          <div class="session-meta">{{ formatDateTime(session.updatedAt) }}</div>
          <a-button
            class="session-delete"
            type="text"
            size="mini"
            status="danger"
            @click.stop="removeSession(session.id)"
          >
            <template #icon><icon-delete /></template>
          </a-button>
        </div>
        <div v-if="!chatStore.sessions.length" class="session-empty">暂无会话</div>
      </div>

      <div class="model-panel">
        <div class="panel-title">本地模型</div>
        <a-select v-model="selectedModelId" size="small" :disabled="chatStore.streaming">
          <a-option v-for="model in llmModels" :key="model.id" :value="model.id">{{ model.name }}</a-option>
        </a-select>
        <div class="model-status">
          <span v-if="currentModelStatus" class="status-wrap">
            <StatusTag :status="currentModelStatus" />
          </span>
          <span v-else class="status-idle">未加载</span>
          <a-button
            v-if="!chatStore.isModelReady"
            type="primary"
            size="mini"
            :loading="currentModelStatus === 'LOADING'"
            @click="loadModel"
          >
            加载模型
          </a-button>
          <a-button v-else size="mini" status="danger" @click="unloadModel">卸载</a-button>
        </div>
        <a-progress
          v-if="chatStore.llmProgress"
          :percent="chatStore.llmProgress.progress / 100"
          size="small"
        />
        <div v-if="chatStore.llmProgress" class="progress-text">
          {{ chatStore.llmProgress.status }}
        </div>
        <a-link class="settings-link" @click="toSettings">模型管理</a-link>
      </div>
    </aside>

    <section class="conversation">
      <div class="chat-header">
        <div class="chat-title">{{ chatStore.activeSession?.title ?? '新会话' }}</div>
        <div class="chat-actions">
          <a-tag size="small" :color="chatStore.isModelReady ? 'green' : 'gray'">
            {{ chatStore.isModelReady ? '模型就绪' : '模型未加载' }}
          </a-tag>
          <a-tag size="small" color="arcoblue">
            <template #icon><icon-book /></template>
            知识库 {{ knowledgeStore.documents.length }} 篇
          </a-tag>
          <a-button
            type="text"
            size="mini"
            :disabled="chatStore.streaming || !chatStore.messages.length"
            @click="clearContext"
          >
            清空上下文
          </a-button>
        </div>
      </div>

      <div ref="messagesEl" class="messages">
        <div v-if="!chatStore.messages.length" class="empty-chat">
          <div class="empty-title">开始本地对话</div>
          <div class="empty-hint">
            模型下载后，推理完全在浏览器中执行；开启「知识库问答」会先检索本地文档再回答。
          </div>
        </div>

        <div
          v-for="message in chatStore.messages"
          :key="message.id"
          class="message"
          :class="message.role === 'user' ? 'is-user' : 'is-assistant'"
        >
          <div class="avatar">
            <icon-user v-if="message.role === 'user'" />
            <icon-robot v-else />
          </div>
          <div class="bubble">
            <template v-if="message.role === 'user'">
              <div class="user-text">{{ message.content }}</div>
            </template>
            <template v-else>
              <MarkdownView
                v-if="message.content"
                :content="message.content"
                :streaming="chatStore.streaming && message === chatStore.messages[chatStore.messages.length - 1]"
              />
              <div v-else class="typing">正在生成…</div>

              <div v-if="message.toolCalls?.length" class="tool-calls">
                <div v-for="(call, index) in message.toolCalls" :key="`${call.name}-${index}`" class="tool-call">
                  <icon-tool />
                  <span class="tool-name">{{ call.name }}</span>
                  <span class="tool-result">{{ call.result.slice(0, 120) }}</span>
                </div>
              </div>

              <div v-if="message.citations?.length" class="citations">
                <div class="citations-title">引用来源</div>
                <div v-for="(citation, index) in message.citations" :key="index" class="citation">
                  <span class="citation-index">[{{ index + 1 }}]</span>
                  <span class="citation-name">{{ citation.documentName }}</span>
                  <span class="citation-snippet">{{ citation.snippet }}</span>
                  <span class="citation-score">{{ formatCitationScore(citation.score) }}</span>
                </div>
              </div>
            </template>
          </div>
        </div>
      </div>

      <div class="composer">
        <div class="composer-options">
          <a-checkbox v-model="useRag">知识库问答（RAG）</a-checkbox>
          <span class="hint">开启后先检索本地文档，再基于片段回答</span>
          <a-button
            type="text"
            size="mini"
            :disabled="chatStore.streaming || !chatStore.messages.length"
            @click="regenerate"
          >
            <template #icon><icon-refresh /></template>
            重新生成
          </a-button>
        </div>
        <div class="composer-input">
          <a-textarea
            v-model="draft"
            :auto-size="{ minRows: 2, maxRows: 5 }"
            placeholder="输入问题，Enter 发送，Shift + Enter 换行"
            :disabled="!chatStore.isModelReady"
            @keydown="onKeyDown"
          />
          <div class="composer-buttons">
            <a-button
              v-if="chatStore.streaming"
              type="primary"
              status="danger"
              @click="stop"
            >
              <template #icon><icon-stop /></template>
              停止
            </a-button>
            <a-button v-else type="primary" :disabled="!canSend" @click="send">
              <template #icon><icon-send /></template>
              发送
            </a-button>
          </div>
        </div>
        <div v-if="chatStore.error" class="error-text">{{ chatStore.error }}</div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.chat-view {
  display: grid;
  grid-template-columns: 240px 1fr;
  gap: 16px;
  height: calc(100vh - 56px - 32px);
  min-height: 560px;
}

.sessions {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--color-border-2);
  border-radius: 8px;
  background: var(--color-bg-2);
  overflow: hidden;
}

.sessions-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  border-bottom: 1px solid var(--color-border-1);
}

.sessions-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--color-text-2);
}

.session-list {
  flex: 1;
  overflow: auto;
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.session-item {
  position: relative;
  padding: 8px 10px;
  padding-right: 28px;
  border-radius: 6px;
  cursor: pointer;
  transition: background-color 0.15s;
}

.session-item:hover {
  background: var(--color-fill-2);
}

.session-item.active {
  background: rgb(var(--primary-6) / 12%);
}

.session-name {
  font-size: 12px;
  color: var(--color-text-1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.session-meta {
  margin-top: 2px;
  font-size: 10px;
  color: var(--color-text-4);
}

.session-delete {
  position: absolute;
  right: 2px;
  top: 50%;
  transform: translateY(-50%);
  opacity: 0;
}

.session-item:hover .session-delete {
  opacity: 1;
}

.session-empty {
  padding: 12px;
  font-size: 11px;
  color: var(--color-text-4);
  text-align: center;
}

.model-panel {
  padding: 10px 12px;
  border-top: 1px solid var(--color-border-1);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.panel-title {
  font-size: 11px;
  color: var(--color-text-3);
}

.model-status {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.status-idle {
  font-size: 11px;
  color: var(--color-text-4);
}

.progress-text {
  font-size: 10px;
  color: var(--color-text-4);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.settings-link {
  font-size: 11px;
}

.conversation {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--color-border-2);
  border-radius: 8px;
  background: var(--color-bg-2);
  overflow: hidden;
}

.chat-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--color-border-1);
}

.chat-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--color-text-1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.chat-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.messages {
  flex: 1;
  overflow: auto;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.empty-chat {
  margin: auto;
  text-align: center;
}

.empty-title {
  font-size: 15px;
  color: var(--color-text-2);
  margin-bottom: 6px;
}

.empty-hint {
  font-size: 12px;
  color: var(--color-text-4);
  max-width: 420px;
  line-height: 1.7;
}

.message {
  display: flex;
  gap: 10px;
}

.message.is-user {
  flex-direction: row-reverse;
}

.avatar {
  width: 28px;
  height: 28px;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--color-fill-3);
  color: var(--color-text-2);
  font-size: 15px;
  flex-shrink: 0;
}

.is-assistant .avatar {
  background: rgb(var(--primary-6) / 15%);
  color: rgb(var(--primary-6));
}

.bubble {
  max-width: min(760px, 100%);
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--color-fill-1);
}

.is-user .bubble {
  background: rgb(var(--primary-6) / 12%);
}

.user-text {
  font-size: 13px;
  line-height: 1.7;
  color: var(--color-text-1);
  white-space: pre-wrap;
}

.typing {
  font-size: 12px;
  color: var(--color-text-4);
}

.tool-calls {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 10px;
}

.tool-call {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 8px;
  border-radius: 4px;
  background: var(--color-fill-2);
  font-size: 11px;
}

.tool-name {
  color: rgb(var(--primary-6));
}

.tool-result {
  color: var(--color-text-3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.citations {
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px dashed var(--color-border-2);
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.citations-title {
  font-size: 10px;
  color: var(--color-text-4);
}

.citation {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  font-size: 11px;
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

.composer-buttons {
  display: flex;
  gap: 6px;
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
