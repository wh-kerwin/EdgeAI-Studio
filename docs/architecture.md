# 架构设计

## 1. 分层结构

```text
┌──────────────────────────────────────────────┐
│ Vue 组件层（UI / 交互 / Canvas 绘制）          │
├──────────────────────────────────────────────┤
│ Pinia（app / model / chat / knowledge / perf）│
├──────────────────────────────────────────────┤
│ Services（worker / model / chat / rag / ...） │
├───────────────┬──────────────────────────────┤
│ WorkerService │ 主线程：WebLLMAdapter         │
│ (Comlink RPC) │ ChatService + TaskScheduler  │
├───────────────┤──────────────────────────────┤
│ Web Worker    │                              │
│ ModelManager  │                              │
│ RuntimeAdapter│                              │
├───────────────┴──────────────────────────────┤
│ WebGPU / WASM / Cache Storage / IndexedDB    │
└──────────────────────────────────────────────┘
```

设计约束：

1. Vue 组件不直接创建或持有模型实例；
2. `AI Core`（`core/`）不依赖 Vue，可独立发布为 SDK；
3. 高计算任务进入 Worker，主线程只做展示与轻量预处理；
4. 模型运行状态只由 `ModelManager` 维护。

## 2. RuntimeAdapter 抽象

```ts
interface RuntimeAdapter<TIn> {
  readonly id: string
  readonly definition: ModelDefinition
  readonly backend: BackendType | null
  readonly isLoaded: boolean
  init(config: RuntimeConfig): Promise<void>
  loadModel(definition: ModelDefinition, config?: RuntimeConfig): Promise<void>
  predict(input: TIn): Promise<RuntimeOutput>
  unloadModel(): Promise<void>
  dispose(): Promise<void>
}
```

实现：

- `TransformersAdapter`：`image-classification` / `object-detection` / `feature-extraction`，`device` 取 `webgpu` 或 `wasm`；
- `OnnxRuntimeAdapter`：通用 ONNX 分类执行路径，`executionProviders` 切换 `webgpu` / `wasm`，内置 ImageNet 预处理与 softmax；
- `WebLLMAdapter`：OpenAI 兼容 `chat.completions.create` 流式接口（主线程运行）。

## 3. ModelManager

职责：

- 维护每个模型的 `ModelRecord`（状态、后端、加载耗时、推理次数、错误信息）；
- 单模型驻留策略：加载新模型前卸载当前模型，降低显存 / 内存压力；
- 同模型后端切换：先卸载再按新后端重新加载；
- 状态变化通过 `subscribe` 通知外部（Worker 内由 Comlink 回传主线程）。

## 4. Worker 通信协议

```text
组件 → ModelService → WorkerService.getVision().load(modelId, backend, onProgress)
                                  │ Comlink RPC
                                  ▼
                        vision.worker.ts → ModelManager.loadModel(...)
```

约定：

- 请求 / 响应通过 Comlink 自动关联，错误原样抛回主线程；
- 进度回调必须用 `Comlink.proxy()` 包装，否则无法结构化克隆；
- Worker 内不持有 DOM；图像使用 `OffscreenCanvas` / `createImageBitmap` 处理；
- 异常时 `workerService.reset()` 丢弃旧引用，下次调用重建 Worker。

## 5. TaskScheduler

- 默认单并发串行队列，保证同一时刻只有一个推理任务占用模型；
- 任务状态：`PENDING → RUNNING → SUCCESS / FAILED / CANCELLED`；
- 支持 `AbortSignal` 取消；记录最近 100 个任务的耗时与成功率。

## 6. 数据层（IndexedDB）

| Store | 内容 | 索引 |
| --- | --- | --- |
| `model_registry` | 模型静态定义缓存 | - |
| `model_cache` | 模型缓存元信息 | - |
| `chat_sessions` | 会话 | `by-updated` |
| `chat_messages` | 消息 | `by-session` |
| `knowledge_documents` | 文档 | - |
| `document_chunks` | 分块 + 向量 | `by-document` |
| `inference_logs` | 推理日志 | `by-created` |
| `settings` | 偏好设置 | - |

模型权重不写入业务表，由浏览器 Cache Storage 管理；`ModelService.getModelCacheInfo()` 只读取缓存条目与站点存储估算。

## 7. RAG 链路

```text
上传文档 → 文本提取（pdf.js / File.text）
        → cleanText → chunkText（段落/句子/字符三级切分 + overlap）
        → EmbeddingWorker（Transformers.js，mean pooling + normalize）
        → document_chunks（IndexedDB，含向量）
问题 → 问题向量化 → 全量余弦相似度 → TopK
     → buildContext（带 [n] 引用标记）
     → LLM 生成 → 回答 + Citation 列表
```

Embedding 模型与 LLM 独立管理、独立加载，避免互相影响。

## 8. 工具调用与安全

`ToolRegistry`：

- 只允许执行白名单中已注册的工具；
- 调用前做参数类型、必填、枚举、未知字段校验；
- `calculate` 仅允许数字、括号与四则运算符，杜绝任意代码执行；
- 当前版本使用可审计的 ```tool-call JSON 协议（非原生 Function Calling），模型输出工具请求 → 白名单执行 → 结果回填再生成，全过程记录在消息中。

## 9. 环境检测与降级

`detectEnvironment()` 输出 WebGPU / WASM / SIMD / 多线程 / 跨源隔离 / GPU 适配器信息 / 估算内存与核心数。

约束：

- `deviceMemory`、`hardwareConcurrency`、GPU 适配器描述均为浏览器自述或估算值，UI 明确标注；
- 后端选择策略：优先 WebGPU，`requestAdapter()` 失败或模型不支持时降级 WASM；
- 多线程 WASM 需要跨源隔离（COOP/COEP），未启用时如实展示「不可用」。
