import { describe, expect, it } from 'vitest'
import { ToolRegistry } from '@/core/registry/ToolRegistry'

describe('ToolRegistry', () => {
  function createRegistry() {
    const registry = new ToolRegistry()
    registry.register(
      {
        name: 'add',
        description: '两数相加',
        parameters: {
          a: { type: 'number', description: '左操作数', required: true },
          b: { type: 'number', description: '右操作数', required: true },
        },
      },
      async (args) => ({ success: true, data: Number(args.a) + Number(args.b) }),
    )
    registry.register(
      {
        name: 'pickColor',
        description: '从枚举中选颜色',
        parameters: { color: { type: 'string', description: '颜色', enum: ['red', 'blue'], required: true } },
      },
      async (args) => ({ success: true, data: args.color }),
    )
    return registry
  }

  it('只执行白名单中已注册的工具', async () => {
    const registry = createRegistry()
    const result = await registry.execute('notRegistered', {})
    expect(result.success).toBe(false)
    expect(result.error).toContain('未注册')
  })

  it('执行前校验必填参数与类型', async () => {
    const registry = createRegistry()
    const missing = await registry.execute('add', { a: 1 })
    expect(missing.success).toBe(false)
    expect(missing.error).toContain('缺少必填参数')

    const wrongType = await registry.execute('add', { a: 1, b: '2' })
    expect(wrongType.success).toBe(false)
    expect(wrongType.error).toContain('类型')

    const valid = await registry.execute('add', { a: 1, b: 2 })
    expect(valid.success).toBe(true)
    expect(valid.data).toBe(3)
  })

  it('校验枚举取值与未知参数', async () => {
    const registry = createRegistry()
    const invalid = await registry.execute('pickColor', { color: 'green' })
    expect(invalid.success).toBe(false)

    const extra = await registry.execute('pickColor', { color: 'red', other: 1 })
    expect(extra.success).toBe(false)
    expect(extra.error).toContain('other')
  })

  it('工具抛错时返回失败结果', async () => {
    const registry = new ToolRegistry()
    registry.register({ name: 'broken', description: 'broken', parameters: {} }, async () => {
      throw new Error('oops')
    })
    const result = await registry.execute('broken', {})
    expect(result.success).toBe(false)
    expect(result.error).toContain('oops')
  })

  it('重复注册同名工具会被拒绝', () => {
    const registry = createRegistry()
    expect(() =>
      registry.register({ name: 'add', description: 'dup', parameters: {} }, async () => ({ success: true })),
    ).toThrow('工具已注册')
  })
})
