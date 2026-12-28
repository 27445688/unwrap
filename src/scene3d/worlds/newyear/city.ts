import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { TAU, glowSprite, graded, polar } from '../../common'
import type { BurstLights } from '../../fireworks'
import { buildBridge } from './bridge'
import { Blocks, QUAY, SHOW, WALL, facadeUniforms, type Wall } from './facade'
import { FAR, RIVER, SHORE, WHEEL_AT, apart } from './layout'
import type { Shared } from './shared'
import { buildStreet } from './street'
import { buildWheel } from './wheel'

// 环湖的城市：四圈高低错落的楼、几座地标、霓虹招牌、摩天轮，和河口的悬索桥

/** 临湖大楼上的大屏幕：平时是年份和“新年快乐”，读秒时显示数字 */
function makeScreen(year: string) {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 256
  const g = canvas.getContext('2d')!
  const font = (size: number) => `900 ${size}px 'Arial Black', 'PingFang SC', 'Microsoft YaHei', 'Helvetica Neue', Arial, sans-serif`
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  let showing: string | null | undefined
  /** digit 给了就显示这个数字，不给就是平时的画面 */
  const show = (digit: string | null) => {
    if (digit === showing) return
    showing = digit
    const sky = g.createLinearGradient(0, 0, 512, 256)
    sky.addColorStop(0, digit ? '#1a0a3a' : '#ff2f8e')
    sky.addColorStop(0.5, digit ? '#3a1466' : '#7a3cff')
    sky.addColorStop(1, digit ? '#0a1a4a' : '#1f7bff')
    g.fillStyle = sky
    g.fillRect(0, 0, 512, 256)
    g.fillStyle = '#fff'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    if (digit) {
      g.font = font(230)
      g.fillText(digit, 256, 138)
    } else {
      g.font = font(128)
      g.fillText(year, 256, 100)
      g.font = font(44)
      g.fillText('新年快乐', 256, 200)
    }
    texture.needsUpdate = true
  }
  show(null)
  return { texture, show }
}

/**
 * 楼顶的霓虹招牌：一张图上一行一块，字是空心的灯管，外面一圈光晕。
 * 返回贴图，和每块招牌的字有多宽（按行高算）
 */
function neonSigns(year: string): { map: THREE.CanvasTexture; signs: { row: number; aspect: number }[]; rows: number } {
  const texts: [text: string, color: string][] = [
    ['HAPPY NEW YEAR', '#ff3a8c'],
    ['新年快乐', '#ff4030'],
    [year, '#ffb030'],
    ['湖滨大饭店', '#3ad8ff'],
    ['HOTEL', '#40ff9a'],
    ['百货大楼', '#ffb030'],
    ['CINEMA', '#b070ff'],
    ['夜市', '#ff4030'],
  ]
  const H = 64
  const canvas = document.createElement('canvas')
  canvas.width = 640
  canvas.height = H * texts.length
  const g = canvas.getContext('2d')!
  g.textBaseline = 'middle'
  g.lineJoin = 'round'
  const signs = texts.map(([text, color], row) => {
    g.font = "700 42px 'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', 'Helvetica Neue', Arial, sans-serif"
    const width = Math.min(canvas.width - 24, g.measureText(text).width)
    const y = row * H + H / 2 + 2
    // 先是一圈光晕，再是灯管，最后是灯管正中的一线白
    g.strokeStyle = color
    g.shadowColor = color
    g.shadowBlur = 12
    g.lineWidth = 4
    g.strokeText(text, 12, y, width)
    g.shadowBlur = 0
    g.strokeStyle = '#fff'
    g.lineWidth = 1.2
    g.strokeText(text, 12, y, width)
    return { row, aspect: (width + 24) / H }
  })
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  return { map, signs, rows: texts.length }
}

