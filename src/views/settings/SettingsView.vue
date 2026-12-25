<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Message } from '@arco-design/web-vue'
import { IconRefresh, IconDelete, IconDownload } from '@arco-design/web-vue/es/icon'
import { useAppStore } from '@/stores/app'
import { modelService, type ModelCacheInfo } from '@/services/model.service'
import { formatBytes } from '@/utils/format'
import type { BackendType } from '@/types/model'

const appStore = useAppStore()
const cacheInfo = ref<ModelCacheInfo | null>(null)
const swState = ref('未注册')
const installState = ref('')
const clearing = ref(false)

const env = computed(() => appStore.env)
const preferredBackend = computed<BackendType | 'auto'>({
  get: () => appStore.settings.preferredBackend,
  set: (value) => void appStore.updateSettings({ preferredBackend: value }),
})

onMounted(async () => {
  await loadCacheInfo()
  if ('serviceWorker' in navigator) {
    const registration = await navigator.serviceWorker.getRegistration()
    swState.value = registration ? '已注册' : '未注册（仅生产环境注册）'
  } else {
    swState.value = '不支持 Service Worker'
  }
})

async function loadCacheInfo(): Promise<void> {
  cacheInfo.value = await modelService.getModelCacheInfo()
}

async function refresh(): Promise<void> {
  await appStore.init()
  await loadCacheInfo()
}

async function setTheme(value: 'dark' | 'light'): Promise<void> {
  await appStore.updateSettings({ theme: value })
}

async function setCameraInterval(value: number): Promise<void> {
  await appStore.updateSettings({ cameraIntervalMs: value })
}

async function setToolCalling(value: boolean): Promise<void> {
  await appStore.updateSettings({ enableToolCalling: value })
}

async function installPwa(): Promise<void> {
  const outcome = await appStore.promptInstall()
  installState.value =
    outcome === 'accepted' ? '已添加到主屏幕' : outcome === 'dismissed' ? '已取消安装' : '当前环境不支持安装'
}

async function clearModelCache(): Promise<void> {
  const removed = await modelService.clearModelCache()
  await loadCacheInfo()
  Message.success(`已清理 ${removed.length} 个模型缓存`)
}

async function clearAllData(): Promise<void> {
  clearing.value = true
  try {
    await appStore.clearAllData()
    Message.success('已清空本地业务数据')
  } finally {
    clearing.value = false
  }
}
</script>

