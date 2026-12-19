# 青藤学情 AI (qingteng-ai)

面向独立老师与小工作室的课后学情反馈与错题整理工具：拍照/录入错题，AI 生成错因诊断、变式题与家长反馈长图；含晚托伴学核销日报、英语作文精批与高频词默写单、学生/班级/课时管理。

线上演示：https://xueqing.haozhujiao.com/

## 技术栈

- 前端：React 19 + TypeScript + Vite + Tailwind CSS
- 后端：Node.js（`server/`，无框架依赖），激活码与工作区数据存本地文件
- AI：兼容 OpenAI 协议的模型端点（通义千问 Qwen-VL / GPT / Gemini 等，见 `.env.example`）

## 本地运行

```bash
npm install
cp .env.example .env   # 填入 OPENAI_API_KEY 与自定义 ADMIN_SECRET
npm run build          # 构建前端到 dist/
npm start              # 启动服务（默认端口见 .env 的 PORT）
```

开发模式（前端热更新）：

```bash
npm run dev
```

Docker 部署：

```bash
cp .env.example .env
docker compose up -d --build
```

生成激活码：

```bash
npm run gen-codes -- <trial|pro|studio|pack> [数量] [备注]
```

## 配置

所有配置走环境变量，见 `.env.example`（端口、免费体验次数、管理员发码密钥、模型 API、客服联系方式等）。未配置模型 API 时进入本地样例演示模式。

## License

MIT，见 [LICENSE](LICENSE)。
