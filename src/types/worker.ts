/**
 * Worker 消息协议（与 PRD 3.4 保持一致）
 * 实际通信使用 Comlink 的 RPC，同时保留轻量协议类型用于状态事件推送。
 */
export interface WorkerMessage<T = unknown> {
  id: string
  type: WorkerMessageType
  payload?: T
}

export interface WorkerResponse<T = unknown> {
  id: string
  success: boolean
  data?: T
  error?: string
}

export type WorkerMessageType =
  | 'INIT_RUNTIME'
  | 'LOAD_MODEL'
  | 'UNLOAD_MODEL'
  | 'RUN_INFERENCE'
  | 'CANCEL_TASK'
  | 'GET_STATUS'
  | 'DISPOSE'
  | 'PROGRESS'

export type WorkerKind = 'vision' | 'embedding'

export interface WorkerStatusEvent {
  modelId: string
  status: string
  progress?: number
  message?: string
}
