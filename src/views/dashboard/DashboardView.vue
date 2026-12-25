<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import type { EChartsOption } from 'echarts'
import { useRouter } from 'vue-router'
import {
  IconEye,
  IconMessage,
  IconBook,
  IconSettings,
  IconThunderbolt,
  IconArrowRight,
} from '@arco-design/web-vue/es/icon'
import { useAppStore } from '@/stores/app'
import { useModelStore } from '@/stores/model'
import { usePerformanceStore } from '@/stores/performance'
import type { VisionHistoryItem } from '@/stores/model'
import { modelService } from '@/services/model.service'
import type { ModelCacheInfo } from '@/services/model.service'
import StatCard from '@/components/common/StatCard.vue'
import StatusTag from '@/components/common/StatusTag.vue'
import BaseChart from '@/components/charts/BaseChart.vue'
import { formatBytes, formatDateTime, formatMs, formatPercent } from '@/utils/format'

const router = useRouter()
const appStore = useAppStore()
const modelStore = useModelStore()
const performanceStore = usePerformanceStore()

const cacheInfo = ref<ModelCacheInfo | null>(null)
const loadingCache = ref(false)

const readyModels = computed(() => modelStore.records.filter((record) => record.status === 'READY'))
const lastInference = computed(() => performanceStore.logs.find((log) => log.status === 'SUCCESS'))
const stats = computed(() => performanceStore.overallStats)
const backendLabel = computed(() => {
  const env = appStore.env
  if (!env) return '检测中'
  if (env.webgpu) return 'WebGPU'
  return env.wasm ? 'WASM' : '不可用'
})

const latencyOption = computed((): EChartsOption => ({
  backgroundColor: 'transparent',
  grid: { left: 40, right: 12, top: 24, bottom: 24 },
  tooltip: { trigger: 'axis' },
  xAxis: {
    type: 'category',
    data: performanceStore.logs
      .slice(0, 20)
      .reverse()
      .map((log) => new Date(log.createdAt).toLocaleTimeString().slice(3)),
    axisLabel: { color: '#86909c', fontSize: 10 },
    axisLine: { lineStyle: { color: '#3a4454' } },
  },
  yAxis: {
    type: 'value',
    name: 'ms',
    nameTextStyle: { color: '#86909c' },
    axisLabel: { color: '#86909c' },
    splitLine: { lineStyle: { color: 'rgba(128,128,128,0.15)' } },
  },
  series: [
    {
      name: '推理耗时',
      type: 'line',
      smooth: true,
      showSymbol: false,
      data: performanceStore.logs.slice(0, 20).reverse().map((log) => Math.round(log.duration)),
      lineStyle: { color: '#4080ff', width: 2 },
      areaStyle: { color: 'rgba(64,128,255,0.12)' },
    },
  ],
}))

async function loadCacheInfo() {
  loadingCache.value = true
  try {
    cacheInfo.value = await modelService.getModelCacheInfo()
  } finally {
    loadingCache.value = false
  }
}

function historyRow(record: unknown): VisionHistoryItem {
  return record as VisionHistoryItem
}

onMounted(async () => {
  await Promise.all([performanceStore.init(), modelStore.refreshStatus(), loadCacheInfo()])
})
</script>

