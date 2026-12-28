import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { TAU, glowSprite, polar } from '../../common'
import type { BurstLights } from '../../fireworks'
import { buildBridge } from './bridge'
import { Blocks, METAL, QUAY, SHOW, WALL, facadeUniforms, type Wall } from './facade'
import { FAR, RIVER, SHORE, WHEEL_AT, apart } from './layout'
import { buildScreen } from './screen'
import type { Shared } from './shared'
import { buildStreet } from './street'
import { buildTvTower } from './tvtower'
import { buildWheel } from './wheel'

// 环湖的城市：四圈高低错落的楼、几座地标、霓虹招牌、摩天轮，和河口的悬索桥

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
  const uniforms = facadeUniforms(shared.uniforms.uTime)
  const screen = buildScreen(year, shared.uniforms.uTime)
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
  /** 方楼的四个角：从楼心往外，沿着正面、进深各走半边 */
  const corners = (at: THREE.Vector3, angle: number, w: number) =>
    [
      [-1, -1],
      [-1, 1],
      [1, 1],
      [1, -1],
    ].map(([u, v]) => at.clone().add(along(angle, (u * w) / 2)).addScaledVector(polar(angle, 1), (v * w) / 2))
  /** 方楼上的方锥顶：w 是底边多宽，top 是顶上还剩多宽 */
  const pyramid = (at: THREE.Vector3, angle: number, w: number, top: number, y0: number, y1: number, metal: number, seams: number, rows?: number) =>
    blocks.crown(at, 4, angle + Math.PI / 4, [w * Math.SQRT1_2, top * Math.SQRT1_2], [QUAY + y0, QUAY + y1], metal, seams, rows)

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
      // 每一层的四个角上立着小尖塔，塔尖一盏灯
      for (const p of corners(at, angle, w - 1.3)) {
        blocks.box(p, angle, 1.3, 1.3, y1 + QUAY, y1 + QUAY + 1.3, { wall: WALL.blank })
        pyramid(p, angle, 1.5, 0.1, y1 + 1.3, y1 + 4, METAL.gold, 1, 2)
        steady.push({ p: p.clone().setY(y1 + QUAY + 4.2), color: 0xffc860, size: 1.5 })
      }
    }
    // 塔顶：一间八角的灯室，托着一根带棱的长尖
    blocks.crown(at, 8, angle, [3.6, 3], [QUAY + 80.6, QUAY + 81.6], METAL.gold, 1, 2)
    blocks.prism(at, 2.6, 8, QUAY + 81.6, QUAY + 85.2, { wall: WALL.stone })
    blocks.crown(at, 8, angle, [3.3, 2], [QUAY + 85.2, QUAY + 87.4], METAL.gold, 1, 2)
    blocks.crown(at, 8, angle, [1.7, 0.12], [QUAY + 87.4, QUAY + 97.2], METAL.gold, 1, 8)
    const halo = glowSprite(dot, 0xffc860, 0.13, 38)
    halo.position.copy(at).setY(QUAY + 84)
    group.add(halo)
    beacons.push({ p: at.clone().setY(QUAY + 97.6), color: 0xff3a3a, size: 3 })
  }

  // 双子塔，中间一道连廊，彩带从一座流到另一座
  {
    const angle = FAR - 1.6
    const center = polar(angle, rings[1][0] + 4)
    for (const side of [-1, 1]) {
      const at = center.clone().add(along(angle, side * 10))
      blocks.box(at, angle, 13, 13, 0, QUAY + 58, { wall: WALL.glass, show: SHOW.wave })
      blocks.box(at, angle, 9, 9, QUAY + 58, QUAY + 65, { wall: WALL.glass, show: SHOW.wave })
      for (const p of corners(at, angle, 11.6)) {
        pyramid(p, angle, 1.4, 0.1, 58, 62, METAL.teal, 1, 3)
        steady.push({ p: p.clone().setY(QUAY + 62.2), color: 0x9fe8ff, size: 1.2 })
      }
      // 玻璃的锥顶分两截，中间收一道腰
      pyramid(at, angle, 9.8, 9, 65, 65.8, METAL.teal, 6, 1)
      pyramid(at, angle, 8.6, 3.4, 65.8, 71.6, METAL.teal, 6, 5)
      pyramid(at, angle, 4, 0.2, 71.6, 76.4, METAL.teal, 2, 4)
      masts.push(at.clone().setY(QUAY + 76.2), at.clone().setY(QUAY + 80))
      beacons.push({ p: at.clone().setY(QUAY + 80.3), color: 0xff3a3a, size: 3 })
    }
    blocks.box(center, angle, 8, 4, QUAY + 36, QUAY + 39.5, { wall: WALL.office })
  }

  // 楼顶是金色金字塔的大厦
  {
    const angle = 0.6
    const at = polar(angle, rings[1][0] + 4)
    blocks.box(at, angle, 16, 16, 0, QUAY + 52, { wall: WALL.home })
    blocks.box(at, angle, 14, 14, QUAY + 52, QUAY + 57.2, { wall: WALL.stone })
    pyramid(at, angle, 15.4, 14.2, 57.2, 58, METAL.gold, 9, 1)
    pyramid(at, angle, 14, 2.6, 58, 68.4, METAL.gold, 8, 9)
    // 坡上开着老虎窗：每面三个
    for (let face = 0; face < 4; face++) {
      const out = angle + (face / 4) * TAU
      for (const x of [-3.4, 0, 3.4]) {
        const p = at.clone().addScaledVector(polar(out, 1), 5.5).add(along(out, x))
        blocks.box(p, out, 1.4, 1.8, QUAY + 58.6, QUAY + 60.8, { wall: WALL.stone })
        pyramid(p, out, 1.9, 0.2, 60.8, 62, METAL.gold, 1, 1)
      }
    }
    // 尖上一间亮着灯的小亭子
    blocks.prism(at, 1.25, 8, QUAY + 68.4, QUAY + 71, { wall: WALL.stone })
    blocks.crown(at, 8, angle, [1.9, 0.1], [QUAY + 71, QUAY + 74.6], METAL.gold, 1, 3)
    steady.push({ p: at.clone().setY(QUAY + 69.8), color: 0xffd9a0, size: 3 })
    const halo = glowSprite(dot, 0xffb040, 0.13, 42)
    halo.position.copy(at).setY(QUAY + 62)
    group.add(halo)
    beacons.push({ p: at.clone().setY(QUAY + 75), color: 0xff3a3a, size: 2.6 })
  }

  // 圆柱形的玻璃塔，一圈圈灯往上盘，顶上扣着一个带棱的穹顶
  {
    const angle = FAR + 2.7
    const at = polar(angle, rings[1][0] + 4)
    blocks.prism(at, 8.5, 28, 0, QUAY + 72, { wall: WALL.glass, show: SHOW.sparkle })
    const dome: [r: number, y: number][] = [
      [8.6, 72],
      [8, 73.8],
      [6.4, 75.6],
      [4, 77],
      [1.4, 77.8],
    ]
    for (let i = 1; i < dome.length; i++) blocks.crown(at, 28, angle, [dome[i - 1][0], dome[i][0]], [QUAY + dome[i - 1][1], QUAY + dome[i][1]], METAL.rose, 1, 1)
    blocks.prism(at, 1.3, 8, QUAY + 77.8, QUAY + 80, { wall: WALL.stone })
    blocks.crown(at, 8, angle, [1.7, 0.1], [QUAY + 80, QUAY + 83], METAL.rose, 1, 2)
    for (const y of [71.6, 68.4]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(8.75, 0.3, 8, 48).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.36, 1.1) }))
      ring.position.copy(at).setY(QUAY + y)
      group.add(ring)
    }
    for (let i = 0; i < 96; i++) {
      const u = i / 96
      twinkle.push({ p: at.clone().add(polar(u * TAU * 4, 8.8, QUAY + 3 + u * 64)), color: u < 0.5 ? 0x4fe0ff : 0xff5ac8, size: 1.6 })
    }
    beacons.push({ p: at.clone().setY(QUAY + 83.4), color: 0xff3a3a, size: 3 })
  }

  // 临湖的一栋楼，正面一整块大屏幕
  {
    const angle = FAR + 2
    const at = polar(angle, rings[0][0] + 6)
    blocks.box(at, angle, 40, 16, 0, QUAY + 33.8, { wall: WALL.office })
    clutter(at, angle, 40, 16, QUAY + 33.8, 4)
    screen.group.position.copy(at).addScaledVector(polar(angle, 1), -8.9).setY(QUAY + 21)
    screen.group.rotation.y = angle + Math.PI
    group.add(screen.group)
  }

  group.add(blocks.build(uniforms))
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
  const tv = buildTvTower(shared, uniforms)
  group.add(street.group, wheel.group, bridge.group, tv.group)

  return {
    group,
    wheel,
    tv,
    /** 悬索桥桥面的两端 */
    bridgeSpan: bridge.span,
    /** 大屏幕上显示什么：一个数字，或者 null（平时的画面） */
    showOnScreen: screen.show,
    /** 每帧调用。hush 是读秒时屏住呼吸有多深，lively 是有多热闹；countdown 是读秒读到几，flashes 是天上正亮着的烟花 */
    update(dt: number, hush: number, lively: number, countdown: number | null, flashes: BurstLights) {
      screen.count.value = countdown ?? 0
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
      tv.update(dt, hush, lively, countdown)
    },
  }
}
