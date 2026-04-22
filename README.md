# Web AI Assistant（AI 浏览器助手）

基于 LLM 的 Chrome 扩展，提供网页翻译、内容汇总、AI 对话等功能。支持多种模型供应商（Qwen、OpenAI、DeepSeek、Moonshot 等）。

## 已实现功能

- **网页翻译**：一键翻译英文网页为中文，支持翻译缓存和悬浮查看原文
- **整理成文章**：提取当前网页的正文，调用 LLM 生成结构清晰的中文 Markdown 文章，在新标签页中预览、复制或下载

## 规划中功能

- 网页内容汇总
- AI 对话

## 安装

1. 打开 Chrome，访问 `chrome://extensions/`
2. 右上角开启「开发者模式」
3. 点击「加载已解压的扩展程序」
4. 选择本项目的 `extension/` 目录

## 配置

安装后点击扩展图标 → 设置：

- **模型供应商**：选择预设（Qwen、OpenAI、DeepSeek、Moonshot）或自定义
- **API Base URL**：自动根据供应商填充，也可手动修改
- **API Key**：对应供应商的 API 密钥
- **模型名称**：如 `qwen-plus`、`gpt-4o-mini`、`deepseek-chat`
- **缓存有效期**：缓存保留天数，默认 7 天

## 架构

扩展采用模块化架构，各功能通过消息路由协作：

- **Background（消息路由中心）**：Service Worker 按 `msg.type` 分发请求到对应功能模块
- **Content Script（页面操作入口）**：注入目标页面，按消息类型调用对应功能
- **Popup（功能面板）**：用户操作入口，触发各功能
- **Options（全局设置）**：LLM API 配置为全局共享，所有功能模块共用
- **Shared（共享模块）**：缓存等通用能力，供各模块复用

新增功能时，只需：在 Background 和 Content Script 的消息路由中添加新的 `msg.type` 分支，并实现对应的功能类。

## 项目结构

```
extension/
├── manifest.json              # Chrome 扩展配置
├── shared/
│   ├── cache-store.js         # CacheStore - 通用缓存管理
│   └── llm-api.js             # LlmApi - OpenAI 兼容端点构建（公共 LLM 工具）
├── background/
│   └── service-worker.js      # 消息路由 + TranslateService / ArticleService
├── content/
│   ├── content.js             # 消息路由 + SegmentExtractor / TranslationOverlay / PageTranslator
│   └── tooltip.css            # 悬浮原文提示样式
├── articleComposer/
│   ├── content-collector.js   # ContentCollector - 网页正文采集与 Markdown 初稿生成
│   ├── article-service.js     # ArticleService - 调用 LLM 整理成 Markdown 文章
│   ├── article-viewer.html    # 整理结果展示页
│   └── article-viewer.js      # MarkdownRenderer / ArticleViewer - 预览与复制/下载
├── popup/
│   ├── popup.html             # 功能面板页面
│   └── popup.js               # PopupController - 功能入口与状态展示
├── options/
│   ├── options.html           # 全局设置页面
│   └── options.js             # OptionsController - API 配置与缓存管理
└── icons/                     # 扩展图标
```
