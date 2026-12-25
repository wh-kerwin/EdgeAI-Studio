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

const env = computed(() => appStore.env)
const backendLabel = computed(() => {
  if (!env.value) return '检测中'
  if (env.value.webgpu) return 'WebGPU'
  if (env.value.wasm) return 'WASM'
  return '不支持'
})
const readyModels = computed(() => modelStore.records.filter((r) => r.status === 'READY').length)
const failedLogs = computed(() => performanceStore.logs.filter((log) => log.status === 'FAILED').length)

const latencyOption = computed((): EChartsOption => ({
  tooltip: { trigger: 'axis' },
  grid: { left: 40, right: 16, top: 24, bottom: 28 },
  xAxis: {
    type: 'category',
    data: [...performanceStore.logs]
      .slice(-20)
      .reverse()
      .map((log) => formatDateTime(log.createdAt).slice(11)),
  },
  yAxis: { type: 'value', name: 'ms' },
  series: [
    {
      name: '推理耗时',
      type: 'line',
      smooth: true,
      showSymbol: false,
      data: [...performanceStore.logs].slice(-20).reverse().map((log) => Math.round(log.duration)),
      areaStyle: { opacity: 0.12 },
      itemStyle: { color: '#4080ff' },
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
  <div class="dashboard-view">
    <header class="page-header">
      <div>
        <h1 class="page-title">Dashboard</h1>
        <p class="page-subtitle">运行环境、模型状态与最近推理表现</p>
      </div>
      <a-button :loading="appStore.detecting" @click="appStore.init(); loadCacheInfo()">
        <template #icon><icon-eye /></template>
        重新检测
      </a-button>
    </header>

    <a-row :gutter="[16, 16]">
      <a-col :xs="24" :sm="12" :lg="6">
        <StatCard title="推理后端" :value="backendLabel" :hint="env?.wasmSimd ? 'SIMD 可用' : '无 SIMD'" accent="blue" />
      </a-col>
      <a-col :xs="24" :sm="12" :lg="6">
        <StatCard title="已就绪模型" :value="readyModels" hint="Worker 内驻留" accent="green" />
      </a-col>
      <a-col :xs="24" :sm="12" :lg="6">
        <StatCard
          title="平均推理耗时"
          :value="performanceStore.overallStats.avgLatency ? formatMs(performanceStore.overallStats.avgLatency) : '-'"
          :hint="`共 ${performanceStore.overallStats.total} 次`"
          accent="purple"
        />
      </a-col>
      <a-col :xs="24" :sm="12" :lg="6">
        <StatCard
          title="成功率"
          :value="performanceStore.overallStats.total ? formatPercent(performanceStore.overallStats.successRate) : '-'"
          :hint="failedLogs ? `${failedLogs} 次失败` : '无失败'"
          accent="cyan"
        />
      </a-col>
    </a-row>

    <a-row :gutter="[16, 16]" class="section">
      <a-col :xs="24" :lg="10">
        <a-card title="运行环境" class="panel">
          <a-descriptions :column="1" size="small" bordered>
            <a-descriptions-item label="WebGPU">
              <a-tag :color="env?.webgpu ? 'green' : 'red'" size="small">{{ env?.webgpu ? '支持' : '不支持' }}</a-tag>
            </a-descriptions-item>
            <a-descriptions-item label="WebAssembly">{{ env?.wasm ? '支持' : '不支持' }}</a-descriptions-item>
            <a-descriptions-item label="WASM SIMD">{{ env?.wasmSimd ? '支持' : '不支持' }}</a-descriptions-item>
            <a-descriptions-item label="多线程 WASM">
              {{ env?.wasmThreads ? '可用' : '不可用（需跨源隔离）' }}
            </a-descriptions-item>
            <a-descriptions-item label="跨源隔离">{{ env?.crossOriginIsolated ? '已启用' : '未启用' }}</a-descriptions-item>
            <a-descriptions-item label="GPU 适配器信息">
              <span class="mono">{{ env?.gpuDescription ?? '未提供' }}</span>
              <div class="hint">浏览器自述信息，不等同于真实硬件指标</div>
            </a-descriptions-item>
            <a-descriptions-item label="估算内存 / 核心数">
              {{ env?.deviceMemoryGB ?? '-' }} GB / {{ env?.hardwareConcurrency ?? '-' }} 核
              <div class="hint">浏览器估算值，仅作参考</div>
            </a-descriptions-item>
          </a-descriptions>
        </a-card>
      </a-col>

      <a-col :xs="24" :lg="14">
        <a-card title="推理耗时趋势（最近 20 次）" class="panel">
          <BaseChart :option="latencyOption" height="260px" />
        </a-card>
      </a-col>
    </a-row>

    <a-row :gutter="[16, 16]" class="section">
      <a-col :xs="24" :lg="12">
        <a-card title="模型状态" class="panel">
          <div v-if="!modelStore.records.length" class="hint">模型状态尚未同步</div>
          <div v-for="record in modelStore.records" :key="record.definition.id" class="model-row">
            <div class="model-row-main">
              <span class="model-name">{{ record.definition.name }}</span>
              <StatusTag :status="record.status" />
              <a-tag v-if="record.backend" size="small" color="arcoblue">{{ record.backend.toUpperCase() }}</a-tag>
            </div>
            <div class="model-row-meta">
              <span>{{ record.definition.sizeMB }}MB</span>
              <span v-if="record.loadDurationMs">加载 {{ formatMs(record.loadDurationMs) }}</span>
              <span>推理 {{ record.inferenceCount }} 次</span>
            </div>
          </div>
        </a-card>
      </a-col>

      <a-col :xs="24" :lg="12">
        <a-card title="模型缓存" class="panel">
          <a-spin :loading="loadingCache" style="width: 100%">
            <div class="cache-summary">
              <span>缓存条目：{{ cacheInfo?.entryCount ?? 0 }}</span>
              <span>站点占用：{{ formatBytes(cacheInfo?.usageBytes ?? 0) }}</span>
              <span v-if="cacheInfo?.quotaBytes">配额：{{ formatBytes(cacheInfo.quotaBytes) }}</span>
            </div>
            <div class="cache-names">
              <a-tag v-for="name in cacheInfo?.cacheNames ?? []" :key="name" size="small" color="gray">
                {{ name }}
              </a-tag>
              <span v-if="!cacheInfo?.cacheNames.length" class="hint">暂无缓存</span>
            </div>
            <div class="hint">模型权重由 Transformers.js / WebLLM 缓存，数值为估算</div>
          </a-spin>
        </a-card>
      </a-col>
    </a-row>

    <a-card title="最近推理记录" class="panel section">
      <a-table
        :data="modelStore.history"
        :pagination="false"
        size="small"
        :columns="[
          { title: '模型', dataIndex: 'modelName' },
          { title: '任务', dataIndex: 'taskType', width: 160 },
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
              <div class="quick-title">目标检测</div>
              <div class="quick-desc">上传图片并绘制检测框</div>
            </div>
            <icon-arrow-right class="quick-arrow" />
          </div>
        </a-col>
        <a-col :xs="24" :sm="12" :lg="6">
          <div class="quick-card" @click="router.push({ name: 'chat' })">
            <icon-message class="quick-icon" />
            <div>
              <div class="quick-title">本地对话</div>
              <div class="quick-desc">WebLLM 流式输出</div>
            </div>
            <icon-arrow-right class="quick-arrow" />
          </div>
        </a-col>
        <a-col :xs="24" :sm="12" :lg="6">
          <div class="quick-card" @click="router.push({ name: 'knowledge' })">
            <icon-book class="quick-icon" />
            <div>
              <div class="quick-title">知识库问答</div>
              <div class="quick-desc">文档解析与向量检索</div>
            </div>
            <icon-arrow-right class="quick-arrow" />
          </div>
        </a-col>
        <a-col :xs="24" :sm="12" :lg="6">
          <div class="quick-card" @click="router.push({ name: 'performance' })">
            <icon-thunderbolt class="quick-icon" />
            <div>
              <div class="quick-title">性能对比</div>
              <div class="quick-desc">WebGPU vs WASM</div>
            </div>
            <icon-arrow-right class="quick-arrow" />
          </div>
        </a-col>
      </a-row>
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

.model-row {
  padding: 6px 0;
  border-bottom: 1px solid var(--color-border-1);
}

.model-row-main {
  display: flex;
  align-items: center;
  gap: 8px;
}

.model-name {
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

.cache-summary {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 8px;
  font-size: 12px;
  color: var(--color-text-2);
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
