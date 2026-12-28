import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { extname, join, normalize, sep } from 'node:path'
import { pipeline } from 'node:stream/promises'

/** 会把 message 原样返回给用户的错误 */
export class HttpError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export interface Ctx {
  req: IncomingMessage
  res: ServerResponse
  url: URL
  /** 路径里的 :参数 */
  params: Record<string, string>
  ip: string
  /** 请求体（JSON 对象）；没有请求体时是空对象 */
  body: Record<string, unknown>
}

export type Handler = (ctx: Ctx) => unknown | Promise<unknown>

interface Route {
  method: string
  parts: string[]
  handler: Handler
}

const decode = (part: string): string | null => {
  try {
    return decodeURIComponent(part)
  } catch {
    return null
  }
}

export class Router {
  private routes: Route[] = []

  add(method: string, path: string, handler: Handler) {
    this.routes.push({ method, parts: path.split('/'), handler })
  }

  /** 找不到返回 null；路径对但方法不对返回 'method' */
  match(method: string, path: string): { handler: Handler; params: Record<string, string> } | 'method' | null {
    const parts = path.split('/')
    let wrongMethod = false
    for (const route of this.routes) {
      if (route.parts.length !== parts.length) continue
      const params: Record<string, string> = {}
      const hit = route.parts.every((part, i) => {
        if (!part.startsWith(':')) return part === parts[i]
        const value = decode(parts[i])
        if (!value) return false
        params[part.slice(1)] = value
        return true
      })
      if (!hit) continue
      if (route.method === method) return { handler: route.handler, params }
      wrongMethod = true
    }
    return wrongMethod ? 'method' : null
  }
}

const MAX_BODY = 200 * 1024

export async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += (chunk as Buffer).length
    if (size > MAX_BODY) throw new HttpError(413, '内容太长了')
    chunks.push(chunk as Buffer)
  }
  if (!size) return {}
  try {
    const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Record<string, unknown>
  } catch {
    // 落到下面统一报错
  }
  throw new HttpError(400, '请求格式不对')
}

export function sendJson(res: ServerResponse, status: number, data: unknown) {
  const body = JSON.stringify(data)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  })
  res.end(body)
}

export function readCookie(req: IncomingMessage, name: string): string | null {
  for (const pair of (req.headers.cookie ?? '').split(';')) {
    const at = pair.indexOf('=')
    if (at > 0 && pair.slice(0, at).trim() === name) return pair.slice(at + 1).trim()
  }
  return null
}

export function setCookie(res: ServerResponse, name: string, value: string, maxAgeSeconds: number, secure: boolean) {
  res.setHeader(
    'Set-Cookie',
    `${name}=${value}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`,
  )
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.mp3': 'audio/mpeg',
  '.png': 'image/png',
  '.json': 'application/json',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
}

/** 发送构建好的前端文件；不是文件的路径一律回到 index.html（单页应用） */
export async function sendStatic(res: ServerResponse, root: string, path: string, method: string) {
  const safe = normalize(join(root, decode(path) ?? ''))
  let file = safe.startsWith(root + sep) ? safe : join(root, 'index.html')
  let info = await stat(file).catch(() => null)
  if (!info?.isFile()) {
    file = join(root, 'index.html')
    info = await stat(file).catch(() => null)
    if (!info) throw new HttpError(404, '页面不存在（前端还没有构建）')
  }
  const html = file.endsWith('index.html')
  res.writeHead(200, {
    'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
    'Content-Length': info.size,
    // 带哈希的资源文件名永远不变，可以长期缓存；页面本身每次都要重新确认
    'Cache-Control': html ? 'no-cache' : file.includes(`${sep}assets${sep}`) ? 'public, max-age=31536000, immutable' : 'public, max-age=3600',
    ...(html
      ? {
          'Content-Security-Policy':
            "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
        }
      : {}),
  })
  if (method === 'HEAD') res.end()
  // 不能直接 pipe：对方中途断开时文件不会跟着关，每断一次漏一个句柄；读文件出错也没人接住，整个进程会退出
  else await pipeline(createReadStream(file), res)
}
