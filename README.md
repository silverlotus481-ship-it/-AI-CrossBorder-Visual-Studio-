# 跨境电商 AI 视觉工坊（CrossBorder Visual Studio）

面向跨境电商团队的一体化商品视觉出图系统，直连已部署的 [`basketikun/chatgpt2api`](https://github.com/basketikun/chatgpt2api)（兼容 `gpt-image-2.6` / `gpt-image-2` / `auto` 等 OpenAI 协议生图与改图接口）。

上传产品一张或多张白底图（支持 PNG / JPG / WebP / AVIF 自动无损转码）+ 产品卖点与尺寸参数，一键策划并批量生成可用于 Amazon / Shopify / TikTok Shop / Shopee 等平台的多语言、强差异化场景图、卖点介绍图、尺寸规格图、工艺细节图与 A+ 横幅，并提供瀑布流审图、一键重绘、版本对比与双模式局部精修功能。

---

## 核心功能

1. **多图白底参考与自动转码**
   - 按商品 SKU 建立独立项目，本地 SQLite 持久化历史项目、参考图与全部生成版本。
   - 支持拖拽上传多张白底图并标注视角（正面主图、侧面、背面、细节、配件）；内置 `sharp` 自动将 Amazon 等平台下载的 **AVIF / WebP / HEIC** 无损转为标准 PNG，杜绝 `image: unknown format` 报错。
   - 支持目标平台、多语言出图（EN / 中文 / JA / DE / ES / FR）、视觉风格、核心卖点与精准尺寸配置。

2. **反同质化跨色系策划引擎 + 分批并行 AI 策划**
   - 内置 **「强差异化 · 跨色系跨风格」** 与 **「统一品牌色调」** 双模式：涵盖深色撞色空间、真实家庭/宠物互动、90° 垂直俯拍、Before/After 杂乱变整洁对比、OURS vs OTHERS 痛点实测、圆形放大镜结构拆解、真人+电视比例对照、三步安装指南、暗调聚光灯工艺特写、三空间撞色 A+ 等近 20 种互不重复的电商视觉版式。
   - 大批量出图自动分批并行调用 AI 策划（每组最多 4 张），同一项目续生新图自动避开已有构图。
   - 后台并发限流队列（默认并发 2，可在页面调节），防号池限流。

3. **自适应瀑布流画廊 + 一键重绘 + ZIP 导出**
   - 真实平衡瀑布流展示 `1:1` / `3:4` / `4:3` / `16:9` 混合比例成图，支持按类型与「已选上架 ⭐」筛选。
   - 支持卡片内多版本切换（`v1 / v2 / v3`）、一键重绘、大图预览、提示词查看、单张下载与 **一键打包 ZIP**。

4. **双模式局部调整工作室**
   - **文字建议改图**：中英文自然语言描述局部调整，自动锁定原始白底图产品一致性。
   - **画笔涂抹局部重绘（Mask）**：HTML5 Canvas 画笔/橡皮擦涂抹局部区域，自动生成透明通道 Mask + 区域坐标提示提交 `/v1/images/edits` 精准重绘，并支持修改前后分屏对比。

---

## 快速部署

### 方式一：Docker 一键部署（推荐团队共用 / 跨电脑部署）

```bash
docker compose up -d --build
```

- 默认监听 `3001` 端口，数据与图片持久化保存在 `./data` 目录。
- 内置国内镜像源加速构建（`registry.npmmirror.com`）。

### 方式二：Node.js 本地运行（需 Node.js >= 22.13，推荐 Node 24）

```bash
npm install --registry=https://registry.npmmirror.com
npm run build
npm start
```

开发模式运行：`npm run dev`（前端 `http://localhost:5173`，后端 `http://localhost:3001`）。

---

## 对接 chatgpt2api 与安全说明

1. 启动后访问 `http://localhost:3001`（局域网其他电脑访问 `http://<部署机IP>:3001`）。
2. 点击页面右上角 **「API 配置」**：
   - **Base URL**：本机填 `http://localhost:3000`；Docker 同机部署填 `http://host.docker.internal:3000`；跨机器填对应 IP。
   - **API Key**：从你的 `chatgpt2api` 后台 `/keys` 页面复制一个已启用的密钥粘贴即可。
   - 点击 **「测试服务连接并拉取模型」** → **「保存配置」**。
3. **密钥安全**：所有 `.env`、证书私钥以及包含本地配置与图片的 `data/` 目录均已写入 `.gitignore`，切勿手动强制提交敏感文件到公开仓库。
