# 开发指南

## 环境要求

- Node.js >= 20.19
- npm >= 10
- 推荐 Chrome / Edge 113+（WebGPU 支持更完整）

## 常用命令

```bash
npm install
npm run dev        # 开发服务器（已配置 COOP/COEP 响应头）
npm run typecheck  # vue-tsc 类型检查
npm run test       # Vitest 单元测试
npm run build      # 类型检查 + 生产构建
npm run preview    # 预览 dist
```

## 目录约定

| 目录 | 职责 |
| --- | --- |
| `src/core` | AI Core：RuntimeAdapter、ModelManager、TaskScheduler、ToolRegistry（不依赖 Vue） |
| `src/workers` | Web Worker 入口，内部实例化 ModelManager / Adapter |
| `src/services` | 主线程服务：Worker RPC、模型、对话、RAG、存储、环境检测、性能 |
| `src/stores` | Pinia store，只做状态聚合与流程编排 |
| `src/views` | 页面，按功能域分目录 |
| `src/components` | 通用 / 模型 / 推理 / 图表组件 |
| `src/utils` | 纯函数工具（文本、数学、图片、Markdown、格式化） |
| `tests` | 单元测试（node 环境，不依赖 DOM） |

## 如何新增模型

1. 在 `src/core/model-manager/model-registry.ts` 的 `MODEL_CATALOG` 中新增 `ModelDefinition`：
   - `runtime` 选择 `transformers | onnx | webllm`；
   - `pipelineTask`（Transformers）或 `modelUrl` / `labelsUrl`（ONNX）或 `repo`（WebLLM）；
   - 如实填写 `sizeMB`（估算）、`supportsWebGPU` / `supportsWasm`。
2. 无需改动页面，Model Hub / Vision / Chat 会自动读取目录。
3. 新任务类型需要扩展 `PipelineTask` 与 `RuntimeOutput` 联合类型，并在对应适配器实现。

## 如何新增工具

1. 在 `src/services/tools.ts` 中 `registry.register(definition, handler)`；
2. 参数使用 `ToolParameterSchema` 声明类型、必填与枚举；
3. 处理函数必须只做受限操作，禁止执行任意代码；
4. 在 `src/stores/chat.ts` 中确认注册顺序（白名单在 store 初始化时装配）。

## 编码约定

- 组件只通过 store / service 访问模型能力，禁止直接实例化 Adapter；
- 耗时计算放在 Worker，图片压缩使用 OffscreenCanvas；
- 所有用户可见的硬件指标必须标注「实际读取」或「估算值」；
- Markdown 渲染必须经过 `renderMarkdown()`（DOMPurify）；
- IndexedDB 访问统一走 `storageService`。

## 测试策略

- `tests/` 覆盖纯函数与核心调度逻辑（文本分块、余弦相似度、TaskScheduler、ToolRegistry）；
- 视觉 / LLM 端到端能力依赖浏览器与模型下载，通过页面手工验证；
- CI 执行 `typecheck → test → build`。

## 常见问题

**Q: 页面提示不支持 WebGPU？**
A: 检查浏览器版本与系统 GPU 驱动；确认使用 https 或 localhost 安全上下文。应用会自动降级 WASM。

**Q: 模型下载很慢或失败？**
A: 模型来自公开模型仓库，受网络影响；已下载部分由浏览器缓存，重试通常可续传。可在 Settings 清理模型缓存后重试。

**Q: 多线程 WASM 不可用？**
A: 需要跨源隔离。开发环境已在 `vite.config.ts` 配置 COOP/COEP；生产环境需在托管平台配置响应头，见 [deployment.md](./deployment.md)。

**Q: LLM 加载失败？**
A: WebLLM 需要 WebGPU 与足够显存/内存，建议先用 SmolLM2 360M 验证流程，再尝试更大模型。
