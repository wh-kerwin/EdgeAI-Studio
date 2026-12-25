<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  IconDashboard,
  IconApps,
  IconEye,
  IconMessage,
  IconBook,
  IconBarChart,
  IconSettings,
  IconSun,
  IconMoon,
  IconStorage,
  IconRobot,
  IconCamera,
  IconImage,
  IconSelectAll,
} from '@arco-design/web-vue/es/icon'
import { useAppStore } from '@/stores/app'
import { useModelStore } from '@/stores/model'
import { usePerformanceStore } from '@/stores/performance'

const route = useRoute()
const router = useRouter()
const appStore = useAppStore()
const modelStore = useModelStore()
const performanceStore = usePerformanceStore()

const selectedKeys = computed(() => [String(route.name ?? 'dashboard')])

const loadedModelCount = computed(
  () => modelStore.records.filter((record) => record.status === 'READY').length,
)

const backendLabel = computed(() => {
  if (!appStore.env) return '检测中'
  if (appStore.env.webgpu) return 'WebGPU'
  if (appStore.env.wasm) return 'WASM'
  return '不支持'
})

const runningTasks = computed(() => performanceStore.logs.filter((log) => log.status === 'RUNNING').length)

function go(key: string) {
  router.push({ name: key })
}

function toggleTheme() {
  appStore.updateSettings({ theme: appStore.isDark ? 'light' : 'dark' })
}

onMounted(async () => {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    appStore.setPwaPrompt(event)
  })
  await modelStore.refreshStatus()
  void performanceStore.init()
})
</script>

<template>
  <a-layout class="app-shell">
    <a-layout-sider :width="232" :collapsed-width="56" collapsible :default-collapsed="false" class="sider">
      <div class="brand">
        <div class="brand-logo">
          <icon-robot />
        </div>
        <div class="brand-text">
          <div class="brand-name">EdgeAI Studio</div>
          <div class="brand-sub">浏览器端 AI 平台</div>
        </div>
      </div>

      <a-menu theme="dark" :selected-keys="selectedKeys" :default-open-keys="['vision', 'llm']" @menu-item-click="go">
        <a-menu-item key="dashboard">
          <template #icon><icon-dashboard /></template>
          Dashboard
        </a-menu-item>
        <a-menu-item key="model-hub">
          <template #icon><icon-apps /></template>
          Model Hub
        </a-menu-item>

        <a-sub-menu key="vision">
          <template #icon><icon-eye /></template>
          <template #title>Vision AI</template>
          <a-menu-item key="image-classification">
            <template #icon><icon-image /></template>
            图片分类
          </a-menu-item>
          <a-menu-item key="image-detection">
            <template #icon><icon-select-all /></template>
            目标检测
          </a-menu-item>
          <a-menu-item key="camera-detection">
            <template #icon><icon-camera /></template>
            摄像头识别
          </a-menu-item>
        </a-sub-menu>

        <a-sub-menu key="llm">
          <template #icon><icon-message /></template>
          <template #title>Local LLM</template>
          <a-menu-item key="chat">本地对话</a-menu-item>
          <a-menu-item key="llm-models">模型管理</a-menu-item>
        </a-sub-menu>

        <a-menu-item key="knowledge">
          <template #icon><icon-book /></template>
          Knowledge Base
        </a-menu-item>
        <a-menu-item key="performance">
          <template #icon><icon-bar-chart /></template>
          Performance
        </a-menu-item>
        <a-menu-item key="settings">
          <template #icon><icon-settings /></template>
          Settings
        </a-menu-item>
      </a-menu>
    </a-layout-sider>

    <a-layout>
      <a-layout-header class="header">
        <div class="header-left">
          <a-tag :color="appStore.env?.webgpu ? 'green' : 'orange'" size="small" class="backend-tag">
            后端：{{ backendLabel }}
          </a-tag>
          <a-tag size="small" color="gray" class="env-tag">
            <template #icon><icon-storage /></template>
            {{ appStore.env?.wasm ? 'WASM' : '无 WASM' }}
          </a-tag>
          <a-tag :color="appStore.online ? 'green' : 'red'" size="small">
            {{ appStore.online ? '在线' : '离线' }}
          </a-tag>
        </div>

        <div class="header-right">
          <a-tag size="small" color="gray">已加载模型 {{ loadedModelCount }}</a-tag>
          <a-tag size="small" color="gray">运行中 {{ runningTasks }}</a-tag>
          <a-tooltip :content="appStore.isDark ? '切换到浅色主题' : '切换到深色主题'">
            <a-button type="text" size="small" @click="toggleTheme">
              <template #icon>
                <icon-sun v-if="appStore.isDark" />
                <icon-moon v-else />
              </template>
            </a-button>
          </a-tooltip>
          <a-badge :count="0" :dot="false">
            <a-avatar :size="28" style="background-color: #4080ff">E</a-avatar>
          </a-badge>
        </div>
      </a-layout-header>

      <a-layout-content class="content">
        <router-view v-slot="{ Component }">
          <keep-alive :include="['DashboardView', 'ModelHubView', 'ChatView', 'KnowledgeView', 'PerformanceView']">
            <component :is="Component" />
          </keep-alive>
        </router-view>
      </a-layout-content>
    </a-layout>
  </a-layout>
</template>

<style scoped>
.app-shell {
  height: 100%;
}

.sider {
  border-right: 1px solid var(--color-border-2);
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 16px;
  border-bottom: 1px solid rgb(255 255 255 / 6%);
}

.brand-logo {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 8px;
  background: linear-gradient(135deg, #4080ff, #7c3aed);
  color: #fff;
  font-size: 18px;
  flex-shrink: 0;
}

.brand-text {
  min-width: 0;
}

.brand-name {
  font-size: 14px;
  font-weight: 600;
  color: #fff;
  white-space: nowrap;
}

.brand-sub {
  font-size: 10px;
  color: rgb(255 255 255 / 55%);
  white-space: nowrap;
}

.header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  height: 56px;
  padding: 0 16px;
  border-bottom: 1px solid var(--color-border-2);
  background: var(--color-bg-2);
}

.header-left,
.header-right {
  display: flex;
  align-items: center;
  gap: 8px;
}

.content {
  padding: 16px;
  overflow: auto;
}
</style>
