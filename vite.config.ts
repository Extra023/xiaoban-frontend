import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      // HAPIC 本地语音服务（语音组仓库 ShenSetius/HAPIC，`npm run voice:local`，默认 4173 端口）。
      // HAPIC 强制校验 Host=127.0.0.1:端口 且 Origin 同源，代理需改写这两个头；
      // 前端统一以 /hapic/* 访问，代理重写为 /api/*。
      '/hapic': {
        target: 'http://127.0.0.1:4173',
        changeOrigin: true,
        headers: { Origin: 'http://127.0.0.1:4173' },
        rewrite: (p) => p.replace(/^\/hapic/, '/api'),
      },
      // KWS 唤醒词资源（client.js / 模型 / worker）：bundle 内部使用 /api/voice/kws/* 绝对路径，
      // 不经 /hapic 前缀，单独直通代理（本应用自身不使用 /api 前缀，无冲突）。
      '/api/voice/kws': {
        target: 'http://127.0.0.1:4173',
        changeOrigin: true,
        headers: { Origin: 'http://127.0.0.1:4173' },
      },
      // DeepSeek 大模型（开发工具的音乐语义分析用，避免浏览器跨域）
      '/llm': {
        target: 'https://api.deepseek.com',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/llm/, ''),
      },
    },
  },
})
