import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    tailwindcss(),
  ],
  server: {
    // 开发时接口请求转给本机的后端（npm run dev 会一起启动它）
    proxy: { '/api': { target: 'http://127.0.0.1:8787', xfwd: true } },
  },
  build: {
    // three.js 自己就有近 600 KB，它是按需加载的独立分块，不算首屏
    chunkSizeWarningLimit: 700,
  },
})
