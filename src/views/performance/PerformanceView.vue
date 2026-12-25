<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import type { EChartsOption } from 'echarts'
import { Message } from '@arco-design/web-vue'
import { IconExport, IconDelete, IconSelectAll } from '@arco-design/web-vue/es/icon'
import { usePerformanceStore } from '@/stores/performance'
import { useModelStore } from '@/stores/model'
import type { BackendType, InferenceLog, InferenceTaskType } from '@/types/inference'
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

const visionModels = computed(() => modelStore.definitions.filter((m) => m.category === 'vision'))

const latencyOption = computed((): EChartsOption => {
  const logs = filteredLogs.value.slice(0, 40).reverse()
  return {
    backgroundColor: 'transparent',
    grid: { left: 44, right: 16, top: 24, bottom: 28 },
    tooltip: { trigger: 'axis' },
    xAxis: {
      type: 'category',
      data: logs.map((log) => formatDateTime(log.createdAt).slice(11)),
      axisLabel: { color: '#86909c', fontSize: 9 },
      axisLine: { lineStyle: { color: '#3a4454' } },
    },
    yAxis: {
      type: 'value',
      name: 'ms',
      nameTextStyle: { color: '#86909c' },
      axisLabel: { color: '#86909c' },
      splitLine: { lineStyle: { color: 'rgba(128,128,128,0.12)' } },
    },
    series: [
      {
        name: '耗时',
        type: 'line',
        smooth: true,
        showSymbol: false,
        data: logs.map((log) => Math.round(log.duration)),
        lineStyle: { color: '#4080ff', width: 2 },
        areaStyle: { color: 'rgba(64,128,255,0.10)' },
      },
    ],
  }
})

const backendOption = computed((): EChartsOption => {
  const groups: Array<{ label: string; data: number[] }> = [
    { label: '平均耗时', data: [performanceStore.webgpuStats.avgLatency, performanceStore.wasmStats.avgLatency] },
    { label: 'P95', data: [performanceStore.webgpuStats.p95Latency, performanceStore.wasmStats.p95Latency] },
  ]
  return {
    backgroundColor: 'transparent',
    grid: { left: 44, right: 16, top: 32, bottom: 24 },
    tooltip: { trigger: 'axis' },
    legend: { textStyle: { color: '#86909c' }, top: 0 },
    xAxis: {
      type: 'category',
      data: ['WebGPU', 'WASM'],
      axisLabel: { color: '#86909c' },
      axisLine: { lineStyle: { color: '#3a4454' } },
    },
    yAxis: {
      type: 'value',
      name: 'ms',
      nameTextStyle: { color: '#86909c' },
      axisLabel: { color: '#86909c' },
      splitLine: { lineStyle: { color: 'rgba(128,128,128,0.12)' } },
    },
    series: groups.map((group, index) => ({
      name: group.label,
      type: 'bar',
      barWidth: 18,
      data: group.data,
      itemStyle: { color: index === 0 ? '#4080ff' : '#0fc6c2', borderRadius: [3, 3, 0, 0] },
    })),
  }
})

function taskLabel(taskType: InferenceTaskType): string {
  const labels: Record<InferenceTaskType, string> = {
    'image-classification': '图片分类',
    'object-detection': '目标检测',
    'text-embedding': '文本向量化',
    chat: 'LLM 生成',
    'rag-answer': 'RAG 问答',
    benchmark: '后端对比',
  }
  return labels[taskType] ?? taskType
}

async function clearLogs() {
  await performanceStore.clear()
  Message.success('已清空推理日志')
}

async function exportReport() {
  await performanceStore.exportReport()
}

let selectedFile: File | null = null

async function runBenchmark() {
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

function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  selectedFile = input.files?.[0] ?? null
  input.value = ''
}

function rowOf(record: unknown): InferenceLog {
  return record as InferenceLog
}

