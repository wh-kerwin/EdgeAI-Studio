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
    swState.value = registration ? '已注册（生产环境生效）' : '未注册'
  } else {
    swState.value = '浏览器不支持 Service Worker'
  }
})

async function loadCacheInfo() {
  cacheInfo.value = await modelService.getModelCacheInfo()
}

async function refresh() {
  await appStore.init()
  await loadCacheInfo()
}

async function setTheme(value: 'dark' | 'light') {
  await appStore.updateSettings({ theme: value })
}

async function setCameraInterval(value: number) {
  await appStore.updateSettings({ cameraIntervalMs: value })
}

async function setToolCalling(value: boolean) {
  await appStore.updateSettings({ enableToolCalling: value })
}

async function clearModelCache() {
  clearing.value = true
  try {
    const removed = await modelService.clearModelCache()
    Message.success(removed.length ? `已清理 ${removed.length} 个模型缓存` : '没有可清理的模型缓存')
    await loadCacheInfo()
  } finally {
    clearing.value = false
  }
}

async function clearAllData() {
  await appStore.clearAllData()
  Message.success('本地业务数据已清空')
  await loadCacheInfo()
}

async function installPwa() {
  const outcome = await appStore.promptInstall()
  installState.value =
    outcome === 'accepted' ? '已添加到主屏幕' : outcome === 'dismissed' ? '已取消安装' : '当前环境不支持安装'
}
</script>