<template>
  <div class="dashboard">
    <header class="page-header">
      <div>
        <h1 class="page-title">Dashboard</h1>
        <p class="page-subtitle">浏览器端 AI 运行环境、模型与推理概况</p>
      </div>
      <a-button type="outline" size="small" :loading="loadingCache" @click="loadCacheInfo">
        刷新缓存信息
      </a-button>
    </header>

    <a-spin :loading="appStore.detecting" style="width: 100%">
      <a-row :gutter="[16, 16]">
        <a-col :xs="24" :sm="12" :lg="6">
          <StatCard title="当前推理后端" :value="backendLabel" hint="优先 WebGPU，自动降级 WASM" accent="blue" />
        </a-col>
        <a-col :xs="24" :sm="12" :lg="6">
          <StatCard
            title="已就绪模型"
            :value="readyModels.length"
            :hint="`目录共 ${modelStore.definitions.length} 个可用模型`"
            accent="green"
          />
        </a-col>
        <a-col :xs="24" :sm="12" :lg="6">
          <StatCard
            title="累计推理任务"
            :value="stats.total"
            :hint="`成功率 ${formatPercent(stats.successRate)}`"
            accent="purple"
          />
        </a-col>
        <a-col :xs="24" :sm="12" :lg="6">
          <StatCard
            title="最近一次推理"
            :value="lastInference ? formatMs(lastInference.duration) : '暂无'"
            :hint="lastInference ? `${lastInference.taskType} · ${lastInference.backend.toUpperCase()}` : '等待首次推理'"
            accent="orange"
          />
        </a-col>
      </a-row>
    </a-spin>

    <a-row :gutter="[16, 16]" class="section">
      <a-col :xs="24" :lg="10">
        <a-card title="运行环境检测" class="panel">
          <a-descriptions :column="1" bordered size="small">
            <a-descriptions-item label="WebGPU">
              <a-tag :color="appStore.env?.webgpu ? 'green' : 'red'" size="small">
                {{ appStore.env?.webgpu ? '支持' : '不支持' }}
              </a-tag>
            </a-descriptions-item>
            <a-descriptions-item label="WASM">
              <a-tag :color="appStore.env?.wasm ? 'green' : 'red'" size="small">
                {{ appStore.env?.wasm ? `支持（SIMD ${appStore.env?.wasmSimd ? '是' : '否'}）` : '不支持' }}
              </a-tag>
            </a-descriptions-item>
            <a-descriptions-item label="WASM 多线程">
              <a-tag :color="appStore.env?.wasmThreads ? 'green' : 'orange'" size="small">
                {{ appStore.env?.wasmThreads ? '可用' : '不可用（需跨源隔离）' }}
              </a-tag>
            </a-descriptions-item>
            <a-descriptions-item label="GPU 适配器">
              <span class="mono">
                {{ appStore.env?.gpuDescription || appStore.env?.adapterInfo?.vendor || '无法读取（浏览器限制）' }}
              </span>
            </a-descriptions-item>
            <a-descriptions-item label="设备内存">
              {{ appStore.env?.deviceMemoryGB ? `${appStore.env.deviceMemoryGB} GB（浏览器估算值）` : '未暴露' }}
            </a-descriptions-item>
            <a-descriptions-item label="逻辑核心">
              {{ appStore.env?.hardwareConcurrency ?? '未暴露' }}（浏览器估算值）
            </a-descriptions-item>
            <a-descriptions-item label="安全上下文">
              {{ appStore.env?.secureContext ? '是' : '否' }}
            </a-descriptions-item>
            <a-descriptions-item label="估算性能等级">
              <a-tag size="small" color="arcoblue">{{ appStore.env?.estimatedLevel ?? '-' }}</a-tag>
              <span class="hint">（估算值，不代表真实硬件指标）</span>
            </a-descriptions-item>
          </a-descriptions>
        </a-card>
      </a-col>

      <a-col :xs="24" :lg="14">
        <a-card title="推理耗时趋势（最近 20 次）" class="panel">
          <BaseChart v-if="performanceStore.logs.length" :option="latencyOption" height="260px" />
          <a-empty v-else description="暂无推理记录，先去 Vision AI 跑一次识别吧" />
        </a-card>
      </a-col>
    </a-row>

    <a-row :gutter="[16, 16]" class="section">
      <a-col :xs="24" :lg="14">
        <a-card title="模型状态" class="panel">
          <div class="model-list">
            <div v-for="record in modelStore.records" :key="record.definition.id" class="model-row">
              <div class="model-row-main">
                <span class="model-row-name">{{ record.definition.name }}</span>
                <StatusTag :status="record.status" />
              </div>
              <div class="model-row-meta">
                <span>{{ record.definition.category }}</span>
                <span v-if="record.backend">后端 {{ record.backend.toUpperCase() }}</span>
                <span v-if="record.inferenceCount">推理 {{ record.inferenceCount }} 次</span>
              </div>
            </div>
          </div>
        </a-card>
      </a-col>

      <a-col :xs="24" :lg="10">
        <a-card title="缓存与存储" class="panel">
          <a-descriptions :column="1" size="small">
            <a-descriptions-item label="缓存条目">
              {{ cacheInfo?.entryCount ?? '-' }}
            </a-descriptions-item>
            <a-descriptions-item label="站点存储占用">
              {{ cacheInfo ? formatBytes(cacheInfo.usageBytes) : '-' }}
            </a-descriptions-item>
            <a-descriptions-item label="存储配额">
              {{ cacheInfo ? formatBytes(cacheInfo.quotaBytes) : '-' }}
            </a-descriptions-item>
            <a-descriptions-item label="缓存名称">
              <div class="cache-names">
                <a-tag v-for="name in cacheInfo?.cacheNames ?? []" :key="name" size="small" color="gray">
                  {{ name.slice(0, 32) }}
                </a-tag>
                <span v-if="!cacheInfo?.cacheNames.length" class="hint">暂无模型缓存</span>
              </div>
            </a-descriptions-item>
          </a-descriptions>
        </a-card>
      </a-col>
    </a-row>

    <a-card title="最近运行任务" class="panel section">
      <a-table
        :data="modelStore.history.slice(0, 8)"
        :pagination="false"
        size="small"
        :columns="[
          { title: '模型', dataIndex: 'modelName' },
          { title: '任务', dataIndex: 'taskType' },
          { title: '后端', dataIndex: 'backend', width: 100 },
          { title: '耗时', dataIndex: 'duration', width: 120 },
          { title: 'Top 结果', dataIndex: 'topLabel' },
          { title: '时间', dataIndex: 'timestamp', width: 170 },
        ]"
        row-key="id"
      >
        <template #backend="{ record }">
          {{ historyRow(record).backend?.toUpperCase() ?? '-' }}
        </template>
        <template #duration="{ record }">
          {{ formatMs(historyRow(record).duration) }}
        </template>
        <template #timestamp="{ record }">
          {{ formatDateTime(historyRow(record).timestamp) }}
        </template>
      </a-table>
      <a-empty v-if="!modelStore.history.length" description="还没有运行记录" />
    </a-card>

    <a-card title="快捷入口" class="panel section">
      <a-row :gutter="[12, 12]">
        <a-col :xs="24" :sm="12" :lg="6">
          <div class="quick-card" @click="router.push({ name: 'image-detection' })">
            <icon-eye class="quick-icon" />
            <div>
              <div class="quick-title">图片识别</div>
              <div class="quick-desc">本地分类与目标检测</div>
            </div>
            <icon-arrow-right class="quick-arrow" />
          </div>
        </a-col>
        <a-col :xs="24" :sm="12" :lg="6">
          <div class="quick-card" @click="router.push({ name: 'camera-detection' })">
            <icon-thunderbolt class="quick-icon" />
            <div>
              <div class="quick-title">摄像头识别</div>
              <div class="quick-desc">实时推理与 FPS 统计</div>
            </div>
            <icon-arrow-right class="quick-arrow" />
          </div>
        </a-col>
        <a-col :xs="24" :sm="12" :lg="6">
          <div class="quick-card" @click="router.push({ name: 'chat' })">
            <icon-message class="quick-icon" />
            <div>
              <div class="quick-title">本地大模型</div>
              <div class="quick-desc">流式对话与工具调用</div>
            </div>
            <icon-arrow-right class="quick-arrow" />
          </div>
        </a-col>
        <a-col :xs="24" :sm="12" :lg="6">
          <div class="quick-card" @click="router.push({ name: 'knowledge' })">
            <icon-book class="quick-icon" />
            <div>
              <div class="quick-title">知识库</div>
              <div class="quick-desc">文档解析与 RAG 问答</div>
            </div>
            <icon-arrow-right class="quick-arrow" />
          </div>
        </a-col>
        <a-col :xs="24" :sm="12" :lg="6">
          <div class="quick-card" @click="router.push({ name: 'performance' })">
            <icon-thunderbolt class="quick-icon" />
            <div>
              <div class="quick-title">性能监控</div>
              <div class="quick-desc">后端对比与报告导出</div>
            </div>
            <icon-arrow-right class="quick-arrow" />
          </div>
        </a-col>
        <a-col :xs="24" :sm="12" :lg="6">
          <div class="quick-card" @click="router.push({ name: 'settings' })">
            <icon-settings class="quick-icon" />
            <div>
              <div class="quick-title">系统设置</div>
              <div class="quick-desc">后端、缓存与离线能力</div>
            </div>
            <icon-arrow-right class="quick-arrow" />
          </div>
        </a-col>
      </a-row>
    </a-card>
  </div>
