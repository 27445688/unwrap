import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

/**
 * 读取服务器的主密钥；第一次运行时生成。
 * 它和数据库分开放：只拿到数据库备份的人，读不出胶囊里的内容。
 */
export function loadSecret(path: string): Buffer {
  if (existsSync(path)) {
    const key = Buffer.from(readFileSync(path, 'utf8').trim(), 'base64')
    if (key.length !== 32) throw new Error(`密钥文件 ${path} 已损坏`)
    return key
  }
  const key = randomBytes(32)
  writeFileSync(path, key.toString('base64') + '\n', { mode: 0o600 })
  return key
}

/** 从主密钥派生出用途单一的子密钥 */
export const subkey = (secret: Buffer, purpose: string) => createHmac('sha256', secret).update(purpose).digest()

/** 加密一段文字（AES-256-GCM），结果可以直接存进数据库 */
export function seal(key: Buffer, text: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final(), cipher.getAuthTag()])
  return `v1.${iv.toString('base64url')}.${data.toString('base64url')}`
}

export function unseal(key: Buffer, sealed: string): string {
  const [version, iv, data] = sealed.split('.')
  if (version !== 'v1' || !iv || !data) throw new Error('密文格式不对')
  const bytes = Buffer.from(data, 'base64url')
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'))
  decipher.setAuthTag(bytes.subarray(bytes.length - 16))
  return Buffer.concat([decipher.update(bytes.subarray(0, bytes.length - 16)), decipher.final()]).toString('utf8')
}
