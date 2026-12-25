export type ChatRole = 'system' | 'user' | 'assistant' | 'tool'

export interface ChatMessage {
  id: string
  sessionId: string
  role: ChatRole
  content: string
  createdAt: number
  /** RAG 引用来源 */
  citations?: Citation[]
  /** 工具调用记录 */
  toolCalls?: ToolCallRecord[]
  /** 生成中断标记 */
  interrupted?: boolean
}

export interface ChatSession {
  id: string
  title: string
  modelId: string
  createdAt: number
  updatedAt: number
}

export interface Citation {
  documentId: string
  documentName: string
  chunkIndex: number
  snippet: string
  score: number
}

export interface ToolParameterSchema {
  type: 'string' | 'number' | 'boolean' | 'array' | 'object'
  description: string
  required?: boolean
  enum?: string[]
}

export interface ToolDefinition {
  name: string
  description: string
  parameters: Record<string, ToolParameterSchema>
  /** 是否允许在 RAG / 对话中自动调用 */
  requiresConfirm?: boolean
}

export interface ToolCallRecord {
  name: string
  arguments: Record<string, unknown>
  result: string
  success: boolean
}
