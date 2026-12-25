export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0
  let dot = 0
  let normA = 0
  let normB = 0
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!
    const y = b[i]!
    dot += x * y
    normA += x * x
    normB += y * y
  }
  if (normA === 0 || normB === 0) return 0
  return dot / (Math.sqrt(normA) * Math.sqrt(normB))
}

export function normalizeVector(vector: number[]): number[] {
  const norm = Math.sqrt(vector.reduce((acc, v) => acc + v * v, 0))
  if (norm === 0) return vector
  return vector.map((v) => v / norm)
}

export function topKByScore<T>(items: T[], scoreOf: (item: T) => number, k: number): T[] {
  return [...items].sort((a, b) => scoreOf(b) - scoreOf(a)).slice(0, Math.max(0, k))
}
