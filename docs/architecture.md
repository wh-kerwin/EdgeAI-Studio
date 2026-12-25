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
interface RuntimeAdapter<TInput> {
  readonly id: string
  readonly definition: ModelDefinition
  readonly backend: BackendType | null
  readonly isLoaded: boolean
  init(config: RuntimeConfig): Promise<void>
  loadModel(definition: ModelDefinition, config?: RuntimeConfig): Promise<void>
  predict(input: TInput): Promise<RuntimeOutput>
  unloadModel(): Promise<void>
  dispose(): Promise<void>
}
```

实现：

| 适配器 | 引擎 | 任务 | 运行位置 |
| --- | --- | --- | --- |
| `TransformersAdapter` | Transformers.js | 图片分类、目标检测、文本向量化 | vision / embedding Worker |
| `OnnxRuntimeAdapter` | ONNX Runtime Web | 图片分类（ONNX 权重 + ImageNet 预处理） | vision Worker |
| `WebLLMAdapter` | WebLLM | 流式对话 | 主线程（WebLLM 自带 Worker 池） |

输入类型按任务收敛为 `ImageInput | TextEmbeddingInput`，避免全部使用 `unknown`。

## 3. 模型生命周期

```text
NOT_LOADED → DOWNLOADING → LOADING → READY → RUNNING → UNLOADING → NOT_LOADED
                                  └──────→ ERROR
```

`ModelManager` 负责：

- 模型注册与状态维护；
- 单模型驻留：加载新模型前先卸载旧模型，避免显存/内存竞争；
- 后端切换：已加载模型请求不同后端时，先卸载再按新后端重新加载；
- 推理计时与异常记录；
- 统一释放（`dispose`）。

## 4. Worker 通信

- 使用 Comlink 做 RPC，天然支持 Transferable 与错误传递；
- 进度回调通过 `Comlink.proxy` 传入，避免函数无法结构化克隆；
- 消息语义保留 `INIT_RUNTIME / LOAD_MODEL / UNLOAD_MODEL / RUN_INFERENCE / CANCEL_TASK / GET_STATUS / DISPOSE` 的协议定义（见 `types/worker.ts`）；
- Worker 异常后 `WorkerService.reset()` 丢弃引用，下次调用重建 Worker。

为什么不把 LLM 放进业务 Worker：WebLLM 内部自行管理 Worker 池与 GPU 上下文，嵌套 Worker 不可用；因此 LLM 引擎在主线程由 `ChatService` 直接管理，并明确写入文档。

## 5. 任务调度

`TaskScheduler`：

- 默认单并发，保证同一时刻只有一个推理任务占用模型；
- 记录任务状态 `PENDING / RUNNING / SUCCESS / FAILED / CANCELLED`；
- 支持 `AbortSignal` 取消；
- 统计队列长度、成功率、平均耗时，保留最近 100 条记录。

摄像头场景采用**按需采样**：以固定间隔调度，而不是逐帧推理，避免任务堆积。

## 6. 存储设计（IndexedDB）

| Store | 说明 | 索引 |
| --- | --- | --- |
| `model_registry` | 模型注册信息 | - |
| `model_cache` | 模型缓存元数据 | - |
| `chat_sessions` | 对话会话 | `by-updated` |
| `chat_messages` | 对话消息 | `by-session` |
| `knowledge_documents` | 文档元数据 | - |
| `document_chunks` | 分块与向量 | `by-document` |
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