onMounted(async () => {
  await performanceStore.init()
})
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
        <StatCard title="成功率" :value="formatPercent(performanceStore.overallStats.successRate)" accent="green" />
      </a-col>
      <a-col :xs="24" :sm="12" :lg="6">
        <StatCard title="平均耗时" :value="formatMs(performanceStore.overallStats.avgLatency)" accent="purple" />
      </a-col>
      <a-col :xs="24" :sm="12" :lg="6">
        <StatCard title="P95 耗时" :value="formatMs(performanceStore.overallStats.p95Latency)" accent="orange" />
      </a-col>
    </a-row>

    <a-row :gutter="[16, 16]" class="section">
      <a-col :xs="24" :lg="12">
        <a-card class="panel" title="推理耗时趋势">
          <div class="filter">
            <a-radio-group v-model="backendFilter" type="button" size="small">
              <a-radio value="all">全部</a-radio>
              <a-radio value="webgpu">WebGPU</a-radio>
              <a-radio value="wasm">WASM</a-radio>
            </a-radio-group>
          </div>
          <BaseChart v-if="filteredLogs.length" :option="latencyOption" height="280px" />
          <a-empty v-else description="暂无推理记录" />
        </a-card>
      </a-col>

      <a-col :xs="24" :lg="12">
        <a-card class="panel" title="后端性能对比（WebGPU vs WASM）">
          <BaseChart v-if="performanceStore.webgpuStats.total || performanceStore.wasmStats.total" :option="backendOption" height="280px" />
          <a-empty v-else description="分别在两种后端运行同一模型后显示对比" />
          <div class="note">
            对比必须使用同一模型与同一输入，并在相同测试条件下采集；不同设备之间结果不可直接比较。
          </div>
        </a-card>
      </a-col>
    </a-row>

    <a-card class="panel section" title="后端对比测试">
      <div class="benchmark">
        <a-select v-model="benchmarkModelId" size="small" style="width: 200px">
          <a-option v-for="model in visionModels" :key="model.id" :value="model.id">{{ model.name }}</a-option>
        </a-select>
        <input ref="fileInput" type="file" accept="image/*" hidden @change="onFileChange" />
        <a-button size="small" @click="fileInput?.click()">
          <template #icon><icon-select-all /></template>
          选择测试图片
        </a-button>
        <span class="samples">样本数</span>
        <a-input-number v-model="samples" :min="1" :max="10" size="small" style="width: 90px" />
        <a-button type="primary" size="small" :loading="runningBenchmark" @click="runBenchmark">
          开始对比
        </a-button>
      </div>

      <div v-if="modelStore.benchmarkResult.length" class="benchmark-result">
        <div v-for="point in modelStore.benchmarkResult" :key="point.backend" class="point">
          <span class="point-backend">{{ point.backend.toUpperCase() }}</span>
          <span class="point-value">平均 {{ formatMs(point.avgDuration) }}</span>
          <span class="point-range">
            最小 {{ formatMs(point.min) }} / 最大 {{ formatMs(point.max) }}
          </span>
          <span class="point-samples">{{ point.samples }} 次</span>
        </div>
      </div>
    </a-card>

    <a-card class="panel section" title="推理记录（最近 100 条）">
      <a-table
        :data="performanceStore.logs"
        :pagination="{ pageSize: 10, size: 'small' }"
        size="small"
        row-key="id"
        :columns="[
          { title: '时间', slotName: 'time' },
          { title: '模型', dataIndex: 'modelId' },
          { title: '任务', slotName: 'task' },
          { title: '后端', dataIndex: 'backend', width: 90 },
          { title: '耗时', slotName: 'duration' },
          { title: '状态', dataIndex: 'status', width: 90 },
        ]"
      >
        <template #time="{ record }">
          {{ formatDateTime(rowOf(record).createdAt) }}
        </template>
        <template #task="{ record }">
          {{ taskLabel(rowOf(record).taskType) }}
        </template>
        <template #duration="{ record }">
          {{ formatMs(rowOf(record).duration) }}
        </template>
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
