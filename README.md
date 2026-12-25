# EdgeAI Studio

> 基于 WebGPU 的浏览器端 AI 推理与应用平台 —— 视觉识别、本地大模型对话、RAG 知识库问答，全部在浏览器本地完成。

[![CI](https://github.com/wh-kerwin/edge-ai-studio/actions/workflows/ci.yml/badge.svg)](../../actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-4080ff.svg)](./LICENSE)

---

## 项目简介

EdgeAI Studio 是一个面向开发者与普通用户的浏览器端 AI 工作平台。它让浏览器不只承担 UI 展示，还承担模型加载、推理与数据处理：

- 图片不会上传到服务器，所有推理在本地完成；
- 模型权重下载后缓存到浏览器 Cache Storage，可离线复用；
- 支持 WebGPU 加速，并在不兼容时自动降级到 WASM；
- 视觉模型与 Embedding 在 Web Worker 中运行，不阻塞 UI 主线程。

平台由两个子系统组成：

| 子系统 | 能力 |
| --- | --- |
| Edge AI Runtime | 模型加载/卸载、图片分类、目标检测、摄像头实时识别、WebGPU/WASM 切换、性能监控 |
| AI Application Studio | 本地 LLM 流式对话、文档解析、Embedding、RAG 知识库、工具调用 |

## 已实现功能

- **Dashboard**：运行环境检测（WebGPU / WASM / SIMD / 跨源隔离）、GPU 适配器信息（标注为估算值）、模型与缓存概况、推理耗时趋势。
- **Model Hub**：模型目录、分类筛选、加载/卸载、WebGPU / WASM 后端切换、下载进度、运行状态与缓存信息。
- **Vision AI**：图片分类、目标检测（检测框绘制 + 阈值过滤 + 结果统计）、摄像头实时识别（按需采样、FPS 与耗时展示、离开页面自动释放摄像头）。
- **Local LLM**：WebLLM 模型下载与加载进度、多会话管理、Markdown 渲染、流式输出、中断、重新生成、清空上下文。
- **Knowledge Base**：TXT / Markdown / PDF 解析（pdf.js）、文本清洗与分块、Transformers.js Embedding、IndexedDB 向量存储、余弦相似度检索、引用来源展示。
- **Performance**：推理日志（IndexedDB，最近 100 条展示 / 500 条持久化）、成功率与 P95 指标、后端对比测试（同模型同输入）、报告导出。
- **Settings**：主题与后端偏好、模型缓存清理、本地数据清理、PWA 安装、Service Worker 状态。

## 技术栈

| 技术 | 用途 |
| --- | --- |
| Vue 3 + TypeScript + Vite | 前端工程 |
| Pinia + Vue Router | 状态与路由 |
| Arco Design Vue | UI 组件 |
| ECharts | 性能图表 |
| ONNX Runtime Web | ONNX 模型推理（WebGPU / WASM） |
| Transformers.js | 视觉分类、目标检测、Embedding |
| WebLLM | 浏览器端 LLM |
| Web Worker + Comlink | 推理任务隔离与通信 |
| IndexedDB（idb） | 结构化数据持久化 |
| pdf.js | PDF 文本提取 |
| PWA（manifest + Service Worker） | 离线访问 |

## 快速开始

环境要求：Node.js >= 20.19，现代浏览器（推荐 Chrome / Edge 113+）。

```bash
npm install
npm run dev        # 开发模式
npm run build      # 类型检查 + 生产构建
npm run preview    # 预览构建产物
npm run test       # 单元测试（Vitest）
npm run typecheck  # 仅类型检查
```

首次使用说明：

1. 打开 Dashboard 确认 WebGPU 检测结果；
2. 在 Model Hub 加载一个视觉模型（首次需联网下载，之后走浏览器缓存）；
3. 到「图片分类 / 目标检测」上传图片，查看识别结果、耗时与后端；
4. 在「Local LLM」下载并加载小模型，即可离线对话；
5. 在「Knowledge Base」上传文档后，对话时勾选「知识库问答（RAG）」。

> 说明：模型首次下载需要网络；PWA 的离线能力不等于所有模型都可离线使用。

## 架构概览

```text
Vue 组件 (UI/交互)
      │
   Pinia (必要业务状态)
      │
Services（model / vision / chat / rag / storage / performance）
      │
   WorkerService (Comlink RPC)
      │
Web Worker ── ModelManager ── RuntimeAdapter
                 │                 ├── TransformersAdapter
                 │                 ├── OnnxRuntimeAdapter
                 │                 └── WebLLMAdapter（主线程）
                 │
        WebGPU / WASM / Cache Storage / IndexedDB
```

核心设计原则：

- Vue 只负责 UI 与交互，不直接持有模型实例；
- 视觉与向量推理在 Worker 中执行，UI 主线程保持流畅；
- 统一 `RuntimeAdapter` 抽象模型的加载、推理、卸载；
- `TaskScheduler` 串行调度推理任务，避免显存/内存竞争；
- 单 Worker 内同一时刻只驻留一个模型，切换前先释放；
- 环境检测严格区分「真实读取」与「估算值」。

更详细的内容见 [docs/architecture.md](./docs/architecture.md)。

## 内置模型目录

| 模型 | 类型 | 引擎 | 说明 |
| --- | --- | --- | --- |
| ViT Base (224) | 视觉分类 | Transformers.js | 通用图片分类，WebGPU/WASM 对比基准 |
| ViT Base (ONNX Runtime) | 视觉分类 | ONNX Runtime Web | 验证统一适配层与后端切换 |
| DETR ResNet-50 | 目标检测 | Transformers.js | COCO 91 类，输出检测框 |
| All MiniLM L6 v2 | Embedding | Transformers.js | RAG 向量化 |
| SmolLM2 360M | LLM | WebLLM | 轻量对话 |
| Qwen2.5 0.5B | LLM | WebLLM | 中文对话效果较好 |
| Llama 3.2 1B | LLM | WebLLM | 效果更好，资源需求更高 |

模型均来自公开模型仓库，按需下载并缓存；体积为估算值，实际以首次下载为准。

## 项目结构

```text
edge-ai-studio/
├── public/               # manifest、Service Worker、图标
├── src/
│   ├── core/             # AI Core（与 Vue 解耦）
│   │   ├── runtime/      # RuntimeAdapter / Transformers / ONNX / WebLLM 适配器
│   │   ├── model-manager/# ModelManager + 模型目录
│   │   ├── scheduler/    # TaskScheduler
│   │   └── registry/     # ToolRegistry（工具白名单）
│   ├── workers/          # vision.worker.ts / embedding.worker.ts
│   ├── services/         # worker / model / chat / rag / storage / env / performance / tools
│   ├── stores/           # Pinia stores
│   ├── views/            # dashboard / model-hub / vision / llm / knowledge / performance / settings
│   ├── components/       # common / model / inference / charts
│   ├── layouts/          # MainLayout
│   ├── router/、utils/、types/
├── tests/                # Vitest 单元测试
├── docs/                 # 架构 / 开发 / 部署 / 性能文档
└── vite.config.ts
```

## 性能与可复现测试

- 推理耗时、成功率、P95 等指标记录在 `inference_logs`（IndexedDB）；
- 「Performance → 后端对比测试」使用**同一模型 + 同一输入**在 WebGPU 与 WASM 下各跑 N 次，输出平均/最小/最大耗时；
- 报告可导出为 JSON，包含 UA、跨源隔离状态与原始日志；
- 注意：不同硬件、浏览器、模型版本下的结果不可直接比较，引用数据必须注明测试条件。

## 部署

```bash
npm run build
```

将 `dist/` 部署到任意静态托管即可。为了让多线程 WASM 生效，需要返回跨源隔离响应头：

```text
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

详见 [docs/deployment.md](./docs/deployment.md)。

## 安全与隐私

- 默认本地推理，不上传用户图片、文档与对话内容；
- 模型来源固定为公开模型仓库，不在业务表中复制权重；
- 工具调用采用白名单注册 + 参数校验，不执行任意代码（计算工具仅允许数字与四则运算符）；
- 文档大小限制 20MB；Markdown 输出经 DOMPurify 消毒。

## 开发计划

- [x] P0：工程基础、ModelManager、Worker 通信、图片分类/检测、WebGPU/WASM、本地 LLM 对话、性能监控
- [x] P1：摄像头实时识别、模型缓存与切换、PDF 解析、Embedding、RAG 知识库
- [x] P1 补充：PWA 静态资源离线、设置与缓存管理
- [ ] P2：原生 Function Calling（当前为可审计的提示词协议 + 白名单工具执行）、多模型并发调度、AI 工作流、独立 npm SDK

## License

MIT © 2026 wh-kerwin
