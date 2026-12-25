# EdgeAI Studio

> 基于 WebGPU 的浏览器端 AI 推理与应用平台 —— 视觉识别、本地大模型对话、RAG 知识库问答，全部在浏览器本地完成。

[![CI](https://github.com/wh-kerwin/EdgeAI-Studio/actions/workflows/ci.yml/badge.svg)](../../actions)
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
- **Knowledge Base（RAG）**：TXT / Markdown / PDF 解析、段落级分块（overlap）、本地 Embedding、IndexedDB 向量存储、余弦检索、带引用的回答。
- **Performance**：推理耗时趋势、成功率、P95、WebGPU vs WASM 对比测试（同模型同输入）、JSON 报告导出。
- **Settings**：主题、默认后端、摄像头采样间隔、工具调用开关、模型缓存清理、业务数据清理、PWA 安装。
- **工程能力**：TypeScript 严格模式、Vite 代码分割、Comlink Worker RPC、IndexedDB 持久化、PWA 静态资源离线、GitHub Actions CI。

## 快速开始

```bash
npm install
npm run dev
```

打开 http://localhost:5173，在 **Model Hub** 选择模型点击加载（首次会下载权重），然后即可使用视觉与对话功能。

> 建议：首次使用选择小体积模型（SmolLM2 360M、ViT q8）验证流程，再尝试更大模型。

## 技术栈

| 领域 | 选型 |
| --- | --- |
| 框架 | Vue 3.5 + TypeScript（strict）+ Vite |
| 状态管理 | Pinia（5 个领域 store） |
| UI | Arco Design Vue（深/浅主题） |
| 视觉 / 向量推理 | Transformers.js 3（WebGPU / WASM）、ONNX Runtime Web |
| 本地 LLM | WebLLM（MLC） |
| Worker 通信 | Comlink（RPC + 进度回调） |
| 存储 | IndexedDB（idb）+ Cache Storage |
| 图表 | ECharts |
| 文档解析 | pdf.js |
| PWA | 自定义 Service Worker + manifest |

## 架构概览

```text
Vue 组件 → Pinia → Services
                    ├─ WorkerService（Comlink）→ Worker → ModelManager → RuntimeAdapter → WebGPU/WASM
                    ├─ ChatService（主线程 WebLLM 引擎）
                    ├─ RagService（解析 → 分块 → Embedding → 检索）
                    └─ StorageService（IndexedDB）
```

- `RuntimeAdapter` 统一推理适配层：`TransformersAdapter`、`OnnxRuntimeAdapter`、`WebLLMAdapter`；
- `ModelManager` 负责生命周期（NOT_LOADED → DOWNLOADING → LOADING → READY → RUNNING → UNLOADING）与单模型驻留；
- `TaskScheduler` 单并发调度、取消、耗时统计；
- `ToolRegistry` 白名单工具 + 参数校验。

详见 [docs/architecture.md](./docs/architecture.md)。

## 目录结构

```text
├── src/
│   ├── core/              # AI Core（不依赖 Vue，可独立为 SDK）
│   │   ├── runtime/       # RuntimeAdapter / Transformers / ONNX / WebLLM
│   │   ├── model-manager/  # ModelManager + 模型目录
│   │   ├── scheduler/     # TaskScheduler
│   │   └── registry/      # ToolRegistry
│   ├── workers/           # vision / embedding Worker
│   ├── services/          # worker / model / chat / rag / storage / env / performance
│   ├── stores/            # app / model / chat / knowledge / performance
│   ├── views/             # Dashboard / ModelHub / Vision / LLM / Knowledge / Performance / Settings
│   ├── components/        # common / model / inference / charts
│   ├── layouts/           # MainLayout（侧边导航 + 顶栏）
│   ├── router/、types/、utils/
├── tests/                 # Vitest 单元测试
├── docs/                  # 架构 / 开发 / 部署 / 性能文档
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
