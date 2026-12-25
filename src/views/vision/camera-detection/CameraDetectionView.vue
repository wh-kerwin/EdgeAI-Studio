<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { Message } from '@arco-design/web-vue'
import type { DetectionItem } from '@/types/inference'
import type { BackendType } from '@/types/model'
import type { ClassificationOutput, DetectionOutput } from '@/core/runtime/RuntimeAdapter'
import { useModelStore } from '@/stores/model'
import { useAppStore } from '@/stores/app'
import { captureVideoFrame, drawDetections } from '@/utils/image'
import { formatMs } from '@/utils/format'

const modelStore = useModelStore()
const appStore = useAppStore()

const videoRef = ref<HTMLVideoElement | null>(null)
const canvasRef = ref<HTMLCanvasElement | null>(null)
const stream = ref<MediaStream | null>(null)
const active = ref(false)
const starting = ref(false)
const items = ref<DetectionItem[]>([])
const labels = ref<string[]>([])
const fps = ref(0)
const duration = ref(0)
const intervalMs = ref(500)
const minScore = ref(0.35)
const selectedModelId = ref('detr-resnet-50')
const selectedBackend = ref<BackendType | 'auto'>('auto')

let timer: ReturnType<typeof setTimeout> | null = null
let inferenceRunning = false

const visionModels = computed(() => modelStore.definitions.filter((m) => m.category === 'vision'))
const frameCount = ref(0)

function ensureModel(): string | null {
  if (!selectedModelId.value) {
    Message.warning('请选择模型')
    return null
  }
  return selectedModelId.value
}

async function start(): Promise<void> {
  if (starting.value) return
  const modelId = ensureModel()
  if (!modelId) return
  starting.value = true
  try {
    if (modelStore.getStatus(modelId) !== 'READY') {
      await modelStore.loadModel(modelId, selectedBackend.value)
    }
    const media = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    })
    stream.value = media
    const video = videoRef.value
    if (!video) return
    video.srcObject = media
    await video.play()
    active.value = true
    await loadSettings()
    scheduleNext()
  } catch (error) {
    Message.error(error instanceof Error ? error.message : '无法访问摄像头')
    stop()
  } finally {
    starting.value = false
  }
}

function stop(): void {
  if (timer) {
    clearTimeout(timer)
    timer = null
  }
  active.value = false
n  stream.value?.getTracks().forEach((track) => track.stop())
  stream.value = null
  if (videoRef.value) videoRef.value.srcObject = null
  items.value = []
  labels.value = []
}

function scheduleNext(): void {
  if (!active.value) return
  timer = setTimeout(() => void inferOnce(), intervalMs.value)
}

async function inferOnce(): Promise<void> {
  const video = videoRef.value
  if (!video || inferenceRunning || !active.value) return
  inferenceRunning = true
  try {
    const blob = await captureVideoFrame(video)
    const modelId = selectedModelId.value
    const prediction = await modelServicePredict(modelId, blob)
    frameCount.value += 1
    duration.value = prediction.duration
    fps.value = prediction.duration > 0 ? 1000 / prediction.duration : 0

    if (prediction.output.kind === 'detection') {
      items.value = (prediction.output as DetectionOutput).items
      labels.value = []
      drawOverlay()
    } else if (prediction.output.kind === 'classification') {
      const classification = (prediction.output as ClassificationOutput).items
      labels.value = classification.slice(0, 3).map((item) => `${item.label} ${(item.score * 100).toFixed(0)}%`)
      items.value = []
      drawOverlay()
    }
  } catch (error) {
    Message.error(error instanceof Error ? error.message : '推理失败')
  } finally {
    inferenceRunning = false
    scheduleNext()
  }
}

async function modelServicePredict(modelId: string, blob: Blob) {
  return modelStore.predictImage(modelId, blob)
}

function drawOverlay(): void {
  const video = videoRef.value
  const canvas = canvasRef.value
  if (!video || !canvas) return
  const width = video.videoWidth || 1280
  const height = video.videoHeight || 720
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width
    canvas.height = height
  }
  drawDetections(canvas, items.value, { minScore: minScore.value })
}

async function loadSettings(): Promise<void> {
  intervalMs.value = appStore.settings.cameraIntervalMs
}

function applyInterval(value: number | number[]): void {
  intervalMs.value = Array.isArray(value) ? (value[0] ?? 500) : value
  if (active.value) scheduleNext()
}

onBeforeUnmount(stop)
</script>