<template>
  <div class="settings-view">
    <header class="page-header">
      <div>
        <h1 class="page-title">Settings</h1>
        <p class="page-subtitle">偏好设置、模型缓存与本地数据管理</p>
      </div>
      <a-button size="small" :loading="appStore.detecting" @click="refresh">
        <template #icon><icon-refresh /></template>
        重新检测环境
      </a-button>
    </header>

    <a-row :gutter="[16, 16]">
      <a-col :xs="24" :lg="12">
        <a-card title="偏好设置" class="panel">
          <div class="setting-row">
            <span class="setting-label">主题</span>
            <a-radio-group
              :model-value="appStore.settings.theme"
              type="button"
              size="small"
              @change="(value) => setTheme(value as 'dark' | 'light')"
            >
              <a-radio value="dark">深色</a-radio>
              <a-radio value="light">浅色</a-radio>
            </a-radio-group>
          </div>

          <div class="setting-row">
            <span class="setting-label">默认推理后端</span>
            <a-select v-model="preferredBackend" size="small" :style="{ width: '160px' }">
              <a-option value="auto">自动（优先 WebGPU）</a-option>
              <a-option value="webgpu">WebGPU</a-option>
              <a-option value="wasm">WASM</a-option>
            </a-select>
          </div>

          <div class="setting-row">
            <span class="setting-label">摄像头采样间隔</span>
            <a-slider
              :model-value="appStore.settings.cameraIntervalMs"
              :min="100"
              :max="2000"
              :step="100"
              :style="{ flex: 1 }"
              @change="(value) => setCameraInterval(Array.isArray(value) ? value[0] : value)"
            />
            <span class="setting-value">{{ appStore.settings.cameraIntervalMs }} ms</span>
          </div>

          <div class="setting-row">
            <span class="setting-label">工具调用</span>
            <a-switch
              :model-value="appStore.settings.enableToolCalling"
              @change="(value) => setToolCalling(Boolean(value))"
            />
            <span class="hint">仅允许白名单工具，模型不能执行任意代码</span>
          </div>
        </a-card>
      </a-col>

      <a-col :xs="24" :lg="12">
        <a-card title="环境信息" class="panel">
          <a-descriptions :column="1" size="small">
            <a-descriptions-item label="WebGPU">
              {{ env?.webgpu ? '支持' : '不支持' }}
            </a-descriptions-item>
            <a-descriptions-item label="WASM SIMD">
              {{ env?.wasmSimd ? '支持' : '不支持' }}
            </a-descriptions-item>
            <a-descriptions-item label="多线程 WASM">
              {{ env?.wasmThreads ? '可用' : '不可用（需跨源隔离）' }}
            </a-descriptions-item>
            <a-descriptions-item label="跨源隔离">
              {{ env?.crossOriginIsolated ? '已启用' : '未启用' }}
            </a-descriptions-item>
            <a-descriptions-item label="User-Agent">
              <span class="mono small">{{ env?.userAgent }}</span>
            </a-descriptions-item>
          </a-descriptions>
          <div class="note">
            硬件信息为浏览器自述或估算值，不作为真实硬件指标引用。
          </div>
        </a-card>
      </a-col>
    </a-row>

    <a-row :gutter="[16, 16]" class="section">
      <a-col :xs="24" :lg="12">
        <a-card title="模型缓存" class="panel">
          <div class="setting-row">
            <span class="setting-label">缓存条目</span>
            <span class="setting-value">{{ cacheInfo?.entryCount ?? 0 }}</span>
          </div>
          <div class="setting-row">
            <span class="setting-label">站点占用</span>
            <span class="setting-value">{{ formatBytes(cacheInfo?.usageBytes ?? 0) }}</span>
          </div>
          <div class="cache-names">
            <a-tag v-for="name in cacheInfo?.cacheNames ?? []" :key="name" size="small" color="gray">
              {{ name }}
            </a-tag>
          </div>
          <div class="actions">
            <a-button size="small" status="danger" @click="clearModelCache">
              <template #icon><icon-delete /></template>
              清理模型缓存
            </a-button>
          </div>
          <div class="note">仅删除模型相关 Cache Storage，不影响会话与知识库数据。</div>
        </a-card>
      </a-col>

      <a-col :xs="24" :lg="12">
        <a-card title="PWA 与本地数据" class="panel">
          <div class="setting-row">
            <span class="setting-label">Service Worker</span>
            <span class="setting-value">{{ swState }}</span>
          </div>
          <div class="actions">
            <a-button size="small" @click="installPwa">
              <template #icon><icon-download /></template>
              安装为应用
            </a-button>
            <a-popconfirm content="将清空会话、知识库与推理日志，确定？" @ok="clearAllData">
              <a-button size="small" status="danger" :loading="clearing">
                <template #icon><icon-delete /></template>
                清空业务数据
              </a-button>
            </a-popconfirm>
          </div>
          <div v-if="installState" class="hint">{{ installState }}</div>
          <div class="note">PWA 离线仅覆盖页面静态资源与已下载模型，首次使用仍需联网。</div>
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

.section {
  margin-top: 16px;
}

.panel {
  border-radius: 8px;
}

.setting-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  padding: 8px 0;
  border-bottom: 1px solid var(--color-border-1);
}

.setting-label {
  width: 120px;
  font-size: 12px;
  color: var(--color-text-2);
}

.setting-value {
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: var(--color-text-3);
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 12px 0;
}

.cache-names {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 8px;
}

.note {
  font-size: 11px;
  color: var(--color-text-4);
  line-height: 1.7;
}

.mono {
  font-family: 'SFMono-Regular', Consolas, monospace;
  font-size: 12px;
}

.small {
  font-size: 11px;
}
</style>
