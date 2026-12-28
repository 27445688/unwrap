import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { seeded } from '../../../scene/util'
import { TAU, TONE, UNREFLECTED, glowSprite, graded, type GlowSpot } from '../../common'

// 三种灯笼：远处成串挂着的（一张小画）、近处垂在眼前的大红灯笼、飘在天上的孔明灯

function blank(w: number, h: number) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  return { canvas, g: canvas.getContext('2d')! }
}

/** 成串的红灯笼远看的样子：扁圆的红纱，竖着几道骨，上下金色的盖，垂着穗子 */
export function lanternTexture(): THREE.CanvasTexture {
  const { canvas, g } = blank(128, 128)
  const body = g.createRadialGradient(64, 60, 3, 64, 56, 34)
  body.addColorStop(0, '#ffc65a')
  body.addColorStop(0.35, '#ff5a1e')
  body.addColorStop(0.8, '#d81e0a')
  body.addColorStop(1, '#8a0e06')
  g.fillStyle = body
  g.beginPath()
  g.ellipse(64, 55, 31, 26, 0, 0, TAU)
  g.fill()
  g.strokeStyle = 'rgba(110, 8, 4, 0.6)'
  g.lineWidth = 1.6
  for (const rx of [8, 18, 26]) {
    g.beginPath()
    g.ellipse(64, 55, rx, 26, 0, 0, TAU)
    g.stroke()
  }
  g.fillStyle = '#ffc24a'
  g.fillRect(50, 25, 28, 6)
  g.fillRect(50, 79, 28, 6)
  g.fillRect(62.5, 12, 3, 14)
  g.strokeStyle = '#e8451e'
  g.lineWidth = 2
  for (const x of [-6, -2, 2, 6]) {
    g.beginPath()
    g.moveTo(64 + x * 0.5, 85)
    g.lineTo(64 + x, 110)
    g.stroke()
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

/** 漂在水上的河灯：一朵莲花托着一点烛火 */
export function lotusTexture(): THREE.CanvasTexture {
  const { canvas, g } = blank(128, 128)
  const petal = (angle: number, length: number, width: number, inner: string, outer: string) => {
    g.save()
    g.translate(64, 78)
    g.rotate(angle)
    const fill = g.createLinearGradient(0, 0, 0, -length)
    fill.addColorStop(0, inner)
    fill.addColorStop(1, outer)
    g.fillStyle = fill
    g.beginPath()
    g.moveTo(0, 4)
    g.quadraticCurveTo(-width, -length * 0.45, 0, -length)
    g.quadraticCurveTo(width, -length * 0.45, 0, 4)
    g.fill()
    g.restore()
  }
  for (const a of [-1.5, 1.5, -1.05, 1.05]) petal(a, 44, 20, '#ffd9a0', '#c84a6a')
  for (const a of [-0.62, 0.62, 0]) petal(a, 38, 20, '#ffe9b8', '#e8708a')
  const flame = g.createRadialGradient(64, 62, 1, 64, 62, 17)
  flame.addColorStop(0, '#ffffff')
  flame.addColorStop(0.4, '#ffe08a')
  flame.addColorStop(1, 'rgba(255, 160, 60, 0)')
  g.fillStyle = flame
  g.fillRect(40, 38, 48, 48)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

/**
 * 一批挂着的灯笼（或者漂着的河灯）：每一盏是一张小画加一圈光晕。近了看得出形状，远了自然缩成一个光点。
 * spot 的 size 是连同光晕一共多大，color 是光晕的颜色。整体的亮度可以用 gain 调
 */
export function lanternPoints(
  spots: GlowSpot[],
  map: THREE.Texture,
  uniforms: { uTime: { value: number }; uScale: { value: number } },
): { points: THREE.Points; gain: { value: number } } {
  const position = new Float32Array(spots.length * 3)
  const color = new Float32Array(spots.length * 3)
  const extra = new Float32Array(spots.length * 2)
  const tint = new THREE.Color()
  spots.forEach((spot, i) => {
    position.set([spot.p.x, spot.p.y, spot.p.z], i * 3)
    tint.set(spot.color)
    color.set([tint.r, tint.g, tint.b], i * 3)
    extra.set([spot.size * 1.9, Math.random() * TAU], i * 2)
  })
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
  geometry.setAttribute('aColor', new THREE.BufferAttribute(color, 3))
  geometry.setAttribute('aExtra', new THREE.BufferAttribute(extra, 2))
  const gain = { value: 1 }
  const points = new THREE.Points(
    geometry,
    new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uMap: { value: map }, uGain: gain },
      vertexShader: `
        attribute vec3 aColor;
        attribute vec2 aExtra;
        uniform float uTime;
        uniform float uScale;
        varying vec3 vColor;
        varying float vFlame;
        varying float vPixels;
        void main() {
          vColor = aColor;
          // 里面的烛火轻轻地晃
          vFlame = 0.88 + 0.12 * sin(uTime * 2.3 + aExtra.y) * sin(uTime * 3.7 + aExtra.y * 3.0);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          vPixels = clamp(aExtra.x * uScale / max(0.1, -mv.z), 4.0, 140.0);
          gl_PointSize = vPixels;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform float uGain;
        varying vec3 vColor;
        varying float vFlame;
        varying float vPixels;
        void main() {
          // 光点的坐标从上往下数，贴图从下往上数
          vec4 body = texture2D(uMap, vec2(gl_PointCoord.x, 1.0 - gl_PointCoord.y));
          float d = length(gl_PointCoord - vec2(0.5, 0.45)) * 2.0;
          // 太小了看不出形状，就让光晕占得多一些
          float small = 1.0 - smoothstep(8.0, 22.0, vPixels);
          float halo = pow(max(0.0, 1.0 - d), 2.2) * mix(0.42, 1.0, small);
          vec3 light = vColor * halo * (1.0 - body.a * 0.7);
          // 灯笼本身挡住后面的东西，光晕只往上加亮：预乘过的颜色，混合方式是“原样加上，再按不透明度盖住后面”
          vec3 col = (body.rgb * body.a * 1.2 + light) * uGain * vFlame;
          gl_FragColor = vec4(col, body.a);
          ${TONE}
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    }),
  )
  points.frustumCulled = false
  points.renderOrder = 3
  return { points, gain }
}

/** 灯笼面上的描金：前后各一个“福”，上下各一道云纹。只要形状，颜色在着色器里给 */
function giltTexture(): THREE.CanvasTexture {
  const { canvas, g } = blank(1024, 256)
  const font = "600 118px 'Unwrap Title', 'Songti SC', 'Noto Serif SC', 'STSong', 'SimSun', serif"
  const draw = () => {
    g.clearRect(0, 0, 1024, 256)
    g.fillStyle = g.strokeStyle = '#fff'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.font = font
    for (const x of [256, 768]) {
      g.fillText('福', x, 134)
      g.lineWidth = 4
      g.beginPath()
      g.arc(x, 128, 84, 0, TAU)
      g.stroke()
      g.lineWidth = 1.5
      g.beginPath()
      g.arc(x, 128, 91, 0, TAU)
      g.stroke()
    }
    // 上下两道如意云头
    g.lineWidth = 3
    for (const [y, flip] of [
      [20, 1],
      [236, -1],
    ]) {
      g.beginPath()
      for (let x = 0; x < 1024; x += 32) {
        g.moveTo(x, y)
        g.quadraticCurveTo(x + 8, y + 17 * flip, x + 16, y)
        g.quadraticCurveTo(x + 24, y - 11 * flip, x + 32, y)
      }
      g.stroke()
    }
  }
  draw()
  const texture = new THREE.CanvasTexture(canvas)
  texture.anisotropy = 4
  // 标题字体可能还没下载完：先用系统字体画，下载好了重画一遍
  void document.fonts.load(font, '福').then(() => {
    draw()
    texture.needsUpdate = true
  })
  return texture
}

/** 灯笼有多少根竹骨 */
const RIBS = 20

/** 近处的大红灯笼用的材质和形状，几只共用 */
export function bigLanternParts(dot: THREE.Texture, time: { value: number }) {
  // 红纱被竹骨撑起来，骨与骨之间微微凹进去；上下收口
  const rows = 22
  const profile = Array.from({ length: rows + 1 }, (_, i) => {
    const a = THREE.MathUtils.lerp(-1.18, 1.18, i / rows)
    return new THREE.Vector2(Math.pow(Math.cos(a), 0.82), Math.sin(a) * 0.86)
  })
  const silk = new THREE.LatheGeometry(profile, RIBS * 5)
  const { position } = silk.attributes
  for (let i = 0; i < position.count; i++) {
    const a = Math.atan2(position.getX(i), position.getZ(i))
    const dip = 1 - 0.035 * Math.abs(Math.sin((a * RIBS) / 2))
    position.setXYZ(i, position.getX(i) * dip, position.getY(i), position.getZ(i) * dip)
  }
  silk.computeVertexNormals()
  const glowing = { value: 1 }
  const red = new THREE.ShaderMaterial({
    uniforms: { uTime: time, uGilt: { value: giltTexture() }, uGlow: glowing },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vView;
      varying float vPhase;
      void main() {
        vUv = uv;
        vNormal = normalMatrix * normal;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vView = -mv.xyz;
        vPhase = modelMatrix[3].x;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uGlow;
      uniform sampler2D uGilt;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vView;
      varying float vPhase;
      void main() {
        float facing = clamp(dot(normalize(vNormal), normalize(vView)), 0.0, 1.0);
        // 烛火在正中偏下，隔着红纱透出来：中间亮成橙黄，往边上沉成深红
        float flame = 0.93 + 0.07 * sin(uTime * 2.1 + vPhase) * sin(uTime * 3.4 + vPhase * 2.0);
        float below = (vUv.y - 0.44) * 2.5;
        float core = exp(-below * below) * pow(facing, 1.7) * flame;
        vec3 col = mix(vec3(0.33, 0.012, 0.008), vec3(0.88, 0.085, 0.022), smoothstep(0.05, 0.75, core));
        col = mix(col, vec3(1.0, 0.36, 0.075), smoothstep(0.5, 1.0, core));
        // 竹骨：一道道细细的暗线，两边的纱略略发暗
        float px = fwidth(vUv.x * ${RIBS.toFixed(1)});
        float rib = abs(fract(vUv.x * ${RIBS.toFixed(1)}) - 0.5) * 2.0;
        col *= 1.0 - 0.3 * pow(rib, 5.0);
        col = mix(col, vec3(0.2, 0.01, 0.005), smoothstep(0.95 - px, 1.0, rib) * 0.75);
        // 描金的“福”和云纹
        float gilt = texture2D(uGilt, vUv).a;
        col = mix(col, vec3(1.05, 0.62, 0.16) * (0.5 + 0.62 * pow(facing, 0.7)), gilt * 0.94);
        gl_FragColor = vec4(col * uGlow, 1.0);
        ${TONE}
      }
    `,
  })

  // 上下的金盖、提手、珠子和穗子
  const GOLD: [number, number, number] = [0.92, 0.5, 0.13]
  const DARK: [number, number, number] = [0.3, 0.12, 0.03]
  const metal: THREE.BufferGeometry[] = []
  const ring = (r0: number, r1: number, h: number, y: number) => metal.push(graded(new THREE.CylinderGeometry(r1, r0, h, 28).translate(0, y, 0), DARK, GOLD, y - h / 2, y + h / 2))
  ring(0.47, 0.43, 0.09, 0.82)
  ring(0.4, 0.36, 0.07, 0.9)
  ring(0.43, 0.47, 0.09, -0.82)
  ring(0.3, 0.4, 0.08, -0.9)
  metal.push(graded(new THREE.TorusGeometry(0.11, 0.022, 6, 16).translate(0, 1.03, 0), GOLD, GOLD, 0, 1))
  metal.push(graded(new THREE.SphereGeometry(0.085, 12, 8).translate(0, -1.03, 0), [0.5, 0.2, 0.05], [1, 0.6, 0.2], -1.12, -0.94))
  metal.push(graded(new THREE.SphereGeometry(0.06, 10, 6).translate(0, -1.16, 0), [0.3, 0.02, 0.01], [0.8, 0.1, 0.04], -1.22, -1.1))
  // 穗子：一把红线，上面扎紧，往下微微散开
  const threads = 26
  for (let k = 0; k < threads; k++) {
    const a = (k / threads) * TAU
    const r = 0.035 + (k % 3) * 0.012
    const strand = new THREE.CylinderGeometry(0.009, 0.007, 0.92, 4, 3, true)
    const at = strand.attributes.position
    for (let i = 0; i < at.count; i++) {
      const down = 0.5 - at.getY(i) / 0.92
      const spread = r + down * down * 0.06
      at.setXYZ(i, at.getX(i) + Math.cos(a) * spread, at.getY(i) - 1.67, at.getZ(i) + Math.sin(a) * spread)
    }
    metal.push(graded(strand, [0.3, 0.012, 0.01], [0.85, 0.09, 0.03], -2.12, -1.25))
  }
  const fittings = mergeGeometries(metal)
  const plain = new THREE.MeshBasicMaterial({ vertexColors: true })
  return {
    glow: glowing,
    /** 一只灯笼，半径 s，中心在原点，“福”字朝 +z */
    make(s: number): THREE.Group {
      const group = new THREE.Group()
      // 贴图上两个“福”在四分之一和四分之三处：转过去让其中一个朝前
      const shell = new THREE.Mesh(silk, red)
      shell.rotation.y = -Math.PI / 2
      const body = new THREE.Group()
      body.add(shell, new THREE.Mesh(fittings, plain))
      body.scale.setScalar(s)
      const halo = glowSprite(dot, 0xff3a16, 0.34, s * 5)
      halo.renderOrder = 2
      // 光晕比灯笼大得多：点在光晕上不算点到灯笼，后面的龙和夜空才点得着
      halo.raycast = () => {}
      group.add(body, halo)
      // 挂在眼前的东西，水里照不出来
      group.traverse((object) => object.layers.set(UNREFLECTED))
      return group
    },
  }
}

/** 孔明灯：下面敞着口，火光把纸罩映得下亮上暗，纸上有人写了字 */
export function skyLanternMesh(count: number): THREE.InstancedMesh {
  const W = 384
  const H = 192
  const { canvas, g } = blank(W, H)
  const rng = seeded(18)
  const paper = g.createLinearGradient(0, H, 0, 0)
  paper.addColorStop(0, '#ffe09a')
  paper.addColorStop(0.1, '#ffb650')
  paper.addColorStop(0.42, '#f5731f')
  paper.addColorStop(0.85, '#a9360f')
  paper.addColorStop(1, '#6e1c08')
  g.fillStyle = paper
  g.fillRect(0, 0, W, H)
  // 几片纸糊起来的接缝，和纸面上深浅不匀的皱
  for (let k = 0; k < 6; k++) {
    g.fillStyle = 'rgba(90, 20, 4, 0.34)'
    g.fillRect(k * 64, 0, 2.5, H)
  }
  for (let k = 0; k < 70; k++) {
    g.strokeStyle = `rgba(${rng() < 0.5 ? '255, 214, 140' : '110, 28, 6'}, ${0.05 + rng() * 0.09})`
    g.lineWidth = 2 + rng() * 6
    const x = rng() * W
    const y = rng() * H
    g.beginPath()
    g.moveTo(x, y)
    g.quadraticCurveTo(x + rng() * 40 - 20, y + rng() * 30, x + rng() * 50 - 25, y + 30 + rng() * 50)
    g.stroke()
  }
  g.fillStyle = 'rgba(96, 20, 6, 0.72)'
  g.font = "700 50px 'Songti SC', 'STSong', 'Noto Serif SC', 'SimSun', serif"
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  ;['平安', '喜乐', '团圆'].forEach((word, k) => {
    ;[...word].forEach((char, i) => g.fillText(char, 64 + k * 128, 66 + i * 54))
  })
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.wrapS = THREE.RepeatWrapping
  map.anisotropy = 4
  // 下口收一点，肚子鼓在上半截，顶上圆圆地收拢
  const curve = new THREE.SplineCurve(
    [
      [0.52, -0.86],
      [0.74, -0.42],
      [0.92, 0.1],
      [0.93, 0.48],
      [0.74, 0.82],
      [0.38, 0.98],
      [0.001, 1.02],
    ].map(([r, y]) => new THREE.Vector2(r, y)),
  )
  const mesh = new THREE.InstancedMesh(new THREE.LatheGeometry(curve.getPoints(10), 15), new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide }), count)
  mesh.frustumCulled = false
  return mesh
}
