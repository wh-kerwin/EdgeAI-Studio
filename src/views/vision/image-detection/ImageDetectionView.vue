<script setup lang="ts">
import { computed, ref } from 'vue'
import { Message } from '@arco-design/web-vue'
import type { DetectionItem } from '@/types/inference'
import type { BackendType } from '@/types/model'
import type { DetectionOutput } from '@/core/runtime/RuntimeAdapter'
import { useModelStore } from '@/stores/model'
import { compressImageBlob } from '@/utils/image'
import { formatMs, formatScore } from '@/utils/format'
import DetectionCanvas from '@/components/inference/DetectionCanvas.vue'
import StatCard from '@/components/common/StatCard.vue'

const modelStore = useModelStore()

const imageBlob = ref<Blob | null>(null)
const running = ref(false)
const items = ref<DetectionItem[]>([])
const duration = ref(0)
const usedBackend = ref<BackendType | null>(null)
const selectedModelId = ref('detr-resnet-50')
const selectedBackend = ref<BackendType | 'auto'>('auto')
const minScore = ref(0.3)
const fileInput = ref<HTMLInputElement | null>(null)
const dragOver = ref(false)

const detectionModels = computed(() =>
  modelStore.definitions.filter((m) => m.category === 'vision' && m.pipelineTask === 'object-detection'),
)

const visibleItems = computed(() => items.value.filter((item) => item.score >= minScore.value))

const labelSummary = computed(() => {
  const counter = new Map<string, number>()
  visibleItems.value.forEach((item) => {
    counter.set(item.label, (counter.get(item.label) ?? 0) + 1)
  })
  return [...counter.entries()].map(([label, count]) => `${label} ×${count}`)
})

async function setImage(file: File) {
  if (!file.type.startsWith('image/')) {
    Message.warning('请选择图片文件')
    return
  }
  imageBlob.value = await compressImageBlob(file)
  items.value = []
}

function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (file) void setImage(file)
  input.value = ''
}

function onDrop(event: DragEvent) {
  dragOver.value = false
  const file = event.dataTransfer?.files?.[0]
  if (file) void setImage(file)
}

async function run() {
  if (!imageBlob.value) {
    Message.warning('请先选择图片')
    return
  }
  running.value = true
  try {
    const definition = modelStore.definitions.find((m) => m.id === selectedModelId.value)
    if (definition && modelStore.getStatus(definition.id) !== 'READY') {
      await modelStore.loadModel(definition.id, selectedBackend.value)
    }
    const prediction = await modelStore.predictImage(selectedModelId.value, imageBlob.value, 'object-detection')
    if (prediction.output.kind === 'detection') {
      items.value = (prediction.output as DetectionOutput).items
    }
    duration.value = prediction.duration
    usedBackend.value = prediction.backend
  } catch (error) {
    Message.error(error instanceof Error ? error.message : '推理失败')
  } finally {
    running.value = false
  }
}
</script>

