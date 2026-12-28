import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { MirrorPace } from '../src/scene3d/mirror.ts'

/** 绕着湖心转的镜头：转到 angle，窗口的宽高比是 aspect */
function view(angle: number, aspect = 1.6): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(40, aspect, 0.5, 900)
  camera.position.set(Math.sin(angle) * 130, 21, Math.cos(angle) * 130)
  camera.lookAt(0, 20, 0)
  camera.updateMatrixWorld()
  return camera
}

test('第一帧要画倒影，之后镜头不动或者慢慢绕，隔一帧画一次', () => {
  const pace = new MirrorPace()
  const still = Array.from({ length: 6 }, () => pace.due(view(0)))
  assert.deepEqual(still, [true, false, true, false, true, false])
  // 没人碰的时候镜头自己绕，一秒转 0.014 弧度
  const drifting = Array.from({ length: 6 }, (_, i) => pace.due(view((i * 0.014) / 60)))
  assert.deepEqual(drifting, [true, false, true, false, true, false])
})

test('镜头一下子转过一大截，当帧就重画', () => {
  const pace = new MirrorPace()
  assert.equal(pace.due(view(0)), true)
  assert.equal(pace.due(view(0.5)), true)
  // 转完停下来，又回到隔一帧一次
  assert.equal(pace.due(view(0.5)), false)
})

test('窗口变了大小、视角变了，不管轮到哪一帧都重画', () => {
  // 画面静止时改窗口大小只画两三帧，最后一帧会一直留在屏幕上：不论之前画过奇数帧还是偶数帧，倒影都得是照最后的取景画的
  for (const earlier of [1, 2, 3, 4]) {
    const pace = new MirrorPace()
    for (let i = 0; i < earlier; i++) pace.due(view(0, 1.6))
    let mirrored = 1.6
    for (const aspect of [1, 0.8]) if (pace.due(view(0, aspect))) mirrored = aspect
    assert.equal(mirrored, 0.8, `改大小之前画过 ${earlier} 帧`)
  }
})
