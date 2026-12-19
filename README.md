# 一键抠图

一个一键抠图工具。前端将图片发送到本项目的 FastAPI 后端，由 ONNX 模型处理并返回透明 PNG；图片只在内存中处理，不写入磁盘，也不依赖付费第三方 API。

## 使用方法

需要 Python 3.12+ 和 Node.js。首次在本机运行：

```bash
npm install
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\\Scripts\\activate
pip install -r requirements.txt
python server.py
```

另开一个终端运行 `npm run dev`，打开 Vite 显示的本地地址。后端启动时会预加载模型，图片在服务端处理。每次请求结束后会释放 ONNX 推理会话以防止内存累积；后续请求会按需重新创建会话。

## 构建静态站点

```bash
npm run build
```

运行 `python server.py` 会在 `dist/` 存在时同时提供前端页面和 `/api/remove-background` 接口。部署到公网时，需要将前端和后端一起部署；这不是纯静态站点，图片会发送到你部署的后端。

模型数据来自 `@imgly/background-removal-data@1.4.5`，采用 AGPL-3.0 许可，完整许可文本见 `public/background-removal-data/LICENSE.md`。后端推理架构参考了 [midcodehub/miaoCut](https://github.com/midcodehub/miaoCut) 的 MIT 开源项目。
