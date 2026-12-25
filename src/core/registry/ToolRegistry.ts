import type { ToolDefinition, ToolParameterSchema } from '@/types/chat'

export interface ToolResult {
  success: boolean
  data?: unknown
  error?: string
}

export type ToolHandler = (args: Record<string, unknown>) => Promise<ToolResult> | ToolResult

/**
 * 工具注册表（PRD 2.4 功能三）。
 * 安全原则：只执行白名单注册的工具，调用前做参数校验，不执行任意代码。
 */
export class ToolRegistry {
  private definitions = new Map<string, ToolDefinition>()
  private handlers = new Map<string, ToolHandler>()

  register(definition: ToolDefinition, handler: ToolHandler): void {
    if (this.definitions.has(definition.name)) {
      throw new Error(`工具已注册: ${definition.name}`)
    }
    this.definitions.set(definition.name, definition)
    this.handlers.set(definition.name, handler)
  }

  unregister(name: string): void {
    this.definitions.delete(name)
    this.handlers.delete(name)
  }

  list(): ToolDefinition[] {
    return [...this.definitions.values()]
  }

  has(name: string): boolean {
    return this.definitions.has(name)
  }

  async execute(name: string, args: Record<string, unknown>): Promise<ToolResult> {
    const definition = this.definitions.get(name)
    if (!definition) {
      return { success: false, error: `工具未注册（拒绝调用）: ${name}` }
    }
    const validation = validateArguments(definition, args ?? {})
    if (!validation.ok) {
      return { success: false, error: `参数校验失败: ${validation.errors.join('; ')}` }
    }
    try {
      const handler = this.handlers.get(name)!
      return await handler(args)
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      }
    }
  }
}

export function validateArguments(
  definition: ToolDefinition,
  args: Record<string, unknown>,
): { ok: boolean; errors: string[] } {
  const errors: string[] = []
  const schema = definition.parameters ?? {}

  for (const [key, spec] of Object.entries(schema)) {
    const present = key in args && args[key] !== undefined && args[key] !== null
    if (spec.required && !present) {
      errors.push(`缺少必填参数 ${key}`)
      continue
    }
    if (!present) continue
    if (!matchesType(args[key], spec)) errors.push(`参数 ${key} 类型应为 ${spec.type}`)
    if (spec.enum && !spec.enum.includes(String(args[key]))) {
      errors.push(`参数 ${key} 取值必须为 ${spec.enum.join('/')}`)
    }
  }

  const allowed = new Set(Object.keys(schema))
  for (const key of Object.keys(args)) {
    if (!allowed.has(key)) errors.push(`未知参数 ${key}`)
  }

  return { ok: errors.length === 0, errors }
}

function matchesType(value: unknown, spec: ToolParameterSchema): boolean {
  switch (spec.type) {
    case 'string':
      return typeof value === 'string'
    case 'number':
      return typeof value === 'number' && !Number.isNaN(value)
    case 'boolean':
      return typeof value === 'boolean'
    case 'array':
      return Array.isArray(value)
    case 'object':
      return typeof value === 'object' && value !== null && !Array.isArray(value)
    default:
      return false
  }
}
