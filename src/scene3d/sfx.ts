import * as THREE from 'three'
import { playSound, type SoundName } from '../lib/sound'
import { distanceMix } from '../lib/soundmix'

const projected = new THREE.Vector3()

/**
 * 场景里的某一点发出一声：音量随距离衰减，远的晚一点才听到，偏左偏右跟着它在画面上的位置。
 * reference 是多远以内算“就在跟前”、不衰减
 */
export function soundAt(name: SoundName, at: THREE.Vector3, camera: THREE.Camera | null, reference: number, volume = 1, rate = 1) {
  if (!camera) return
  const { gain, delay } = distanceMix(at.distanceTo(camera.position), reference)
  const pan = THREE.MathUtils.clamp(projected.copy(at).project(camera).x, -1, 1) * 0.7
  playSound(name, { volume: volume * gain, delay, pan, rate })
}

const spot = new THREE.Vector3()

/** 一朵烟花炸开的声音。scale 是这一朵的大小：大的更响、更低沉，偶尔带一串噼啪 */
export function burstSound(x: number, y: number, z: number, scale: number, camera: THREE.Camera | null, reference: number) {
  spot.set(x, y, z)
  const big = scale > 1.85 && Math.random() < 0.55
  soundAt(big ? 'boom-big' : 'boom', spot, camera, reference, 0.6 + 0.25 * scale, 0.85 + Math.random() * 0.3)
  if (Math.random() < 0.22) soundAt('crackle', spot, camera, reference, 0.8, 0.9 + Math.random() * 0.2)
}
