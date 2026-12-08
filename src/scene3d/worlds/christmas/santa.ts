import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { TAU, glowSprite, polar, stick, tinted, type Sparks } from '../../common'
import { DEER_LEG, deerTorso } from './extras'
import { giftWraps, makeGift } from './props'

// 圣诞老人驾着九头驯鹿拉的雪橇，绕着林子飞。驯鹿是真的在跑：四条腿一屈一伸，身子跟着起伏。
// 平时飞得高，每一圈都从月亮前面经过；隔一阵压低了，从树顶上掠过一次。

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const RED = 0xc21824
const WHITE = 0xf4f1ea
const GOLD = 0xd9a441
const BLACK = 0x17181c

/** 整支队伍比照着画的尺寸缩放多少 */
const SCALE = 0.9
/** 平时飞多快（每秒多少个单位）、离树多远、多高 */
const SPEED = 3.6
const CRUISE_R = 25
const CRUISE_H = 12
/** 压低掠过时离树最近多远、最低多高，一趟用多久 */
const SWOOP_R = 10.5
const SWOOP_H = 6.8
const SWOOP_SECONDS = 15
/** 驯鹿在队伍里的位置：四对并排，最前面单独一头领头的（红鼻子）。+z 是前进方向 */
const TEAM: [x: number, z: number][] = [
  [-0.52, 3],
  [0.52, 3],
  [-0.52, 4.75],
  [0.52, 4.75],
  [-0.52, 6.5],
  [0.52, 6.5],
  [-0.52, 8.25],
  [0.52, 8.25],
  [0, 10],
]

/**
 * 上了色的小物件用的材质。夜空里没有灯照着，所以每一处都按本色微微发亮，
 * 飞到哪里都看得清颜色，同时仍然受月光和灯光的明暗影响
 */
