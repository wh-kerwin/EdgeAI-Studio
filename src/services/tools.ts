import { ToolRegistry } from '@/core/registry/ToolRegistry'
import type { ToolDefinition } from '@/types/chat'
import type { ToolResult } from '@/core/registry/ToolRegistry'
import { getModelDefinition, MODEL_CATALOG } from '@/core/model-manager/model-registry'
import { storageService } from './storage.service'

export type { ToolResult }

/**
 * 内置工具（白名单注册，PRD 2.4）。
 * 所有工具都只做受限操作：读取时间、受限算术表达式、检索本地文档、读取模型状态。
 */
export function registerBuiltinTools(registry: ToolRegistry): void {
  registry.register(
    {
      name: 'getCurrentTime',
      description: '获取当前本地时间（ISO 字符串与时间戳）',
      parameters: {},
    },
    async () => {
      const now = new Date()
      return {
        success: true,
        data: { iso: now.toISOString(), timestamp: now.getTime(), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone },
      }
    },
  )

  registry.register(
    {
      name: 'calculate',
      description: '计算一个只包含数字、括号与 + - * / % 运算符的数学表达式',
      parameters: {
        expression: { type: 'string', description: '算术表达式，例如 (1+2)*3', required: true },
      },
    },
    async (args) => {
      const expression = String(args.expression ?? '')
      if (!/^[\d\s+\-*/%().]+$/.test(expression)) {
        return { success: false, error: '表达式包含不允许的字符' }
      }
      try {
        // 仅允许数字与四则运算符，避免任意代码执行
        const result = Function('"use strict";return (' + expression + ')')()
        return { success: true, data: { expression, result } }
      } catch {
        return { success: false, error: '表达式无法计算' }
      }
    },
  )

  registry.register(
    {
      name: 'getModelStatus',
      description: '获取指定或当前模型的运行状态',
      parameters: {
        modelId: { type: 'string', description: '模型 ID，可选' },
      },
    },
    async (args) => {
      const modelId = args.modelId ? String(args.modelId) : undefined
      const definition = modelId ? getModelDefinition(modelId) : undefined
      return {
        success: true,
        data: {
          modelId: modelId ?? null,
          found: Boolean(definition),
          model: definition
            ? {
                id: definition.id,
                name: definition.name,
                category: definition.category,
                runtime: definition.runtime,
              }
            : null,
          catalogSize: MODEL_CATALOG.length,
        },
      }
    },
  )
}

export interface SearchToolDeps {
  search: (query: string, topK: number) => Promise<
    Array<{ documentName: string; content: string; score: number; chunkIndex: number }>
  >
}

export function registerDocumentSearchTool(registry: ToolRegistry, deps: SearchToolDeps): void {
  registry.register(
    {
      name: 'searchLocalDocuments',
      description: '在本地知识库文档中做语义检索，返回最相关的文本片段',
      parameters: {
        query: { type: 'string', description: '检索问题', required: true },
        topK: { type: 'number', description: '返回片段数量，默认 3' },
      },
    },
    async (args) => {
      const query = String(args.query ?? '')
      if (!query) return { success: false, error: 'query 不能为空' }
      const topK = Math.min(10, Math.max(1, Number(args.topK ?? 3)))
      const results = await deps.search(query, topK)
      return { success: true, data: results }
    },
  )
}

export function buildToolDefinitions(registry: ToolRegistry): ToolDefinition[] {
  return registry.list()
}

/** 模型状态展示在设置页，需要读取运行状态时使用 */
export async function readPersistedSetting<T>(key: string): Promise<T | undefined> {
  return storageService.getSetting<T>(key)
}
