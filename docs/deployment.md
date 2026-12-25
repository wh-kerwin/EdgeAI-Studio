# 部署指南

## 构建

```bash
npm install
npm run build      # vue-tsc --noEmit && vite build
```

产物在 `dist/`，为纯静态站点，可部署到任意静态托管。

## 跨源隔离（推荐）

多线程 WASM 需要 SharedArrayBuffer，要求跨源隔离。静态托管需返回：

```text
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

未配置时应用仍可运行，但多线程 WASM 能力显示为不可用，视觉推理退化为单线程 WASM / WebGPU。

## 部署方式

### GitHub Pages

1. 在仓库 Settings → Pages 选择 GitHub Actions；
2. 使用官方 `actions/upload-pages-artifact` / `actions/deploy-pages` 工作流上传 `dist`；
3. 注意：GitHub Pages 自定义响应头能力有限，无法保证 COOP/COEP，多线程 WASM 可能不可用，属于平台限制。

### Vercel / Netlify

构建命令 `npm run build`，输出目录 `dist`；响应头通过平台配置文件添加：

```json
{
  "headers": [
    {
      "source": "/(.*)",
      "headers": [
        { "key": "Cross-Origin-Opener-Policy", "value": "same-origin" },
        { "key": "Cross-Origin-Embedder-Policy", "value": "require-corp" }
      ]
    }
  ]
}
```

### 自建静态服务器（Nginx）

```nginx
server {
  listen 443 ssl http2;
  server_name example.com;
  root /var/www/edge-ai-studio/dist;
  index index.html;

  add_header Cross-Origin-Opener-Policy "same-origin" always;
  add_header Cross-Origin-Embedder-Policy "require-corp" always;

  location / {
    try_files $uri $uri/ /index.html;
  }

  # 大文件与哈希资源长缓存
  location /assets/ {
    expires 1y;
    add_header Cache-Control "public, immutable";
  }
}
```

## PWA

- `public/manifest.webmanifest` 声明应用信息与图标；
- `public/sw.js` 缓存静态资源（`dist` 部署后生效，仅生产环境注册）；
- 离线能力分层：
  1. 页面静态资源缓存（已实现）；
  2. 模型缓存持久化（Transformers.js / WebLLM 使用 Cache Storage，已支持）；
  3. 离线运行已下载模型（依赖上一步，已支持）；
  4. 离线读取本地知识库（IndexedDB，已支持）。

注意：PWA 离线能力 ≠ 所有模型均可离线使用，首次下载必须联网。

## 模型与缓存

- 模型权重由 Transformers.js / ONNX Runtime Web / WebLLM 各自缓存到 Cache Storage，不在业务表中复制；
- ONNX Runtime 的 wasm 运行时文件由 CDN 提供（`onnxruntime-web@1`），离线环境需提前缓存该资源；
- Settings → 清理模型缓存 只删除模型相关 Cache Storage，不动业务数据。

## 环境变量与隐私

本项目不需要任何 API Key；不依赖云端推理服务。部署时请确认：

- 使用 HTTPS（WebGPU、摄像头、Service Worker 均要求安全上下文）；
- 不代理用户图片 / 文档到服务端；
- 若接入自有统计，需在设置页说明收集范围。
