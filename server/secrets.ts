import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

/**
 * 读取服务器的主密钥；第一次运行时生成。
 * 它和数据库分开放：只拿到数据库备份的人，读不出胶囊里的内容。
 *
 * sealed 是数据库里现成的一段胶囊密文，还没有胶囊就不传。有胶囊却找不到密钥、或者密钥打不开它，就不启动：
 * 换一把密钥照常跑下去，旧胶囊全都打不开，新胶囊又封在另一把密钥下，以后找回原来的密钥也救不全
 */
export function loadSecret(path: string, sealed?: string): Buffer {
  if (!existsSync(path)) {
    if (sealed) throw new Error(`找不到密钥文件 ${path}，可是数据库里已经有胶囊了。把原来的 secret.key 放回去再启动`)
    const key = randomBytes(32)
    writeFileSync(path, key.toString('base64') + '\n', { mode: 0o600 })
    return key
  }
  const key = Buffer.from(readFileSync(path, 'utf8').trim(), 'base64')
  if (key.length !== 32) throw new Error(`密钥文件 ${path} 已损坏`)
  if (sealed) {
    try {
      unseal(capsuleKeyOf(key), sealed)
    } catch {
      throw new Error(`密钥文件 ${path} 打不开数据库里的胶囊，它们不是一套。换回原来的 secret.key 再启动`)
    }
  }
  return key
}

/** 从主密钥派生出用途单一的子密钥 */
export const subkey = (secret: Buffer, purpose: string) => createHmac('sha256', secret).update(purpose).digest()

/** 封胶囊（和胶囊下面的评论）用的子密钥 */
export const capsuleKeyOf = (secret: Buffer) => subkey(secret, 'capsule')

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
