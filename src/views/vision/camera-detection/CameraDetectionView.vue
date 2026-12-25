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
const permissionDenied = ref(false)
const frameCount = ref(0)

let timer: ReturnType<typeof setTimeout> | null = null
let loopRunning = false

const visionModels = computed(() => modelStore.definitions.filter((m) => m.category === 'vision'))
const visibleItems = computed(() => items.value.filter((item) => item.score >= minScore.value))

async function start() {
  if (active.value || starting.value) return
  starting.value = true
  permissionDenied.value = false
  try {
    const definition = modelStore.definitions.find((m) => m.id === selectedModelId.value)
    if (definition && modelStore.getStatus(definition.id) !== 'READY') {
      await modelStore.loadModel(definition.id, selectedBackend.value)
    }
    stream.value = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    })
    const video = videoRef.value
    if (!video) throw new Error('视频元素未就绪')
    video.srcObject = stream.value
    await video.play()
    active.value = true
    loopRunning = true
    void loop()
  } catch (error) {
    const message = error instanceof Error ? error.message : '摄像头开启失败'
    if (/not allowed|denied|permission/i.test(message)) permissionDenied.value = true
    Message.error(message)
    stopTracks()
  } finally {
    starting.value = false
  }
}

function stop() {
  loopRunning = false
  if (timer) {
    clearTimeout(timer)
    timer = null
  }
  stopTracks()
  active.value = false
  if (canvasRef.value) {
    const ctx = canvasRef.value.getContext('2d')
    ctx?.clearRect(0, 0, canvasRef.value.width, canvasRef.value.height)
  }
  items.value = []
  labels.value = []
  fps.value = 0
  duration.value = 0
  frameCount.value = 0
}

function stopTracks() {
  stream.value?.getTracks().forEach((track) => track.stop())
  stream.value = null
  if (videoRef.value) videoRef.value.srcObject = null
}

async function loop() {
  while (loopRunning) {
    const startedAt = performance.now()
    try {
      await inferOnce()
    } catch (error) {
      if (error instanceof Error && /aborted|unload/i.test(error.message)) {
        // 模型切换中，跳过本轮
      } else {
        console.warn('实时推理失败', error)
      }
    }
    const elapsed = performance.now() - startedAt
    // 按需采样：固定间隔调度，避免推理任务堆积
    const wait = Math.max(0, intervalMs.value - elapsed)
    await new Promise((resolve) => {
      timer = setTimeout(resolve, wait)
    })
  }
}

async function inferOnce() {
  const video = videoRef.value
  if (!video || video.readyState < 2) return
  const blob = await captureVideoFrame(video, 640)
  const prediction = await modelServicePredict(blob)
  if (!prediction) return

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
}

async function modelServicePredict(blob: Blob) {
  return modelStore.predictImage(selectedModelId.value, blob, 'camera')
}

function drawOverlay() {
  const video = videoRef.value
  const canvas = canvasRef.value
  if (!video || !canvas) return
  if (canvas.width !== video.videoWidth) {
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
  }
  drawDetections(canvas, visibleItems.value, { minScore: minScore.value })
}

onBeforeUnmount(() => {
  stop()
})

async function applyInterval() {
  appStore.updateSettings({ cameraIntervalMs: intervalMs.value })
}
</script>

