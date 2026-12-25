<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import type { EChartsOption } from 'echarts'
import { Message } from '@arco-design/web-vue'
import { IconExport, IconDelete, IconSelectAll } from '@arco-design/web-vue/es/icon'
import { usePerformanceStore } from '@/stores/performance'
import { useModelStore } from '@/stores/model'
import type { BackendType, InferenceTaskType } from '@/types/inference'
import { compressImageBlob } from '@/utils/image'
import { formatDateTime, formatMs, formatPercent } from '@/utils/format'
import BaseChart from '@/components/charts/BaseChart.vue'
import StatCard from '@/components/common/StatCard.vue'

const performanceStore = usePerformanceStore()
const modelStore = useModelStore()

const backendFilter = ref<BackendType | 'all'>('all')
const fileInput = ref<HTMLInputElement | null>(null)
const benchmarkModelId = ref('vit-base-patch16-224')
const samples = ref(3)
const runningBenchmark = ref(false)

const filteredLogs = computed(() =>
  backendFilter.value === 'all'
    ? performanceStore.logs
    : performanceStore.logs.filter((log) => log.backend === backendFilter.value),
)

const latencyOption = computed((): EChartsOption => ({
  tooltip: { trigger: 'axis' },
  grid: { left: 40, right: 16, top: 24, bottom: 28 },
  xAxis: {
    type: 'category',
    data: [...performanceStore.logs].slice(-30).reverse().map((log) => formatDateTime(log.createdAt).slice(11)),
  },
  yAxis: { type: 'value', name: 'ms' },
  series: [
    {
      name: '耗时',
      type: 'line',
      smooth: true,
      showSymbol: false,
      data: [...performanceStore.logs].slice(-30).reverse().map((log) => Math.round(log.duration)),
      itemStyle: { color: '#4080ff' },
      areaStyle: { opacity: 0.1 },
    },
  ],
}))

const backendOption = computed((): EChartsOption => ({
  tooltip: { trigger: 'axis' },
  grid: { left: 40, right: 16, top: 24, bottom: 28 },
  xAxis: { type: 'category', data: ['WebGPU', 'WASM'] },
  yAxis: { type: 'value', name: 'ms' },
  series: [
    {
      name: '平均耗时',
      type: 'bar',
      barWidth: 36,
      data: [performanceStore.webgpuStats.avgLatency, performanceStore.wasmStats.avgLatency],
      itemStyle: { color: '#4080ff' },
    },
  ],
}))

onMounted(async () => {
  await performanceStore.init()
  await modelStore.refreshStatus()
})

async function clearLogs(): Promise<void> {
  await performanceStore.clear()
  Message.success('已清空推理日志')
}

async function exportReport(): Promise<void> {
  await performanceStore.exportReport()
}

let selectedFile: File | null = null

async function runBenchmark(): Promise<void> {
  if (!selectedFile) {
    Message.warning('请先选择测试图片')
    return
  }
  runningBenchmark.value = true
  try {
    const blob = await compressImageBlob(selectedFile)
    await modelStore.runBenchmark(benchmarkModelId.value, blob, samples.value)
    Message.success('对比测试完成')
  } catch (error) {
    Message.error(error instanceof Error ? error.message : '测试失败')
  } finally {
    runningBenchmark.value = false
  }
}

function onFileChange(event: Event): void {
  const input = event.target as HTMLInputElement
  selectedFile = input.files?.[0] ?? null
  if (selectedFile) Message.info(`已选择 ${selectedFile.name}`)
  input.value = ''
}
</script>