</template>

<style scoped>
.dashboard {
  display: flex;
  flex-direction: column;
  gap: 0;
}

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
  color: var(--color-text-1);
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

.model-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-height: 320px;
  overflow: auto;
}

.model-row {
  padding: 8px 10px;
  border-radius: 6px;
  background: var(--color-fill-1);
}

.model-row-main {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.model-row-name {
  font-size: 13px;
  color: var(--color-text-1);
}

.model-row-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 4px;
  font-size: 11px;
  color: var(--color-text-3);
}

.cache-names {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.hint {
  font-size: 11px;
  color: var(--color-text-4);
}

.mono {
  font-family: 'SFMono-Regular', Consolas, monospace;
  font-size: 12px;
}

.quick-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px;
  border-radius: 8px;
  border: 1px solid var(--color-border-2);
  cursor: pointer;
  transition: border-color 0.2s, transform 0.2s;
}

.quick-card:hover {
  border-color: rgb(var(--primary-6));
  transform: translateY(-2px);
}

.quick-icon {
  font-size: 22px;
  color: rgb(var(--primary-6));
}

.quick-title {
  font-size: 13px;
  font-weight: 500;
  color: var(--color-text-1);
}

.quick-desc {
  margin-top: 2px;
  font-size: 11px;
  color: var(--color-text-3);
}

.quick-arrow {
  margin-left: auto;
  color: var(--color-text-4);
}
</style>
