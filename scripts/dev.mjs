// 开发时同时启动后端（改了代码自动重启）和 Vite。任何一个退出，另一个也跟着停。
import { spawn } from 'node:child_process'

const run = (command, args) => spawn(command, args, { stdio: 'inherit', env: process.env })
const children = [run('node', ['--watch', 'server/index.ts']), run('npx', ['vite', ...process.argv.slice(2)])]

const stop = () => children.forEach((child) => child.kill())
children.forEach((child) => child.on('exit', stop))
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
