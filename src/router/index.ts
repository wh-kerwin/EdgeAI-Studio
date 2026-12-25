import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'

const routes: RouteRecordRaw[] = [
  {
    path: '/',
    name: 'dashboard',
    component: () => import('@/views/dashboard/DashboardView.vue'),
    meta: { title: 'Dashboard' },
  },
  {
    path: '/models',
    name: 'model-hub',
    component: () => import('@/views/model-hub/ModelHubView.vue'),
    meta: { title: 'Model Hub' },
  },
  {
    path: '/vision/image-classification',
    name: 'image-classification',
    component: () => import('@/views/vision/image-classification/ImageClassificationView.vue'),
    meta: { title: '图片分类' },
  },
  {
    path: '/vision/image-detection',
    name: 'image-detection',
    component: () => import('@/views/vision/image-detection/ImageDetectionView.vue'),
    meta: { title: '目标检测' },
  },
  {
    path: '/vision/camera',
    name: 'camera-detection',
    component: () => import('@/views/vision/camera-detection/CameraDetectionView.vue'),
    meta: { title: '摄像头实时识别' },
  },
  {
    path: '/llm/chat',
    name: 'chat',
    component: () => import('@/views/llm/chat/ChatView.vue'),
    meta: { title: 'Local LLM 对话' },
  },
  {
    path: '/llm/models',
    name: 'llm-models',
    component: () => import('@/views/llm/model-settings/ModelSettingsView.vue'),
    meta: { title: 'LLM 模型管理' },
  },
  {
    path: '/knowledge',
    name: 'knowledge',
    component: () => import('@/views/knowledge/KnowledgeView.vue'),
    meta: { title: 'Knowledge Base' },
  },
  {
    path: '/performance',
    name: 'performance',
    component: () => import('@/views/performance/PerformanceView.vue'),
    meta: { title: 'Performance' },
  },
  {
    path: '/settings',
    name: 'settings',
    component: () => import('@/views/settings/SettingsView.vue'),
    meta: { title: 'Settings' },
  },
]

export const router = createRouter({
  history: createWebHistory(),
  routes,
})

router.afterEach((to) => {
  const title = (to.meta.title as string) ?? 'EdgeAI Studio'
  document.title = `${title} · EdgeAI Studio`
})
