import type { ModelCategory, ModelDefinition } from '@/types/model'

/**
 * 模型目录（第一版内置）。
 * 所有模型均在运行时按需下载并缓存到浏览器 Cache Storage。
 */
export const MODEL_CATALOG: ModelDefinition[] = [
  {
    id: 'vit-base-patch16-224',
    name: 'ViT Base (224)',
    description: '通用图片分类模型，ImageNet 1000 类。适合作为 WebGPU / WASM 对比的基准模型。',
    category: 'vision',
    runtime: 'transformers',
    repo: 'Xenova/vit-base-patch16-224',
    pipelineTask: 'image-classification',
    input: 'image',
    sizeMB: 88,
    version: 'v1.0',
    license: 'Apache-2.0',
    supportsWebGPU: true,
    supportsWasm: true,
    dtype: 'q8',
    tags: ['classification', 'image'],
  },
  {
    id: 'vit-base-onnx',
    name: 'ViT Base (ONNX Runtime)',
    description: '同一 ViT 模型的 ONNX Runtime Web 执行路径，用于展示统一 RuntimeAdapter 抽象与后端切换。',
    category: 'vision',
    runtime: 'onnx',
    repo: 'Xenova/vit-base-patch16-224',
    modelUrl: 'https://huggingface.co/Xenova/vit-base-patch16-224/resolve/main/onnx/model.onnx',
    labelsUrl: 'https://huggingface.co/Xenova/vit-base-patch16-224/resolve/main/config.json',
    pipelineTask: 'image-classification',
    input: 'image',
    sizeMB: 346,
    version: 'v1.0',
    license: 'Apache-2.0',
    supportsWebGPU: true,
    supportsWasm: true,
    dtype: 'fp32',
    tags: ['classification', 'onnx', 'image'],
  },
  {
    id: 'detr-resnet-50',
    name: 'DETR ResNet-50',
    description: '端到端目标检测模型，COCO 91 类，可直接输出检测框。',
    category: 'vision',
    runtime: 'transformers',
    repo: 'Xenova/detr-resnet-50',
    pipelineTask: 'object-detection',
    input: 'image',
    sizeMB: 167,
    version: 'v1.0',
    license: 'Apache-2.0',
    supportsWebGPU: true,
    supportsWasm: true,
    dtype: 'q8',
    tags: ['detection', 'image'],
  },
  {
    id: 'all-MiniLM-L6-v2',
    name: 'All MiniLM L6 v2',
    description: '轻量句向量模型，用于 RAG 文档分块与问题的向量化。',
    category: 'embedding',
    runtime: 'transformers',
    repo: 'Xenova/all-MiniLM-L6-v2',
    pipelineTask: 'feature-extraction',
    input: 'text',
    sizeMB: 23,
    version: 'v1.0',
    license: 'Apache-2.0',
    supportsWebGPU: true,
    supportsWasm: true,
    dtype: 'q8',
    tags: ['embedding', 'rag'],
  },
  {
    id: 'smollm2-360m',
    name: 'SmolLM2 360M Instruct',
    description: '超小体积指令模型，适合验证浏览器端 LLM 对话流程（WebLLM）。',
    category: 'llm',
    runtime: 'webllm',
    repo: 'SmolLM2-360M-Instruct-q4f16_1-MLC',
    input: 'chat',
    sizeMB: 215,
    version: 'v1.0',
    license: 'Apache-2.0',
    supportsWebGPU: true,
    supportsWasm: false,
    tags: ['chat', 'llm'],
  },
  {
    id: 'qwen2.5-0.5b',
    name: 'Qwen2.5 0.5B Instruct',
    description: '中文能力较好的小参数指令模型，适合本地对话与 RAG 问答演示。',
    category: 'llm',
    runtime: 'webllm',
    repo: 'Qwen2.5-0.5B-Instruct-q4f16_1-MLC',
    input: 'chat',
    sizeMB: 320,
    version: 'v1.0',
    license: 'Apache-2.0',
    supportsWebGPU: true,
    supportsWasm: false,
    tags: ['chat', 'llm', 'chinese'],
  },
  {
    id: 'llama-3.2-1b',
    name: 'Llama 3.2 1B Instruct',
    description: '1B 参数指令模型，效果更好但需要更多显存与下载时间。',
    category: 'llm',
    runtime: 'webllm',
    repo: 'Llama-3.2-1B-Instruct-q4f16_1-MLC',
    input: 'chat',
    sizeMB: 680,
    version: 'v1.0',
    license: 'Llama 3.2',
    supportsWebGPU: true,
    supportsWasm: false,
    tags: ['chat', 'llm'],
  },
]

export function listModels(category?: ModelCategory | 'all'): ModelDefinition[] {
  if (!category || category === 'all') return [...MODEL_CATALOG]
  return MODEL_CATALOG.filter((m) => m.category === category)
}

export function getModelDefinition(id: string): ModelDefinition | undefined {
  return MODEL_CATALOG.find((m) => m.id === id)
}

export function getEmbeddingModel(): ModelDefinition {
  const model = MODEL_CATALOG.find((m) => m.category === 'embedding')
  if (!model) throw new Error('未找到可用的 Embedding 模型')
  return model
}

export function getVisionModels(): ModelDefinition[] {
  return MODEL_CATALOG.filter((m) => m.category === 'vision')
}

export function getLLMModels(): ModelDefinition[] {
  return MODEL_CATALOG.filter((m) => m.category === 'llm')
}
