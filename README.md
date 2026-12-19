# 一键抠图

一个纯浏览器运行的背景移除工具：图片不会上传到服务器，处理和导出都在本地完成。模型和运行时文件也由本站点提供，不依赖外部模型 CDN。

## 使用方法

```bash
npm install
npm run dev
```

打开终端显示的本地地址，上传或拖入一张图片，点击「开始抠图」。

## 构建静态站点

```bash
npm run build
```

构建产物位于 `dist/`，可部署到 GitHub Pages、Netlify 或任意静态站点。

首次使用需要下载约 57 MB 的本地模型和运行时资源；下载后浏览器会缓存，后续使用无需重复下载。模型资源来自 `@imgly/background-removal-data@1.4.5`，采用 AGPL-3.0 许可，完整许可文本见 `public/background-removal-data/LICENSE.md`。
