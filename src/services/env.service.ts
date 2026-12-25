import type { BackendCapability } from '@/types/model'

export interface EnvInfo {
  webgpu: boolean
  wasm: boolean
  wasmSimd: boolean
  wasmThreads: boolean
  crossOriginIsolated: boolean
  adapterInfo?: { vendor?: string; architecture?: string; description?: string }
  /** 注意：deviceMemory / hardwareConcurrency 为浏览器暴露的估算值，不代表精确硬件规格 */
  deviceMemoryGB?: number
  hardwareConcurrency?: number
  online: boolean
  secureContext: boolean
  userAgent: string
  /** 估算结论，仅用于展示，不作为真实硬件指标 */
  estimatedLevel: 'high' | 'medium' | 'low'
  gpuDescription?: string
}

/**
 * 运行环境检测（PRD 2.1 / 7.3）。
 * 浏览器无法在所有环境下读取真实 GPU 型号 / 显存，这里严格区分“实际读取”与“估算”。
 */
export async function detectEnvironment(): Promise<EnvInfo> {
  const hasWebGPU = typeof navigator !== 'undefined' && 'gpu' in navigator
  let adapterInfo: EnvInfo['adapterInfo']
  let gpuDescription: string | undefined

  if (hasWebGPU) {
    try {
      const adapter = await navigator.gpu.requestAdapter()
      if (adapter) {
        const info = (adapter as unknown as { info?: EnvInfo['adapterInfo'] }).info
        adapterInfo = info
        gpuDescription = info?.description || info?.vendor || undefined
      }
    } catch {
      adapterInfo = undefined
    }
  }

  const wasmSimd = detectWasmSimd()
  const crossOriginIsolated =
    typeof self !== 'undefined' && 'crossOriginIsolated' in self ? self.crossOriginIsolated : false
  const wasmThreads = detectWasmThreads() && crossOriginIsolated

  const nav = navigator as Navigator & { deviceMemory?: number }
  const deviceMemoryGB = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : undefined
  const estimatedLevel: EnvInfo['estimatedLevel'] =
    adapterInfo && (deviceMemoryGB ?? 0) >= 8 ? 'high' : adapterInfo ? 'medium' : 'low'

  return {
    webgpu: Boolean(adapterInfo),
    wasm: typeof WebAssembly !== 'undefined',
    wasmSimd,
    wasmThreads,
    crossOriginIsolated,
    adapterInfo,
    deviceMemoryGB,
    hardwareConcurrency: navigator.hardwareConcurrency ?? undefined,
    online: typeof navigator !== 'undefined' ? navigator.onLine : true,
    secureContext: typeof window !== 'undefined' ? window.isSecureContext : true,
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
    estimatedLevel,
    gpuDescription,
  }
}

export function toCapability(info: EnvInfo): BackendCapability {
  return {
    webgpu: info.webgpu,
    wasm: info.wasm,
    adapterInfo: info.adapterInfo,
    // GPU 型号 / 架构信息属于浏览器适配器自述，不能等同于真实硬件指标
    isEstimated: true,
  }
}

/** 选择推荐后端：优先 WebGPU，不可用或不支持则降级 WASM */
export function resolvePreferredBackend(
  info: EnvInfo,
  model: { supportsWebGPU: boolean; supportsWasm: boolean },
): 'webgpu' | 'wasm' {
  if (info.webgpu && model.supportsWebGPU) return 'webgpu'
  if (model.supportsWasm) return 'wasm'
  throw new Error('当前浏览器与模型不兼容：无可用执行后端')
}

function detectWasmSimd(): boolean {
  try {
    return WebAssembly.validate(
      new Uint8Array([
        0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0,
        253, 15, 253, 98, 11,
      ]),
    )
  } catch {
    return false
  }
}

function detectWasmThreads(): boolean {
  try {
    return WebAssembly.validate(
      new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 4, 1, 96, 0, 0, 3, 2, 1, 0, 5, 4, 1, 3, 1, 1, 10, 11, 1, 9, 0, 65, 0, 254, 16, 2, 0, 26, 11]),
    )
  } catch {
    return false
  }
}
