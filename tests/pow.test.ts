import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { leadingZeroBits as serverBits } from '../server/auth.ts'
import { leadingZeroBits, sha256, solveChallenge } from '../src/lib/pow.ts'

const hex = (words: Uint32Array) => [...words].map((w) => w.toString(16).padStart(8, '0')).join('')

test('浏览器里的 SHA-256 和 Node 的结果一致', () => {
  // 长度覆盖一块、刚好跨块、多块
  for (const text of ['', 'abc', 'a'.repeat(55), 'a'.repeat(56), 'a'.repeat(64), 'salt_-AZ09:1234567', 'x'.repeat(200)]) {
    assert.equal(hex(sha256(text)), createHash('sha256').update(text).digest('hex'), `长度 ${text.length}`)
  }
})

test('浏览器解出的答案，服务器的算法也认', async () => {
  const salt = 'Zk3_test-salt'
  const nonce = await solveChallenge(salt, 12)
  assert.ok(leadingZeroBits(sha256(`${salt}:${nonce}`)) >= 12)
  assert.ok(serverBits(createHash('sha256').update(`${salt}:${nonce}`).digest()) >= 12)
})