<template>
  <div class="camera-view">
    <header class="page-header">
      <div>
        <h1 class="page-title">摄像头实时识别</h1>
        <p class="page-subtitle">按需采样推理，避免任务堆积；离开页面会自动释放摄像头</p>
      </div>
    </header>

    <a-alert v-if="permissionDenied" type="error" class="alert">
      摄像头权限被拒绝，请在浏览器地址栏允许摄像头访问后重试。
    </a-alert>

    <a-row :gutter="[16, 16]">
      <a-col :xs="24" :lg="16">
        <a-card class="panel" title="实时画面">
          <div class="video-wrapper">
            <video ref="videoRef" class="video" muted playsinline />
            <canvas ref="canvasRef" class="overlay" />
            <div v-if="!active" class="placeholder">
              <div class="placeholder-title">摄像头未开启</div>
              <div class="placeholder-hint">点击右下角「开启摄像头」开始实时识别</div>
            </div>
            <div class="video-stats">
              <span>FPS {{ fps.toFixed(1) }}</span>
              <span>推理 {{ formatMs(duration) }}</span>
              <span>帧数 {{ frameCount }}</span>
            </div>
          </div>

          <div class="controls">
            <a-select v-model="selectedModelId" size="small" style="width: 200px" :disabled="active">
              <a-option v-for="model in visionModels" :key="model.id" :value="model.id">
                {{ model.name }}
              </a-option>
            </a-select>
            <a-select v-model="selectedBackend" size="small" style="width: 110px" :disabled="active">
              <a-option value="auto">自动后端</a-option>
              <a-option value="webgpu">WebGPU</a-option>
              <a-option value="wasm">WASM</a-option>
            </a-select>
            <a-button v-if="!active" type="primary" size="small" :loading="starting" @click="start">
              开启摄像头
            </a-button>
            <a-button v-else status="danger" size="small" @click="stop">停止</a-button>
          </div>

          <div class="settings">
            <div class="setting-row">
              <span class="setting-label">采样间隔</span>
              <a-slider
                v-model="intervalMs"
                :min="100"
                :max="2000"
                :step="100"
                style="width: 180px"
                @change="applyInterval"
              />
              <span class="setting-value">{{ intervalMs }} ms</span>
            </div>
            <div class="setting-row">
              <span class="setting-label">置信度阈值</span>
              <a-slider v-model="minScore" :min="0" :max="0.9" :step="0.05" style="width: 180px" />
              <span class="setting-value">{{ minScore.toFixed(2) }}</span>
            </div>
          </div>

          <a-progress
            v-if="modelStore.progress[selectedModelId]"
            :percent="modelStore.progress[selectedModelId]!.progress / 100"
            size="small"
          />
        </a-card>
      </a-col>

      <a-col :xs="24" :lg="8">
        <a-card class="panel" title="识别结果">
          <div v-if="labels.length" class="label-list">
            <div v-for="label in labels" :key="label" class="label-row">{{ label }}</div>
            <div class="hint">当前为分类模型，仅输出类别概率</div>
          </div>
          <div v-else-if="visibleItems.length" class="item-list">
            <div v-for="(item, index) in visibleItems" :key="`${item.label}-${index}`" class="item-row">
              <span class="item-label">{{ item.label }}</span>
              <span class="item-score">{{ (item.score * 100).toFixed(0) }}%</span>
            </div>
          </div>
          <a-empty v-else :description="active ? '等待识别结果' : '开启摄像头后显示结果'" />
        </a-card>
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

.alert {
  margin-bottom: 12px;
}

.panel {
  border-radius: 8px;
}

.video-wrapper {
  position: relative;
  border-radius: 8px;
  background: #000;
  overflow: hidden;
  aspect-ratio: 16 / 9;
}

.video {
  width: 100%;
  height: 100%;
  object-fit: contain;
  display: block;
}

.overlay {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}

.placeholder {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  background: var(--color-fill-1);
}

.placeholder-title {
  font-size: 13px;
  color: var(--color-text-2);
}

.placeholder-hint {
  font-size: 11px;
  color: var(--color-text-4);
}

.video-stats {
  position: absolute;
  left: 8px;
  top: 8px;
  display: flex;
  gap: 8px;
  padding: 3px 8px;
  border-radius: 4px;
  background: rgb(0 0 0 / 55%);
  font-size: 11px;
  color: #e8e8e8;
  font-variant-numeric: tabular-nums;
}

.controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
}

.settings {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 10px;
}

.setting-row {
  display: flex;
  align-items: center;
  gap: 10px;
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