function litPaint(glow: number): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65 })
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>\n  totalEmissiveRadiance += vColor.rgb * ${glow.toFixed(2)};`,
    )
  }
  return material
}

/** 雪橇：红车身描着金边，卷起来的金色滑板，车后一大袋礼物，车头挑着一盏马灯 */
function sleighParts(): THREE.BufferGeometry[] {
  // 车身的侧面轮廓（横向是前后，纵向是高）：后面是高高的靠背，前面卷起来
  const profile = new THREE.Shape()
  profile.moveTo(-0.85, 0.32)
  profile.lineTo(0.7, 0.32)
  profile.quadraticCurveTo(1, 0.36, 1.02, 0.8)
  profile.lineTo(0.9, 0.82)
  profile.quadraticCurveTo(0.86, 0.58, 0.62, 0.6)
  profile.lineTo(-0.45, 0.6)
  profile.quadraticCurveTo(-0.6, 0.62, -0.66, 1.18)
  profile.lineTo(-0.82, 1.22)
  profile.quadraticCurveTo(-0.98, 0.7, -0.85, 0.32)
  const parts: THREE.BufferGeometry[] = [
    tinted(new THREE.ExtrudeGeometry(profile, { depth: 0.92, bevelEnabled: false }).translate(0, 0, -0.46).rotateY(-Math.PI / 2), 0xa8141c),
    // 礼物袋：鼓鼓囊囊地冒出靠背，袋口露着几个礼物盒
    tinted(new THREE.SphereGeometry(0.46, 14, 10).scale(1, 1.05, 0.85).translate(0, 1.02, -0.36), 0x7a5a36),
    tinted(new THREE.TorusGeometry(0.2, 0.035, 6, 14).rotateX(Math.PI / 2).translate(0, 1.44, -0.36), 0xcaa24a),
    tinted(new THREE.BoxGeometry(0.22, 0.22, 0.22).rotateY(0.5).translate(-0.13, 1.56, -0.4), 0x0e6a4f),
    tinted(new THREE.BoxGeometry(0.17, 0.17, 0.17).rotateY(-0.3).translate(0.15, 1.54, -0.3), 0xf1ede2),
    tinted(new THREE.BoxGeometry(0.14, 0.2, 0.14).rotateY(0.9).translate(0.02, 1.62, -0.48), 0x1f3f7a),
    tinted(new THREE.BoxGeometry(0.05, 0.24, 0.24).rotateY(0.5).translate(-0.13, 1.56, -0.4), GOLD),
    // 马灯：一根弯钩杆子挑在车头
    tinted(stick(V(-0.5, 0.62, 0.86), V(-0.62, 1.72, 1.06), 0.022), GOLD),
    tinted(stick(V(-0.62, 1.72, 1.06), V(-0.62, 1.62, 1.22), 0.016), GOLD),
    tinted(new THREE.CylinderGeometry(0.07, 0.07, 0.03, 8).translate(-0.62, 1.6, 1.22), BLACK),
    tinted(new THREE.CylinderGeometry(0.07, 0.07, 0.03, 8).translate(-0.62, 1.4, 1.22), BLACK),
  ]
  for (const side of [-0.47, 0.47]) {
    // 车帮上沿的金边
    const rim = new THREE.CatmullRomCurve3([
      V(side, 1.22, -0.82),
      V(side, 1, -0.7),
      V(side, 0.66, -0.6),
      V(side, 0.61, -0.3),
      V(side, 0.61, 0.4),
      V(side, 0.63, 0.8),
      V(side, 0.82, 0.94),
    ])
    parts.push(tinted(new THREE.TubeGeometry(rim, 24, 0.026, 5), GOLD))
    // 车帮上一道弯弯的金色花纹
    const scroll = new THREE.CatmullRomCurve3([V(side * 1.01, 0.5, -0.6), V(side * 1.01, 0.42, -0.2), V(side * 1.01, 0.47, 0.3), V(side * 1.01, 0.56, 0.7)])
    parts.push(tinted(new THREE.TubeGeometry(scroll, 16, 0.018, 4), GOLD))
  }
  for (const side of [-0.42, 0.42]) {
    // 滑板：前头高高卷起
    const runner = new THREE.CatmullRomCurve3([
      V(side, 0.2, -1.05),
      V(side, 0.06, -0.9),
      V(side, 0.06, 0.6),
      V(side, 0.14, 0.95),
      V(side, 0.4, 1.15),
      V(side, 0.62, 1.1),
      V(side, 0.66, 0.98),
    ])
    parts.push(tinted(new THREE.TubeGeometry(runner, 24, 0.032, 5), GOLD))
    for (const z of [-0.6, 0, 0.55]) parts.push(tinted(stick(V(side, 0.06, z), V(side, 0.33, z), 0.024), GOLD))
  }
  return parts
}

/** 坐在雪橇里的圣诞老人（挥手的那只胳膊另算）。脸朝 +z */
function santaParts(): THREE.BufferGeometry[] {
  const y = 0.62
  const z = 0.1
  const hand = V(0.3, y + 0.36, z + 0.44)
  const parts: THREE.BufferGeometry[] = [
    // 红大衣，下摆和门襟是白毛边，腰上一条宽皮带
    tinted(new THREE.SphereGeometry(0.36, 16, 12).scale(1, 1.12, 0.92).translate(0, y + 0.38, z), RED),
    tinted(new THREE.TorusGeometry(0.335, 0.06, 8, 20).rotateX(Math.PI / 2).translate(0, y + 0.08, z), WHITE),
    tinted(new THREE.BoxGeometry(0.1, 0.6, 0.06).translate(0, y + 0.4, z + 0.32), WHITE),
    tinted(new THREE.TorusGeometry(0.35, 0.045, 8, 20).rotateX(Math.PI / 2).translate(0, y + 0.32, z), BLACK),
    tinted(new THREE.BoxGeometry(0.15, 0.13, 0.05).translate(0, y + 0.32, z + 0.355), GOLD),
    // 脑袋：红扑扑的脸，一大把白胡子，两撇八字胡
    tinted(new THREE.SphereGeometry(0.19, 14, 12).translate(0, y + 0.95, z + 0.02), 0xf0b89a),
    tinted(new THREE.SphereGeometry(0.2, 12, 10).scale(1.05, 1.2, 0.75).translate(0, y + 0.79, z + 0.13), WHITE),
    tinted(new THREE.SphereGeometry(0.036, 8, 6).translate(0, y + 0.95, z + 0.215), 0xe07a6a),
    // 帽子：白毛边，红帽尖被风吹得往后倒，顶上一个白绒球
    tinted(new THREE.TorusGeometry(0.185, 0.055, 8, 18).rotateX(Math.PI / 2).translate(0, y + 1.07, z), WHITE),
    tinted(stick(V(0, y + 1.07, z), V(0, y + 1.4, z - 0.3), 0.185, 0.05, 10), RED),
    tinted(new THREE.SphereGeometry(0.075, 8, 6).translate(0, y + 1.4, z - 0.35), WHITE),
    // 握着缰绳的左臂
    tinted(stick(V(0.33, y + 0.62, z), hand, 0.09, 0.075, 8), RED),
    tinted(new THREE.SphereGeometry(0.085, 8, 6).translate(hand.x, hand.y, hand.z), WHITE),
    tinted(new THREE.SphereGeometry(0.075, 8, 6).translate(hand.x, hand.y - 0.02, hand.z + 0.08), 0x0e6a4f),
  ]
  for (const side of [-1, 1]) {
    parts.push(
      tinted(new THREE.SphereGeometry(0.07, 8, 6).scale(1.5, 0.8, 0.8).translate(side * 0.085, y + 0.9, z + 0.2), WHITE),
      tinted(new THREE.SphereGeometry(0.02, 6, 5).translate(side * 0.07, y + 1, z + 0.19), 0x0c0a0a),
      tinted(new THREE.SphereGeometry(0.045, 6, 5).translate(side * 0.12, y + 0.93, z + 0.15), 0xe8907c),
      // 伸在前面的腿和黑靴子
      tinted(stick(V(side * 0.14, y + 0.14, z + 0.18), V(side * 0.14, y + 0.03, z + 0.58), 0.1, 0.085, 8), RED),
      tinted(new THREE.TorusGeometry(0.085, 0.03, 6, 12).translate(side * 0.14, y + 0.03, z + 0.58), WHITE),
      tinted(new THREE.SphereGeometry(0.09, 8, 6).scale(1, 0.9, 1.5).translate(side * 0.14, y + 0.02, z + 0.68), BLACK),
    )
  }
  return parts
}

/** 一份带着降落伞的礼物 */
function makeDrop(index: number, wraps: ReturnType<typeof giftWraps>, paint: THREE.Material, dot: THREE.Texture) {
  const size = 0.4 + (index % 3) * 0.06
  const wrap = wraps(index + 3)
  const group = makeGift(size, size * 0.85, size, wrap.paper, wrap.ribbon)
  // 半空中没有灯照着：让包装纸和丝带按本色微微发亮，飘下来的时候看得清花纹
  group.traverse((object) => {
    const material = (object as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined
    if (!material?.isMeshStandardMaterial) return
    material.emissiveMap = material.map
    material.emissive.copy(material.map ? new THREE.Color(0.34, 0.34, 0.34) : material.color.clone().multiplyScalar(0.3))
  })
  const top = size * 0.85
  // 降落伞：六瓣红白相间的伞面，四根伞绳系在盒子上
  const canopy: THREE.BufferGeometry[] = []
  for (let k = 0; k < 6; k++) {
    canopy.push(tinted(new THREE.SphereGeometry(0.5, 3, 5, (k / 6) * TAU, TAU / 6, 0, Math.PI / 2).scale(1, 0.75, 1).translate(0, 0.62, 0), k % 2 ? WHITE : RED))
  }
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * TAU + 0.4
    canopy.push(tinted(stick(V(Math.cos(a) * 0.48, 0.62, Math.sin(a) * 0.48), V(Math.cos(a) * size * 0.3, 0, Math.sin(a) * size * 0.3), 0.007, 0.007, 4), WHITE))
  }
  const chute = new THREE.Mesh(mergeGeometries(canopy), paint)
  chute.position.y = top
  const glow = glowSprite(dot, 0xffd98a, 0.8, 0.9)
  glow.position.y = top * 0.5
  group.add(chute, glow)
  group.visible = false
  return { group, chute, glow, falling: false, from: V(0, 0, 0), to: V(0, 0, 0), age: 0, seconds: 1 }
}

export function makeSantaTeam(dot: THREE.Texture, low: boolean, moon: { angle: number; elevation: number }) {
  const group = new THREE.Group()
  group.scale.setScalar(SCALE)
  group.rotation.order = 'YXZ'
  const paint = litPaint(0.32)

  // ---------- 雪橇和圣诞老人 ----------
  group.add(new THREE.Mesh(mergeGeometries([...sleighParts(), ...santaParts()]), paint))
  // 挥手的右臂：从肩膀垂下来，转动它就是抬手
  const arm = new THREE.Mesh(
    mergeGeometries([
      tinted(stick(V(0, 0, 0), V(0, -0.46, 0), 0.09, 0.075, 8), RED),
      tinted(new THREE.SphereGeometry(0.085, 8, 6).translate(0, -0.46, 0), WHITE),
      tinted(new THREE.SphereGeometry(0.078, 8, 6).scale(1, 1.3, 1).translate(0, -0.56, 0), 0x0e6a4f),
    ]),
    paint,
  )
  arm.position.set(-0.33, 1.24, 0.1)
  group.add(arm)
  const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.6, 0.7) }))
  lantern.position.set(-0.62, 1.5, 1.22)
  const lanternGlow = glowSprite(dot, 0xffb866, 0.6, 1.8)
  lanternGlow.position.copy(lantern.position)
  group.add(lantern, lanternGlow)
  if (!low) {
    // 马灯照亮雪橇和后面几头驯鹿
    const light = new THREE.PointLight(0xffc27a, 14, 13, 2)
    light.position.set(0, 2.2, 2.4)
    group.add(light)
  }

  // ---------- 驯鹿 ----------
  const { hipX, hipY, hipZ, upper, lower } = DEER_LEG
  const bodies = new THREE.InstancedMesh(mergeGeometries(deerTorso(true)), paint, TEAM.length)
  const uppers = new THREE.InstancedMesh(tinted(stick(V(0, 0, 0), V(0, -upper, 0), 0.062, 0.045, 7), 0x7a5236), paint, TEAM.length * 4)
  const lowers = new THREE.InstancedMesh(
    mergeGeometries([
      tinted(stick(V(0, 0, 0), V(0, -(lower - 0.07), 0), 0.042, 0.032, 6), 0x6a4630),
      tinted(new THREE.CylinderGeometry(0.04, 0.048, 0.08, 6).translate(0, -(lower - 0.03), 0), 0x2a1c14),
    ]),
    paint,
    TEAM.length * 4,
  )
  bodies.frustumCulled = uppers.frustumCulled = lowers.frustumCulled = false
  group.add(bodies, uppers, lowers)
  // 领头那头的红鼻子
  const nose = glowSprite(dot, 0xff2a1a, 1.5, 0.5)
  group.add(nose)

  // 套具：两条挽绳从雪橇一直拉到最前面，每一对驯鹿之间一根横杆；圣诞老人手里是缰绳
  const lines: THREE.Vector3[] = []
  for (const side of [-0.27, 0.27]) {
    lines.push(V(side, 0.74, 1.05), V(side, 0.84, 3), V(side, 0.84, 3), V(side, 0.84, 8.25), V(side, 0.84, 8.25), V(0, 0.84, 10))
    lines.push(V(side * 1.15, 0.98, 0.54), V(side * 1.9, 1, 3.2))
  }
  for (let row = 0; row < 4; row++) lines.push(V(-0.52, 0.84, 3 + row * 1.75), V(0.52, 0.84, 3 + row * 1.75))
  group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(lines), new THREE.LineBasicMaterial({ color: 0xa02a1c })))

  // 点得到的范围：罩住整支队伍的一个看不见的盒子
  const hit = new THREE.Mesh(new THREE.BoxGeometry(2.8, 3.2, 13.6), new THREE.MeshBasicMaterial())
  hit.position.set(0, 1, 4.6)
  hit.visible = false
  group.add(hit)

  // ---------- 空投的礼物 ----------
  const wraps = giftWraps()
  const drops = Array.from({ length: low ? 5 : 9 }, (_, i) => makeDrop(i, wraps, paint, dot))
  let nextDrop = 0

  const deerMatrix = new THREE.Matrix4()
  const upperMatrix = new THREE.Matrix4()
  const lowerMatrix = new THREE.Matrix4()
  const joint = new THREE.Matrix4()
  const here = V(0, 0, 0)
  const ahead = V(0, 0, 0)
  const spot = V(0, 0, 0)
  const gold = new THREE.Color(2.2, 1.6, 0.7)
  const silver = new THREE.Color(1.9, 2, 2.3)

  /** 飞到方位 angle 时在哪里。dip 是压低的程度（0 到 1），peak 是从月亮前面经过时该飞多高 */
  const place = (angle: number, dip: number, peak: number, out: THREE.Vector3) => {
    let off = (angle - moon.angle) % TAU
    if (off > Math.PI) off -= TAU
    else if (off < -Math.PI) off += TAU
    const high = THREE.MathUtils.lerp(CRUISE_H + 0.9 * Math.sin(angle * 3), peak, Math.exp(-((off / 0.5) ** 2)))
    const far = CRUISE_R + 2.5 * Math.sin(angle * 2 + 0.8)
    return out.copy(polar(angle, THREE.MathUtils.lerp(far, SWOOP_R, dip), THREE.MathUtils.lerp(high, SWOOP_H, dip)))
  }

  // 一开始在画面左边外面一点，进场后往右飞向月亮
  let angle = moon.angle + 1.15
  let gallop = 0
  let waving = 0
  let swoopAt = -1
  let swoopIn = 34
  let lastHeight: number | null = null
  let climb = 0

  return {
    group,
    /** 空投的礼物，要单独加进场景（它们落地以后不跟着雪橇走） */
    drops: drops.map((drop) => drop.group),
    hit,
    /** 礼物落地时调用，场景用它溅起一点雪 */
    onLand: null as ((at: THREE.Vector3) => void) | null,
    /** 此刻是不是正压低了掠过 */
    get low(): boolean {
      return swoopAt >= 0
    },
    /** 朝他招手：他也挥挥手 */
    wave() {
      waving = 2.8
    },
    /**
     * 零点的那一趟：从镜头看过去的左侧进场，压低了从树顶掠过。cameraAngle 是镜头此刻在树的哪个方向。
     * 这一下会把他挪到进场的位置上，所以只在零点星光爆闪的那一瞬间调用
     */
    flyby(cameraAngle: number) {
      angle = cameraAngle + Math.PI + 2
      swoopAt = 0
      lastHeight = null
      climb = 0
    },
    /** 从雪橇上丢下一份礼物，飘落到 target */
    drop(target: THREE.Vector3) {
      const drop = drops[nextDrop]
      nextDrop = (nextDrop + 1) % drops.length
      group.updateWorldMatrix(true, false)
      drop.from.copy(group.localToWorld(spot.set(0, 1.5, -0.6)))
      drop.to.copy(target)
      drop.age = 0
      drop.seconds = Math.max(1.5, (drop.from.y - target.y) / 2.6)
      drop.falling = true
      drop.group.visible = true
      drop.chute.scale.setScalar(0.01)
      drop.glow.visible = true
      drop.group.position.copy(drop.from)
    },

    update(dt: number, t: number, camera: THREE.Camera, sparks: Sparks, party: boolean) {
      // ---- 飞到哪里了 ----
      const cameraAngle = Math.atan2(camera.position.x, camera.position.z)
      if (swoopAt >= 0) {
        swoopAt += dt
        if (swoopAt >= SWOOP_SECONDS) {
          swoopAt = -1
          swoopIn = party ? 24 + Math.random() * 14 : 50 + Math.random() * 30
        }
      } else {
        swoopIn -= dt
        // 压低的那一段要落在镜头对面（树的后面）才看得见：飞到那之前大约 1.5 弧度的地方开始往下压
        let before = (angle - (cameraAngle + Math.PI + 1.5)) % TAU
        if (before > Math.PI) before -= TAU
        else if (before < -Math.PI) before += TAU
        if (swoopIn <= 0 && Math.abs(before) < 0.09) swoopAt = 0
      }
      const dip = swoopAt < 0 ? 0 : Math.sin((Math.PI * swoopAt) / SWOOP_SECONDS) ** 2
      // 从月亮前面经过时飞多高：在镜头看来正好挡在月亮上
      place(moon.angle, 0, CRUISE_H, spot)
      const reach = Math.hypot(spot.x - camera.position.x, spot.z - camera.position.z)
      const peak = THREE.MathUtils.clamp(camera.position.y + reach * Math.tan(moon.elevation) - SCALE, 10.5, 15.5)

      place(angle, dip, peak, here)
      // 往右飞：方位角是递减的。离树近的时候角速度大，保持差不多的飞行速度
      angle -= ((SPEED * (1 + 0.3 * dip)) / Math.hypot(here.x, here.z)) * dt
      place(angle, dip, peak, here)
      place(angle - 0.03, dip, peak, ahead)
      if (dt > 0 && lastHeight !== null) climb += ((here.y - lastHeight) / dt - climb) * Math.min(1, dt * 4)
      lastHeight = here.y
      group.position.copy(here)
      // 车头朝着前进的方向；爬升时抬头，转弯时往里侧倾
      group.rotation.set(-Math.atan2(climb, SPEED), Math.atan2(ahead.x - here.x, ahead.z - here.z), 0.14 + 0.2 * dip)

      // ---- 驯鹿奔跑 ----
      gallop += dt * (12 + 3 * dip)
      TEAM.forEach(([x, z], i) => {
        // 后一排比前一排慢半拍，整支队伍像一道波浪
        const phase = gallop - z * 0.5 + (x > 0 ? 0.45 : 0)
        const bob = 0.11 * Math.sin(phase - 0.6)
        deerMatrix.makeRotationX(0.09 * Math.sin(phase + 0.9)).setPosition(x, bob, z)
        bodies.setMatrixAt(i, deerMatrix)
        for (let leg = 0; leg < 4; leg++) {
          const front = leg < 2
          const side = leg % 2 ? 1 : -1
          // 前腿往前伸的时候后腿往后蹬，一伸一收；左右腿略微错开
          const swing = phase + (front ? 0 : Math.PI) + side * 0.3
          joint.makeRotationX(-0.8 * Math.sin(swing)).setPosition(side * hipX, hipY, front ? hipZ : -hipZ)
          upperMatrix.multiplyMatrices(deerMatrix, joint)
          uppers.setMatrixAt(i * 4 + leg, upperMatrix)
          // 腿往前收的时候小腿折起来
          joint.makeRotationX(1.2 * Math.max(0, Math.sin(swing + 1.1))).setPosition(0, -upper, 0)
          lowerMatrix.multiplyMatrices(upperMatrix, joint)
          lowers.setMatrixAt(i * 4 + leg, lowerMatrix)
        }
        if (i === TEAM.length - 1) nose.position.set(0, 1.32 + bob, z + 0.98)
      })
      bodies.instanceMatrix.needsUpdate = true
      uppers.instanceMatrix.needsUpdate = true
      lowers.instanceMatrix.needsUpdate = true
      nose.material.opacity = 0.75 + 0.25 * Math.sin(t * 5)

      // ---- 挥手 ----
      waving = Math.max(0, waving - dt)
      const raised = THREE.MathUtils.smoothstep(waving, 0, 0.35) * (1 - THREE.MathUtils.smoothstep(waving, 2.5, 2.8))
      arm.rotation.set(-1 * (1 - raised), 0, -raised * (2.55 + 0.38 * Math.sin(t * 10)))

      if (dt <= 0) return
      // ---- 滑板后面洒下一路金粉 ----
      group.updateWorldMatrix(true, false)
      for (let i = low ? 1 : 2; i > 0; i--) {
        group.localToWorld(spot.set(Math.random() < 0.5 ? -0.42 : 0.42, 0.1 + Math.random() * 0.2, -1.2 - Math.random() * 0.4))
        sparks.emit(spot, (Math.random() - 0.5) * 0.5, -0.2 - Math.random() * 0.5, (Math.random() - 0.5) * 0.5, Math.random() < 0.7 ? gold : silver, 1, 0.1 + Math.random() * 0.14, 1.3 + Math.random() * 1.4, 0.5, 1.2)
      }

      // ---- 飘落的礼物 ----
      for (const drop of drops) {
        if (!drop.falling) {
          // 落地以后降落伞瘪下去
          if (drop.chute.scale.x > 0.02) drop.chute.scale.multiplyScalar(Math.exp(-dt * 5))
          continue
        }
        drop.age += dt
        const u = Math.min(1, drop.age / drop.seconds)
        const glide = u * u * (3 - 2 * u)
        const sway = Math.sin(drop.age * 1.9 + drop.seconds) * 0.35 * (1 - u)
        drop.group.position.set(
          THREE.MathUtils.lerp(drop.from.x, drop.to.x, glide) + sway,
          THREE.MathUtils.lerp(drop.from.y, drop.to.y, u),
          THREE.MathUtils.lerp(drop.from.z, drop.to.z, glide),
        )
        drop.group.rotation.set(sway * 0.3, drop.age * 0.6, -sway * 0.4)
        drop.chute.scale.setScalar(Math.min(1, drop.age * 2.5))
        if (Math.random() < 0.5) sparks.emit(drop.group.position, (Math.random() - 0.5) * 0.4, 0.3, (Math.random() - 0.5) * 0.4, gold, 1, 0.07, 0.9, 0.3, 1)
        if (u >= 1) {
          drop.falling = false
          drop.glow.visible = false
          drop.group.rotation.set(0, drop.age * 0.6, 0)
          this.onLand?.(drop.to)
        }
      }
    },
  }
}