<template>
  <div class="camera-view">
    <header class="page-header">
      <div>
        <h1 class="page-title">摄像头实时识别</h1>
        <p class="page-subtitle">按固定间隔采样推理，帧率与耗时仅作参考，非真实渲染帧率</p>
      </div>
      <div class="controls">
        <a-select v-model="selectedModelId" size="small" :style="{ width: '200px' }">
          <a-option v-for="model in visionModels" :key="model.id" :value="model.id">{{ model.name }}</a-option>
        </a-select>
        <a-select v-model="selectedBackend" size="small" :style="{ width: '120px' }">
          <a-option value="auto">自动后端</a-option>
          <a-option value="webgpu">WebGPU</a-option>
          <a-option value="wasm">WASM</a-option>
        </a-select>
        <a-button v-if="!active" type="primary" :loading="starting" @click="start">
          <template #icon><icon-camera /></template>
          开启摄像头
        </a-button>
        <a-button v-else status="danger" @click="stop">
          <template #icon><icon-pause-circle /></template>
          停止
        </a-button>
      </div>
    </header>

    <a-row :gutter="[16, 16]">
      <a-col :xs="24" :lg="16">
        <a-card class="panel">
          <div class="video-wrap">
            <video ref="videoRef" class="video" playsinline muted></video>
            <canvas ref="canvasRef" class="overlay"></canvas>
          </div>
          <div class="settings">
            <span class="setting-label">采样间隔</span>
            <a-slider :model-value="intervalMs" :min="100" :max="2000" :step="100" :style="{ flex: 1 }" @change="applyInterval" />
            <span class="setting-value">{{ intervalMs }} ms</span>
            <span class="setting-label">置信度</span>
            <a-slider v-model="minScore" :min="0" :max="1" :step="0.05" :style="{ flex: 1 }" @change="drawOverlay" />
            <span class="setting-value">{{ minScore.toFixed(2) }}</span>
          </div>
          <div class="hint">页面关闭或离开时自动释放摄像头；推理在 Worker 中执行</div>
        </a-card>
      </a-col>

      <a-col :xs="24" :lg="8">
        <a-card title="实时指标" class="panel">
          <a-row :gutter="[12, 12]">
            <a-col :span="12">
              <a-statistic title="单帧耗时" :value="formatMs(duration)" />
            </a-col>
            <a-col :span="12">
              <a-statistic title="推理 FPS" :value="fps.toFixed(1)" />
            </a-col>
            <a-col :span="12">
              <a-statistic title="已推理帧数" :value="frameCount" />
            </a-col>
            <a-col :span="12">
              <a-statistic title="检测目标数" :value="items.filter((item) => item.score >= minScore).length" />
            </a-col>
          </a-row>
          <div v-if="labels.length" class="label-list section">
            <div v-for="label in labels" :key="label" class="label-row">{{ label }}</div>
          </div>
          <div v-else-if="!items.length" class="hint section">暂无识别结果</div>
        </a-card>

        <a-card v-if="items.length" title="目标列表" class="panel section">
          <div class="item-list">
            <div v-for="(item, index) in items.filter((i) => i.score >= minScore)" :key="`${item.label}-${index}`" class="item-row">
              <span class="item-label">{{ item.label }}</span>
              <span class="item-score">{{ (item.score * 100).toFixed(0) }}%</span>
            </div>
          </div>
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

.controls {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.panel {
  border-radius: 8px;
}

.video-wrap {
  position: relative;
  border-radius: 8px;
  overflow: hidden;
  background: #0b0f14;
  min-height: 240px;
}

.video,
.overlay {
  width: 100%;
  display: block;
}

.overlay {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.settings {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 12px 0 6px;
}

.setting-label {
  width: 76px;
  font-size: 11px;
  color: var(--color-text-3);
}

.setting-value {
  width: 56px;
  text-align: right;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: var(--color-text-2);
}

.label-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.label-row {
  padding: 8px 10px;
  border-radius: 4px;
  background: var(--color-fill-1);
  font-size: 13px;
  color: var(--color-text-1);
}

.hint {
  font-size: 11px;
  color: var(--color-text-4);
}

.item-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 360px;
  overflow: auto;
}

.item-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 10px;
  border-radius: 4px;
  background: var(--color-fill-1);
  font-size: 12px;
}

.item-label {
  color: var(--color-text-1);
}

.item-score {
  color: rgb(var(--primary-6));
  font-variant-numeric: tabular-nums;
}
</style>