export function buildCity(shared: Shared) {
  const { low, year, rng, dot, steady, twinkle, beacons } = shared
  const group = new THREE.Group()
  const display = makeScreen(year)
  const uniforms = facadeUniforms(shared.uniforms.uTime)
  const blocks = new Blocks(rng)
  const along = (angle: number, offset: number) => new THREE.Vector3(Math.cos(angle), 0, -Math.sin(angle)).multiplyScalar(offset)

  // ---------- 四圈楼：前面的矮，后面的高，最远的一圈已经化在夜色里 ----------
  const rings: [r: number, lowest: number, highest: number][] = [
    [SHORE + 21, 8, 21],
    [SHORE + 50, 15, 38],
    [SHORE + 86, 26, 62],
    [SHORE + 150, 40, 96],
  ]
  /** 给地标留出来的位置：角度、半宽、哪一圈 */
  const reserved: [angle: number, half: number, ring: number][] = [
    [WHEEL_AT, 0.17, 0],
    [FAR + 1.32, 0.07, 0],
    [FAR + 1.32, 0.06, 1],
    [FAR + 2, 0.14, 0],
    [FAR + 2.7, 0.07, 1],
    [0.6, 0.06, 1],
    [FAR - 1.6, 0.1, 1],
    [FAR - 0.75, 0.075, 1],
  ]
  const crowns: { at: THREE.Vector3; angle: number; w: number; d: number; color: number }[] = []
  const signs: { at: THREE.Vector3; angle: number; room: number }[] = []
  const masts: THREE.Vector3[] = []
  const crownColors = [0xdfe9ff, 0xffc860, 0xff7ab8, 0x6fe0ff, 0xdfe9ff]
  const pick = <T>(list: readonly T[]) => list[Math.floor(rng() * list.length)]

  /** 楼顶的杂物：机房、水箱、空调机 */
  const clutter = (at: THREE.Vector3, angle: number, w: number, d: number, roof: number, count: number) => {
    for (let i = 0; i < count; i++) {
      const bw = 1.6 + rng() * Math.min(4, w * 0.25)
      const bd = 1.6 + rng() * 2.4
      const spot = at.clone().add(along(angle, (rng() - 0.5) * (w - bw - 1))).addScaledVector(polar(angle, 1), (rng() - 0.5) * (d - bd - 1))
      blocks.box(spot, angle, bw, bd, roof, roof + 1 + rng() * 2.2, { wall: WALL.blank })
    }
  }
  const mast = (at: THREE.Vector3, roof: number, height: number) => {
    masts.push(at.clone().setY(roof), at.clone().setY(roof + height))
    beacons.push({ p: at.clone().setY(roof + height + 0.4), color: 0xff3a3a, size: 2.6 })
  }

  rings.forEach(([r, lowest, highest], ring) => {
    for (let angle = 0; angle < TAU; ) {
      const w = ring === 3 ? 12 + rng() * 12 : 12 + rng() * 15
      const half = w / r / 2
      const mid = angle + half
      angle += (w + (ring === 3 ? 6 + rng() * 26 : 1.5 + rng() * 5)) / r
      if (apart(mid, RIVER.at) < RIVER.half + half + 0.015) continue
      if (reserved.some(([a, room, on]) => on === ring && apart(mid, a) < room + half)) continue
      const h = lowest + Math.pow(rng(), ring === 3 ? 1.6 : 2) * (highest - lowest)
      const d = 12 + rng() * 9
      const at = polar(mid, r + rng() * 8)
      const roof = QUAY + h
      const tall = h > lowest + (highest - lowest) * 0.42

      if (ring === 0) {
        // 临湖的一排：一小半是被泛光灯打亮的老楼，其余是住宅、写字楼
        const dice = rng()
        const wall: Wall = dice < 0.36 ? WALL.stone : dice < 0.68 ? WALL.home : dice < 0.84 ? WALL.office : WALL.glass
        blocks.box(at, mid, w, d, 0, roof, { wall })
        if (wall === WALL.stone) {
          // 老楼中间高出一截，是钟楼或者阁楼
          if (rng() < 0.6) {
            const tw = 4 + rng() * 2.5
            blocks.box(at, mid, tw, tw, roof, roof + 4 + rng() * 3, { wall: WALL.stone })
            steady.push({ p: at.clone().setY(roof + 8.4), color: 0xffd9a0, size: 1.6 })
          }
        } else {
          clutter(at, mid, w, d, roof, low ? 1 : 3)
          if (rng() < 0.5) signs.push({ at: at.clone().addScaledVector(polar(mid, 1), -d / 2 + 0.3).setY(roof), angle: mid, room: w * 0.86 })
        }
        continue
      }

      const wall: Wall = tall ? (rng() < 0.42 ? WALL.office : WALL.glass) : rng() < 0.62 ? WALL.home : WALL.office
      const show = tall && ring < 3 && rng() < 0.5 ? pick([SHOW.rise, SHOW.wave, SHOW.sparkle, SHOW.rise]) : SHOW.none
      const shape = tall ? rng() : 1
      if (shape < 0.3) {
        // 往上收两截的塔楼
        const step = QUAY + h * (0.55 + rng() * 0.15)
        const top = QUAY + h * 0.86
        blocks.box(at, mid, w, d, 0, step, { wall, show })
        blocks.box(at, mid, w * 0.74, d * 0.74, step, top, { wall, show })
        blocks.box(at, mid, w * 0.46, d * 0.46, top, roof, { wall: WALL.office })
        mast(at, roof, 5 + rng() * 6)
      } else if (shape < 0.48) {
        // 斜顶
        blocks.box(at, mid, w, d, 0, roof - 4, { wall, show, slant: 4 + rng() * 5 })
      } else if (shape < 0.62) {
        // 圆塔
        blocks.prism(at, Math.min(w, d) * 0.5, 14, 0, roof, { wall: WALL.glass, show })
        mast(at, roof, 4 + rng() * 4)
      } else {
        blocks.box(at, mid, w, d, 0, roof, { wall, show })
        if (ring < 3) clutter(at, mid, w, d, roof, low ? 0 : 2)
        if (tall && rng() < 0.6) beacons.push({ p: at.clone().setY(roof + 2.6), color: 0xff3a3a, size: 2.6 })
        // 有的楼顶上亮着一道灯带
        if (tall && ring < 3 && rng() < 0.5) crowns.push({ at: at.clone().setY(roof - 0.9), angle: mid, w, d, color: pick(crownColors) })
      }
    }
  })
  // 河往远处去，尽头也是一片楼
  for (let k = 0; k < 9; k++) {
    const w = 14 + rng() * 10
    const at = polar(RIVER.at + ((k - 4) / 4.5) * (RIVER.half + 0.02) + (rng() - 0.5) * 0.02, 436 + rng() * 30)
    blocks.box(at, RIVER.at, w, 14, -4, QUAY + 26 + rng() * 60, { wall: pick([WALL.office, WALL.glass, WALL.home]) })
  }
  for (let i = 0; i < 46; i++) {
    const spread = (rng() - 0.5) * 2 * (RIVER.half - 0.03)
    steady.push({ p: polar(RIVER.at + spread, 290 + rng() * 130, 2 + rng() * 6), color: rng() < 0.7 ? 0xffc27a : 0xe4ecff, size: 2 })
  }

  // ---------- 地标 ----------
  const glowing = (color: THREE.Color) => new THREE.MeshBasicMaterial({ color })
  /** 屋顶上发亮的尖顶、金字塔：从下往上打亮 */
  const lit: THREE.BufferGeometry[] = []
  const GOLD: [number, number, number] = [1.35, 0.82, 0.3]

  // 层层收进去的尖顶大厦，石头的墙面一段段打亮
  {
    const angle = FAR - 0.75
    const at = polar(angle, rings[1][0] + 4)
    const tiers: [w: number, y0: number, y1: number][] = [
      [20, 0, 41.6],
      [15, 41.6, 59.8],
      [11, 59.8, 72.8],
      [7, 72.8, 80.6],
    ]
    for (const [w, y0, y1] of tiers) {
      blocks.box(at, angle, w, w, y0 ? y0 + QUAY : 0, y1 + QUAY, { wall: WALL.stone })
      for (const [u, v] of [
        [-1, -1],
        [-1, 1],
        [1, 1],
        [1, -1],
      ]) {
        steady.push({ p: at.clone().add(along(angle, (u * w) / 2)).addScaledVector(polar(angle, 1), (v * w) / 2).setY(y1 + QUAY + 0.6), color: 0xffc860, size: 1.8 })
      }
    }
    lit.push(graded(new THREE.ConeGeometry(2.6, 16, 8, 6).translate(at.x, QUAY + 88.6, at.z), GOLD, [0.5, 0.28, 0.1], QUAY + 80, QUAY + 97))
    const halo = glowSprite(dot, 0xffc860, 0.16, 38)
    halo.position.copy(at).setY(QUAY + 84)
    group.add(halo)
    beacons.push({ p: at.clone().setY(QUAY + 97.4), color: 0xff3a3a, size: 3 })
  }

  // 双子塔，中间一道连廊，彩带从一座流到另一座
  {
    const angle = FAR - 1.6
    const center = polar(angle, rings[1][0] + 4)
    for (const side of [-1, 1]) {
      const at = center.clone().add(along(angle, side * 10))
      blocks.box(at, angle, 13, 13, 0, QUAY + 58, { wall: WALL.glass, show: SHOW.wave })
      blocks.box(at, angle, 9, 9, QUAY + 58, QUAY + 65, { wall: WALL.glass, show: SHOW.wave })
      lit.push(graded(new THREE.ConeGeometry(6.4, 9, 4, 4).rotateY(Math.PI / 4 + angle).translate(at.x, QUAY + 69.5, at.z), [0.3, 0.85, 1.1], [0.06, 0.16, 0.3], QUAY + 65, QUAY + 74))
      beacons.push({ p: at.clone().setY(QUAY + 74.6), color: 0xff3a3a, size: 3 })
    }
    blocks.box(center, angle, 8, 4, QUAY + 36, QUAY + 39.5, { wall: WALL.office })
  }

  // 楼顶是金色金字塔的大厦
  {
    const angle = 0.6
    const at = polar(angle, rings[1][0] + 4)
    blocks.box(at, angle, 16, 16, 0, QUAY + 52, { wall: WALL.home })
    blocks.box(at, angle, 14, 14, QUAY + 52, QUAY + 57.2, { wall: WALL.stone })
    lit.push(graded(new THREE.ConeGeometry(10, 13, 4, 8).rotateY(Math.PI / 4 + angle).translate(at.x, QUAY + 63.7, at.z), GOLD, [0.32, 0.17, 0.06], QUAY + 57, QUAY + 70))
    const halo = glowSprite(dot, 0xffb040, 0.16, 42)
    halo.position.copy(at).setY(QUAY + 60)
    group.add(halo)
  }

  // 圆柱形的玻璃塔，一圈圈灯往上盘
  {
    const angle = FAR + 2.7
    const at = polar(angle, rings[1][0] + 4)
    blocks.prism(at, 8.5, 28, 0, QUAY + 72, { wall: WALL.glass, show: SHOW.sparkle })
    const lid = new THREE.Mesh(new THREE.SphereGeometry(8.5, 24, 8, 0, TAU, 0, Math.PI / 2).scale(1, 0.45, 1), new THREE.MeshLambertMaterial({ color: 0x2a3050, emissive: 0x100a20 }))
    lid.position.copy(at).setY(QUAY + 72)
    const ring = new THREE.Mesh(new THREE.TorusGeometry(8.7, 0.45, 8, 40).rotateX(Math.PI / 2), glowing(new THREE.Color(2, 0.5, 1.5)))
    ring.position.copy(at).setY(QUAY + 72)
    group.add(lid, ring)
    for (let i = 0; i < 96; i++) {
      const u = i / 96
      twinkle.push({ p: at.clone().add(polar(u * TAU * 4, 8.8, QUAY + 3 + u * 67)), color: u < 0.5 ? 0x4fe0ff : 0xff5ac8, size: 1.6 })
    }
    beacons.push({ p: at.clone().setY(QUAY + 78), color: 0xff3a3a, size: 3 })
  }

  // 电视塔：三条腿，两个球，从下往上打亮
  {
    const angle = FAR + 1.32
    const at = polar(angle, SHORE + 34)
    const parts: THREE.BufferGeometry[] = [
      new THREE.CylinderGeometry(1.1, 2.2, 84, 12, 10).translate(0, 42, 0),
      new THREE.CylinderGeometry(0.12, 0.7, 24, 8, 2).translate(0, 96, 0),
    ]
    for (let k = 0; k < 3; k++) {
      const foot = polar((k / 3) * TAU + angle, 11)
      parts.push(new THREE.CylinderGeometry(0.8, 1.1, 28.6, 8, 4).rotateZ(Math.atan2(11, 26)).rotateY((k / 3) * TAU + angle - Math.PI / 2).translate(foot.x / 2, 13, foot.z / 2))
    }
    lit.push(graded(mergeGeometries(parts).translate(at.x, QUAY, at.z), [0.5, 0.26, 0.6], [0.16, 0.12, 0.34], QUAY, QUAY + 84))
    const balls: [y: number, r: number][] = [
      [27, 7.5],
      [62, 5.5],
      [80, 2.4],
    ]
    for (const [y, r] of balls) {
      lit.push(graded(new THREE.SphereGeometry(r, 24, 16).translate(at.x, QUAY + y, at.z), [0.62, 0.16, 0.56], [0.12, 0.05, 0.24], QUAY + y - r, QUAY + y + r))
      // 球上三圈灯：赤道一圈，上下各一圈小的
      for (const [lift, shrink] of [
        [0, 1],
        [0.6, 0.8],
        [-0.6, 0.8],
      ]) {
        const count = Math.round(r * 3.2 * shrink)
        for (let k = 0; k < count; k++) twinkle.push({ p: at.clone().add(polar((k / count) * TAU, (r + 0.2) * shrink, QUAY + y + lift * r)), color: 0xff7ae0, size: 1.5 })
      }
    }
    beacons.push({ p: at.clone().setY(QUAY + 108.5), color: 0xff3a3a, size: 3.6 })
  }

  // 临湖的一栋楼，正面一整块大屏幕
  {
    const angle = FAR + 2
    const at = polar(angle, rings[0][0] + 6)
    blocks.box(at, angle, 40, 16, 0, QUAY + 33.8, { wall: WALL.office })
    clutter(at, angle, 40, 16, QUAY + 33.8, 4)
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(34, 17), new THREE.MeshBasicMaterial({ map: display.texture, color: new THREE.Color(1.05, 1.05, 1.05) }))
    screen.position.copy(at).addScaledVector(polar(angle, 1), -8.4).setY(QUAY + 21)
    screen.rotation.y = angle + Math.PI
    group.add(screen)
  }

  group.add(blocks.build(uniforms))
  group.add(new THREE.Mesh(mergeGeometries(lit), new THREE.MeshBasicMaterial({ vertexColors: true })))
  group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(masts), new THREE.LineBasicMaterial({ color: 0x4a4e66 })))

  // ---------- 楼顶的灯带和霓虹招牌 ----------
  const matrix = new THREE.Matrix4()
  const turn = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  const size = new THREE.Vector3()
  const tint = new THREE.Color()
  const bands = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), crowns.length)
  crowns.forEach((crown, i) => {
    bands.setMatrixAt(i, matrix.compose(crown.at, turn.setFromAxisAngle(up, crown.angle), size.set(crown.w + 0.4, 0.45, crown.d + 0.4)))
    bands.setColorAt(i, tint.set(crown.color).multiplyScalar(1.5))
  })
  bands.frustumCulled = false
  group.add(bands)

  const neon = neonSigns(year)
  const boards: THREE.BufferGeometry[] = []
  const struts: THREE.Vector3[] = []
  signs.forEach((sign, i) => {
    const { row, aspect } = neon.signs[i % neon.signs.length]
    const h = Math.min(3.4, sign.room / aspect)
    const w = h * aspect
    const board = new THREE.PlaneGeometry(w, h)
    const { uv } = board.attributes
    for (let k = 0; k < 4; k++) uv.setXY(k, (uv.getX(k) * aspect * 64) / 640, 1 - (row + 1 - uv.getY(k)) / neon.rows)
    boards.push(board.rotateY(sign.angle + Math.PI).translate(sign.at.x, sign.at.y + 0.8 + h / 2, sign.at.z))
    // 撑着招牌的架子
    for (let x = -w / 2; x <= w / 2 + 0.01; x += w / 4) {
      const foot = sign.at.clone().add(along(sign.angle, x))
      struts.push(foot, foot.clone().setY(sign.at.y + 0.8 + h))
    }
  })
  if (boards.length) {
    group.add(
      new THREE.Mesh(
        mergeGeometries(boards),
        new THREE.MeshBasicMaterial({ map: neon.map, color: new THREE.Color(1.5, 1.5, 1.5), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
      ),
      new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(struts), new THREE.LineBasicMaterial({ color: 0x2a2c3a })),
    )
  }

  const street = buildStreet(shared)
  const wheel = buildWheel(shared)
  const bridge = buildBridge(shared)
  group.add(street.group, wheel.group, bridge.group)

  return {
    group,
    wheel,
    /** 悬索桥桥面的两端 */
    bridgeSpan: bridge.span,
    /** 大屏幕上显示什么：一个数字，或者 null（平时的画面） */
    showOnScreen: display.show,
    /** 每帧调用。hush 是读秒时屏住呼吸有多深，lively 是有多热闹；flashes 是天上正亮着的烟花 */
    update(dt: number, hush: number, lively: number, flashes: BurstLights) {
      uniforms.uShow.value = 0.42 * (1 - hush) + lively * 0.9
      uniforms.uCity.value = 1 - 0.35 * hush
      uniforms.uFlashAt.value.forEach((at, i) => {
        const light = flashes.lights[i]
        if (!light) return
        at.copy(light.position)
        uniforms.uFlash.value[i].copy(light.color).multiplyScalar(light.intensity)
      })
      street.update(dt)
      wheel.update(dt)
      bridge.update(dt)
    },
  }
}
