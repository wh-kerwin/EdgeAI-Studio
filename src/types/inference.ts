import type { BackendType } from './model'

export type { BackendType }

export type InferenceTaskType =
  | 'image-classification'
  | 'object-detection'
  | 'text-embedding'
  | 'chat'
  | 'rag-answer'
  | 'benchmark'

export type TaskStatus = 'PENDING' | 'RUNNING' | 'SUCCESS' | 'FAILED' | 'CANCELLED'

export interface ClassificationItem {
  label: string
  score: number
}

export interface BoundingBox {
  x: number
  y: number
  width: number
  height: number
}

export interface DetectionItem {
  label: string
  score: number
  box: BoundingBox
}

export interface InferenceLog {
  id: string
  modelId: string
  taskType: InferenceTaskType
  backend: BackendType
  duration: number
  status: TaskStatus
  /** 输入规模描述，便于对比测试条件 */
  detail?: string
  createdAt: number
}

export interface InferenceStats {
  total: number
  success: number
  failed: number
  successRate: number
  avgLatency: number
  p95Latency: number
  lastLatency: number
  /** 平均每秒推理次数（摄像头场景使用） */
  fps: number
}

export interface BenchmarkRecord {
  modelId: string
  backend: BackendType
  duration: number
  samples: number
  createdAt: number
}