<template>
  <div class="detection-view">
    <header class="page-header">
      <div>
        <h1 class="page-title">目标检测</h1>
        <p class="page-subtitle">检测框在浏览器本地绘制，支持阈值过滤与结果统计</p>
      </div>
    </header>

    <a-row :gutter="[16, 16]">
      <a-col :xs="24" :lg="14">
        <a-card class="panel" title="输入图片">
          <div
            class="drop-zone"
            :class="{ active: dragOver }"
            @dragover.prevent="dragOver = true"
            @dragleave="dragOver = false"
            @drop.prevent="onDrop"
          >
            <input ref="fileInput" type="file" accept="image/*" hidden @change="onFileChange" />
            <div class="drop-content" @click="fileInput?.click()">
              <template v-if="imageBlob">
                <DetectionCanvas :image-blob="imageBlob" :items="items" :min-score="minScore" />
              </template>
              <template v-else>
                <div class="upload-title">点击选择或拖拽图片到此处</div>
                <div class="upload-hint">模型输出坐标与图片原始尺寸对齐</div>
              </template>
            </div>
          </div>

          <div class="controls">
            <a-select v-model="selectedModelId" size="small" style="width: 200px">
              <a-option v-for="model in detectionModels" :key="model.id" :value="model.id">
                {{ model.name }}
              </a-option>
            </a-select>
            <a-select v-model="selectedBackend" size="small" style="width: 110px">
              <a-option value="auto">自动后端</a-option>
              <a-option value="webgpu">WebGPU</a-option>
              <a-option value="wasm">WASM</a-option>
            </a-select>
            <a-button type="primary" size="small" :loading="running" @click="run">开始检测</a-button>
          </div>

          <a-progress
            v-if="modelStore.progress[selectedModelId]"
            :percent="modelStore.progress[selectedModelId]!.progress / 100"
            size="small"
          />
          <div v-if="modelStore.progress[selectedModelId]" class="progress-text">
            {{ modelStore.progress[selectedModelId]!.status }} · {{ modelStore.progress[selectedModelId]!.progress }}%
          </div>
        </a-card>
      </a-col>

      <a-col :xs="24" :lg="10">
        <a-card class="panel" title="检测结果">
          <div class="threshold">
            <span class="threshold-label">置信度阈值</span>
            <a-slider v-model="minScore" :min="0" :max="0.9" :step="0.05" style="flex: 1" />
            <span class="threshold-value">{{ minScore.toFixed(2) }}</span>
          </div>

          <div v-if="labelSummary.length" class="summary">
            <a-tag v-for="item in labelSummary" :key="item" size="small" color="arcoblue">{{ item }}</a-tag>
          </div>

          <div v-if="visibleItems.length" class="item-list">
            <div v-for="(item, index) in visibleItems" :key="`${item.label}-${index}`" class="item-row">
              <span class="item-label">{{ item.label }}</span>
              <span class="item-box">
                x{{ Math.round(item.box.x) }} y{{ Math.round(item.box.y) }}
                {{ Math.round(item.box.width) }}×{{ Math.round(item.box.height) }}
              </span>
              <span class="item-score">{{ formatScore(item.score) }}</span>
            </div>
          </div>
          <a-empty v-else description="暂无超过阈值的检测结果" />
        </a-card>
      </a-col>
    </a-row>

    <a-row :gutter="[16, 16]" class="section">
      <a-col :xs="24" :sm="6">
        <StatCard title="本次推理耗时" :value="formatMs(duration)" accent="blue" />
      </a-col>
      <a-col :xs="24" :sm="6">
        <StatCard title="检测数量" :value="visibleItems.length" :hint="`阈值 ${minScore.toFixed(2)}`" accent="green" />
      </a-col>
      <a-col :xs="24" :sm="6">
        <StatCard title="执行后端" :value="usedBackend?.toUpperCase() ?? '-'" accent="purple" />
      </a-col>
      <a-col :xs="24" :sm="6">
        <StatCard title="模型加载耗时" :value="formatMs(modelStore.getRecord(selectedModelId)?.loadDurationMs ?? 0)" accent="orange" />
      </a-col>
    </a-row>
  </div>
</template>

<style scoped>
.page-header {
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

.panel {
  border-radius: 8px;
}

.drop-zone {
  border: 1px dashed var(--color-border-3);
  border-radius: 8px;
  background: var(--color-fill-1);
}

.drop-zone.active {
  border-color: rgb(var(--primary-6));
}

.drop-content {
  min-height: 260px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  padding: 12px;
}

.upload-title {
  font-size: 13px;
  color: var(--color-text-2);
}

.upload-hint {
  margin-top: 6px;
  font-size: 11px;
  color: var(--color-text-4);
}

.controls {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}

.progress-text {
  margin-top: 4px;
  font-size: 11px;
  color: var(--color-text-3);
}

.threshold {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;
}

.threshold-label {
  font-size: 12px;
  color: var(--color-text-3);
  white-space: nowrap;
}

.threshold-value {
  font-size: 12px;
  width: 34px;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.summary {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-bottom: 10px;
}

.item-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 320px;
  overflow: auto;
}

.item-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border-radius: 4px;
  background: var(--color-fill-1);
  font-size: 12px;
}

.item-label {
  color: var(--color-text-1);
  font-weight: 500;
  white-space: nowrap;
}

.item-box {
  color: var(--color-text-4);
  font-size: 10px;
  font-variant-numeric: tabular-nums;
}

.item-score {
  margin-left: auto;
  color: rgb(var(--primary-6));
  font-variant-numeric: tabular-nums;
}

.section {
  margin-top: 16px;
}
</style>
