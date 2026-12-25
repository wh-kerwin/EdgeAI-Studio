export interface DrawOptions {
  /** 置信度阈值 */
  minScore?: number
  lineWidth?: number
  fontScale?: number
  palette?: string[]
}

const DEFAULT_PALETTE = ['#4080ff', '#00b42a', '#ff7d00', '#f53f3f', '#722ed1', '#0fc6c2']

/** 限制图片最大边长，降低推理与传输开销 */
export async function compressImageBlob(blob: Blob, maxDimension = 1280): Promise<Blob> {
  const bitmap = await createImageBitmap(blob)
  const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('无法创建 OffscreenCanvas 上下文')
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 })
}

export async function captureVideoFrame(video: HTMLVideoElement, maxDimension = 640): Promise<Blob> {
  const scale = Math.min(1, maxDimension / Math.max(video.videoWidth, video.videoHeight))
  const width = Math.max(1, Math.round(video.videoWidth * scale))
  const height = Math.max(1, Math.round(video.videoHeight * scale))
  const canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('无法创建 OffscreenCanvas 上下文')
  ctx.drawImage(video, 0, 0, width, height)
  return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.8 })
}

export async function loadImageElement(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    return image
  } finally {
    // 保留 url 供调用方绘制，需要显式释放
    setTimeout(() => URL.revokeObjectURL(url), 30_000)
  }
}

/**
 * 在画布上绘制检测框与标签。
 * 画布坐标以图片原始尺寸为准，便于与模型输出直接对齐。
 */
export function drawDetections(
  canvas: HTMLCanvasElement,
  items: Array<{ label: string; score: number; box: { x: number; y: number; width: number; height: number } }>,
  options: DrawOptions = {},
): void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const minScore = options.minScore ?? 0.3
  const palette = options.palette ?? DEFAULT_PALETTE
  const fontScale = options.fontScale ?? 1
  const lineBase = options.lineWidth ?? Math.max(2, Math.round(canvas.width / 320))

  ctx.clearRect(0, 0, canvas.width, canvas.height)

  items
    .filter((item) => item.score >= minScore)
    .forEach((item, index) => {
      const color = palette[index % palette.length]!
      const { x, y, width, height } = item.box
      ctx.strokeStyle = color
      ctx.lineWidth = lineBase
      ctx.strokeRect(x, y, width, height)

      const text = `${item.label} ${(item.score * 100).toFixed(0)}%`
      ctx.font = `${Math.round(16 * fontScale * (canvas.width / 640) + 8)}px sans-serif`
      const textWidth = ctx.measureText(text).width
      const padding = 6 * fontScale
      const textHeight = 24 * fontScale
      ctx.fillStyle = color
      ctx.fillRect(x, Math.max(0, y - textHeight), textWidth + padding * 2, textHeight)
      ctx.fillStyle = '#0b0f14'
      ctx.fillText(text, x + padding, Math.max(textHeight - padding, y - padding))
    })
}

export function blobToObjectUrl(blob: Blob): string {
  return URL.createObjectURL(blob)
}