<template>
  <div class="settings-view">
    <header class="page-header">
      <div>
        <h1 class="page-title">Settings</h1>
        <p class="page-subtitle">运行环境、推理后端、缓存与离线能力管理</p>
      </div>
      <a-button size="small" :loading="appStore.detecting" @click="refresh">
        <template #icon><icon-refresh /></template>
        重新检测
      </a-button>
    </header>

    <a-row :gutter="[16, 16]">
      <a-col :xs="24" :lg="12">
        <a-card class="panel" title="运行环境">
          <a-descriptions :column="1" bordered size="small">
            <a-descriptions-item label="WebGPU">
              <a-tag :color="env?.webgpu ? 'green' : 'red'" size="small">
                {{ env?.webgpu ? '支持' : '不支持' }}
              </a-tag>
            </a-descriptions-item>
            <a-descriptions-item label="GPU 适配器信息">
              <span class="mono">
                {{ env?.adapterInfo?.vendor ?? '-' }} /
                {{ env?.adapterInfo?.architecture ?? '-' }} /
                {{ env?.adapterInfo?.description ?? '-' }}
              </span>
              <div class="note">适配器信息由浏览器自述，不代表完整硬件指标</div>
            </a-descriptions-item>
            <a-descriptions-item label="WASM / SIMD / 多线程">
              {{ env?.wasm ? 'WASM' : '无' }} · {{ env?.wasmSimd ? 'SIMD' : '无 SIMD' }} ·
              {{ env?.wasmThreads ? '多线程可用' : '多线程不可用' }}
            </a-descriptions-item>
            <a-descriptions-item label="跨源隔离">
              {{ env?.crossOriginIsolated ? '已启用' : '未启用（影响多线程 WASM）' }}
            </a-descriptions-item>
            <a-descriptions-item label="估算内存 / 核心">
              {{ env?.deviceMemoryGB ?? '未暴露' }} GB / {{ env?.hardwareConcurrency ?? '未暴露' }} 核
              <span class="note">（浏览器估算值）</span>
            </a-descriptions-item>
            <a-descriptions-item label="当前推荐后端">
              {{ appStore.recommendedBackend?.toUpperCase() ?? '检测中' }}
            </a-descriptions-item>
          </a-descriptions>
        </a-card>
      </a-col>

      <a-col :xs="24" :lg="12">
        <a-card class="panel" title="偏好设置">
          <div class="setting-row">
            <span class="setting-label">主题</span>
            <a-radio-group :model-value="appStore.settings.theme" type="button" size="small" @change="(value) => setTheme(value as 'dark' | 'light')">
              <a-radio value="dark">深色</a-radio>
              <a-radio value="light">浅色</a-radio>
            </a-radio-group>
          </div>
          <div class="setting-row">
            <span class="setting-label">默认推理后端</span>
            <a-select v-model="preferredBackend" size="small" style="width: 160px">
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
              style="width: 180px"
              @change="(value) => setCameraInterval(Array.isArray(value) ? value[0] : value)"
            />
            <span class="setting-value">{{ appStore.settings.cameraIntervalMs }} ms</span>
          </div>
          <div class="setting-row">
            <span class="setting-label">工具调用</span>
            <a-switch
              :model-value="appStore.settings.enableToolCalling"
              size="small"
              @change="(value) => setToolCalling(Boolean(value))"
            />
            <span class="note">仅允许白名单注册工具，执行前做参数校验</span>
          </div>
        </a-card>
      </a-col>
    </a-row>

    <a-row :gutter="[16, 16]" class="section">
      <a-col :xs="24" :lg="12">
        <a-card class="panel" title="模型缓存与存储">
          <a-descriptions :column="1" size="small">
            <a-descriptions-item label="缓存条目">{{ cacheInfo?.entryCount ?? '-' }}</a-descriptions-item>
            <a-descriptions-item label="站点占用">
              {{ cacheInfo ? formatBytes(cacheInfo.usageBytes) : '-' }} /
              {{ cacheInfo ? formatBytes(cacheInfo.quotaBytes) : '-' }}
            </a-descriptions-item>
            <a-descriptions-item label="缓存名称">
              <div class="cache-names">
                <a-tag v-for="name in cacheInfo?.cacheNames ?? []" :key="name" size="small" color="gray">
                  {{ name.slice(0, 40) }}
                </a-tag>
                <span v-if="!cacheInfo?.cacheNames.length" class="note">暂无缓存</span>
              </div>
            </a-descriptions-item>
          </a-descriptions>
          <div class="actions">
            <a-button size="small" status="warning" :loading="clearing" @click="clearModelCache">
              <template #icon><icon-delete /></template>
              清理模型缓存
            </a-button>
            <a-popconfirm content="将删除会话、知识库与日志，确认？" @ok="clearAllData">
              <a-button size="small" status="danger">清空本地业务数据</a-button>
            </a-popconfirm>
          </div>
          <div class="note">
            模型权重由浏览器 Cache Storage 管理，不在业务表中复制存储；首次下载仍需网络。
          </div>
        </a-card>
      </a-col>

      <a-col :xs="24" :lg="12">
        <a-card class="panel" title="PWA 与离线能力">
          <a-descriptions :column="1" size="small">
            <a-descriptions-item label="Service Worker">{{ swState }}</a-descriptions-item>
            <a-descriptions-item label="网络状态">
              <a-tag :color="appStore.online ? 'green' : 'red'" size="small">
                {{ appStore.online ? '在线' : '离线' }}
              </a-tag>
            </a-descriptions-item>
            <a-descriptions-item label="安装状态">{{ installState || '尚未安装' }}</a-descriptions-item>
          </a-descriptions>
          <div class="actions">
            <a-button size="small" @click="installPwa">
              <template #icon><icon-download /></template>
              安装到本地
            </a-button>
          </div>
          <div class="note">
            离线能力分阶段实现：页面静态资源缓存 → 模型缓存持久化 → 离线运行已下载模型 → 离线读取本地知识库。
            PWA 不等于所有模型都能离线使用。
          </div>
        </a-card>
      </a-col>
    </a-row>

    <a-card class="panel section" title="最近运行日志">
      <div v-if="!appStore.env" class="note">环境检测未完成</div>
      <a-descriptions v-else :column="1" size="small" bordered>
        <a-descriptions-item label="环境检测时间">
          {{ appStore.detecting ? '检测中' : '已完成' }}
        </a-descriptions-item>
        <a-descriptions-item label="User Agent">
          <span class="mono small">{{ env?.userAgent }}</span>
        </a-descriptions-item>
        <a-descriptions-item label="性能等级估算">
          {{ env?.estimatedLevel }}（估算值，不可当作真实硬件指标）
        </a-descriptions-item>
      </a-descriptions>
      <div class="note">
        最近一次环境检测结果仅保存在当前会话；推理日志保存在 IndexedDB（最多 500 条），可在 Performance 页导出。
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