<template>
  <div class="performance-view">
    <header class="page-header">
      <div>
        <h1 class="page-title">Performance</h1>
        <p class="page-subtitle">推理耗时、成功率与不同后端性能对比（同一模型、同一输入）</p>
      </div>
      <div class="header-actions">
        <a-button size="small" @click="exportReport">
          <template #icon><icon-export /></template>
          导出报告
        </a-button>
        <a-button size="small" status="danger" @click="clearLogs">
          <template #icon><icon-delete /></template>
          清空日志
        </a-button>
      </div>
    </header>

    <a-row :gutter="[16, 16]">
      <a-col :xs="24" :sm="12" :lg="6">
        <StatCard title="累计推理" :value="performanceStore.overallStats.total" accent="blue" />
      </a-col>
      <a-col :xs="24" :sm="12" :lg="6">
        <StatCard
          title="平均耗时"
          :value="performanceStore.overallStats.avgLatency ? formatMs(performanceStore.overallStats.avgLatency) : '-'"
          accent="purple"
        />
      </a-col>
      <a-col :xs="24" :sm="12" :lg="6">
        <StatCard
          title="P95 耗时"
          :value="performanceStore.overallStats.p95Latency ? formatMs(performanceStore.overallStats.p95Latency) : '-'"
          accent="orange"
        />
      </a-col>
      <a-col :xs="24" :sm="12" :lg="6">
        <StatCard
          title="成功率"
          :value="performanceStore.overallStats.total ? formatPercent(performanceStore.overallStats.successRate) : '-'"
          accent="cyan"
        />
      </a-col>
    </a-row>

    <a-row :gutter="[16, 16]" class="section">
      <a-col :xs="24" :lg="14">
        <a-card title="推理耗时趋势（最近 30 次）" class="panel">
          <BaseChart :option="latencyOption" height="280px" />
        </a-card>
      </a-col>
      <a-col :xs="24" :lg="10">
        <a-card title="后端平均耗时对比" class="panel">
          <BaseChart :option="backendOption" height="280px" />
          <div class="note">
            仅统计已有日志中的成功推理；样本数不同时结果可能偏差。建议使用下方对比测试获取同条件数据。
          </div>
        </a-card>
      </a-col>
    </a-row>

    <a-card title="后端对比测试" class="panel section">
      <div class="benchmark">
        <a-select v-model="benchmarkModelId" size="small" :style="{ width: '220px' }">
          <a-option
            v-for="model in modelStore.definitions.filter((m) => m.category === 'vision')"
            :key="model.id"
            :value="model.id"
          >
            {{ model.name }}
          </a-option>
        </a-select>
        <span class="samples">样本数</span>
        <a-input-number v-model="samples" :min="1" :max="20" size="small" />
        <input ref="fileInput" type="file" accept="image/*" hidden @change="onFileChange" />
        <a-button size="small" @click="fileInput?.click()">
          <template #icon><icon-select-all /></template>
          选择测试图片
        </a-button>
        <a-button type="primary" size="small" :loading="runningBenchmark" @click="runBenchmark">
          开始对比
        </a-button>
      </div>

      <div v-if="modelStore.benchmarkResult.length" class="benchmark-result">
        <div v-for="point in modelStore.benchmarkResult" :key="point.backend" class="point">
          <span class="point-backend">{{ point.backend.toUpperCase() }}</span>
          <span class="point-value">平均 {{ formatMs(point.avgDuration) }}</span>
          <span class="point-range">{{ formatMs(point.min) }} ~ {{ formatMs(point.max) }}</span>
          <span class="point-samples">samples={{ point.samples }}</span>
        </div>
      </div>
      <div class="note">
        对比测试会依次以 WebGPU、WASM 加载同一模型并对同一图片推理；切换后端时先卸载模型，耗时包含初始化差异。
      </div>
    </a-card>

    <a-card class="panel section">
      <template #title>
        <div class="table-header">
          <span>推理日志</span>
          <a-radio-group v-model="backendFilter" size="small" type="button" class="filter">
            <a-radio value="all">全部</a-radio>
            <a-radio value="webgpu">WebGPU</a-radio>
            <a-radio value="wasm">WASM</a-radio>
          </a-radio-group>
        </div>
      </template>

      <a-table :data="filteredLogs" :pagination="{ pageSize: 10 }" size="small" row-key="id">
        <a-table-column title="模型" data-index="modelId" :width="200" />
        <a-table-column title="任务" data-index="taskType" :width="140" />
        <a-table-column title="后端" data-index="backend" :width="100" />
        <a-table-column title="耗时" :width="100">
          <template #cell="{ record }">
            {{ formatMs((record as { duration: number }).duration) }}
          </template>
        </a-table-column>
        <a-table-column title="状态" data-index="status" :width="100" />
        <a-table-column title="时间" :width="170">
          <template #cell="{ record }">
            {{ formatDateTime((record as { createdAt: number }).createdAt) }}
          </template>
        </a-table-column>
      </a-table>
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

.header-actions {
  display: flex;
  gap: 8px;
}

.section {
  margin-top: 16px;
}

.panel {
  border-radius: 8px;
}

.filter {
  margin-bottom: 4px;
}

.note {
  font-size: 11px;
  color: var(--color-text-4);
  line-height: 1.7;
  margin-top: 8px;
}

.benchmark {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}

.samples {
  font-size: 11px;
  color: var(--color-text-3);
}

.benchmark-result {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.point {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-radius: 6px;
  background: var(--color-fill-1);
  font-size: 11px;
}

.point-backend {
  font-weight: 600;
  color: rgb(var(--primary-6));
}

.point-value {
  color: var(--color-text-1);
  font-variant-numeric: tabular-nums;
}

.point-range {
  color: var(--color-text-3);
}

.point-samples {
  color: var(--color-text-4);
}
</style>
