import * as THREE from 'three'
import { TONE } from '../../common'
import { GROUND } from './layout'

// 城市里所有的楼：墙、屋顶、楼顶上的杂物攒成一个网格，窗和灯全在着色器里画

/** 一扇窗在世界里的宽和高 */
const CELL_W = 2
const CELL_H = 2.6
/** 岸上的地面比水面高多少 */
export const QUAY = GROUND + 0.2
/** 照亮墙面的烟花最多有几朵 */
export const FLASHES = 3

/** 墙的样式 */
export const WALL = {
  /** 住宅和酒店：零星的暖色窗，有阳台 */
  home: 0,
  /** 写字楼：长条的窗，整层整层地亮着 */
  office: 1,
  /** 玻璃幕墙：映着夜空，竖着一道道框 */
  glass: 2,
  /** 临湖的老楼：石头的，被泛光灯从下往上打亮 */
  stone: 3,
  /** 没有窗的墙：楼顶的机房、水箱 */
  blank: 4,
  /** 屋顶：落了薄薄一层雪 */
  roof: 5,
  /** 尖顶、金字塔、穹顶：一道道棱和瓦缝，被脚下的灯打亮 */
  crown: 6,
} as const
export type Wall = (typeof WALL)[keyof typeof WALL]

/** 尖顶是什么料子、打什么颜色的灯 */
export const METAL = { gold: 0, teal: 1, rose: 2 } as const

/** 外墙灯光秀的花样。0 是没有 */
export const SHOW = { none: 0, rise: 1, wave: 2, sparkle: 3 } as const

interface Look {
  wall: Wall
  show?: number
  /** 屋顶的斜度：背湖那一边比临湖这一边高出多少 */
  slant?: number
}

export class Blocks {
  private position: number[] = []
  private normal: number[] = []
  private cell: number[] = []
  private look: number[] = []
  private index: number[] = []
  private rng: () => number

  constructor(rng: () => number) {
    this.rng = rng
  }

  /** 一面墙：底边从 a 到 b（从外面看是从左到右），两头各高到 ya、yb */
  private face(a: THREE.Vector3, b: THREE.Vector3, y0: number, ya: number, yb: number, from: number, look: [number, number, number]) {
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    const cells = Math.max(1, Math.round(length / CELL_W))
    const base = this.position.length / 3
    const nx = (a.z - b.z) / length
    const nz = (b.x - a.x) / length
    const floors = (Math.max(ya, yb) - QUAY) / CELL_H
    for (const [p, y, u] of [
      [a, y0, 0],
      [b, y0, cells],
      [a, ya, 0],
      [b, yb, cells],
    ] as const) {
      this.position.push(p.x, y, p.z)
      this.normal.push(nx, 0, nz)
      this.cell.push(from + u, (y - QUAY) / CELL_H)
      this.look.push(...look, floors)
    }
    this.index.push(base, base + 1, base + 2, base + 2, base + 1, base + 3)
    return cells
  }

  private lid(corners: THREE.Vector3[], heights: number[], seed: number) {
    const base = this.position.length / 3
    corners.forEach((p, i) => {
      this.position.push(p.x, heights[i], p.z)
      this.normal.push(0, 1, 0)
      this.cell.push(p.x, p.z)
      this.look.push(WALL.roof, seed, 0, 0)
    })
    for (let i = 1; i < corners.length - 1; i++) this.index.push(base, base + i + 1, base + i)
  }

  /** 一栋方楼：中心在 at，宽 w（沿湖岸）、进深 d，从 y0 到 y1，正面朝着湖心 */
  box(at: THREE.Vector3, angle: number, w: number, d: number, y0: number, y1: number, { wall, show = 0, slant = 0 }: Look) {
    const right = new THREE.Vector3(Math.cos(angle), 0, -Math.sin(angle))
    const back = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle))
    const corner = (u: number, v: number) => at.clone().addScaledVector(right, (u * w) / 2).addScaledVector(back, (v * d) / 2)
    // 左后、左前、右前、右后：从上往下看，和 polar 的角度反着转
    const ring = [corner(-1, 1), corner(-1, -1), corner(1, -1), corner(1, 1)]
    const tops = [y1 + slant, y1, y1, y1 + slant]
    this.shell(ring, y0, tops, wall, show)
  }

  /** 一栋多边形的楼（圆塔）：sides 条边 */
  prism(at: THREE.Vector3, r: number, sides: number, y0: number, y1: number, { wall, show = 0 }: Look) {
    const ring = Array.from({ length: sides }, (_, k) => {
      const a = (-k / sides) * Math.PI * 2
      return new THREE.Vector3(at.x + Math.sin(a) * r, 0, at.z + Math.cos(a) * r)
    })
    this.shell(ring, y0, ring.map(() => y1), wall, show)
  }

  /**
   * 往上收的顶：sides 条边，脚下的半径 r0（到角上），顶上的半径 r1。turn 是第一个角的方位。
   * 每一面有 seams 道竖棱。面要切成小格：直接用一整块梯形，棱会歪
   */
  crown(at: THREE.Vector3, sides: number, turn: number, [r0, r1]: readonly [number, number], [y0, y1]: readonly [number, number], metal: number, seams: number, rows = 5) {
    const seed = this.rng()
    const corner = (k: number) => new THREE.Vector3(Math.sin(turn + (k / sides) * Math.PI * 2), 0, Math.cos(turn + (k / sides) * Math.PI * 2))
    const p = new THREE.Vector3()
    for (let k = 0; k < sides; k++) {
      const a = corner(k)
      const b = corner(k + 1)
      const middle = a.clone().add(b).multiplyScalar(0.5)
      const slope = middle.clone().multiplyScalar(r1 - r0).setY(y1 - y0)
      const normal = b.clone().sub(a).cross(slope).normalize()
      const base = this.position.length / 3
      for (let row = 0; row <= rows; row++) {
        const v = row / rows
        for (let col = 0; col <= seams; col++) {
          p.copy(a).lerp(b, col / seams).multiplyScalar(r0 + (r1 - r0) * v)
          this.position.push(at.x + p.x, y0 + (y1 - y0) * v, at.z + p.z)
          this.normal.push(normal.x, normal.y, normal.z)
          this.cell.push(col, (y1 - y0) * v)
          this.look.push(WALL.crown, seed, metal, seams)
          if (row < rows && col < seams) {
            const i = base + row * (seams + 1) + col
            this.index.push(i, i + 1, i + seams + 1, i + seams + 1, i + 1, i + seams + 2)
          }
        }
      }
    }
  }

  private shell(ring: THREE.Vector3[], y0: number, tops: number[], wall: Wall, show: number) {
    const seed = this.rng()
    let from = Math.floor(this.rng() * 50)
    ring.forEach((_, i) => {
      const a = ring[(i + 1) % ring.length]
      const b = ring[i]
      from += this.face(a, b, y0, tops[(i + 1) % ring.length], tops[i], from, [wall, seed, show])
    })
    this.lid(ring, tops, seed)
  }

  build(uniforms: FacadeUniforms): THREE.Mesh {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3))
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3))
    geometry.setAttribute('aCell', new THREE.Float32BufferAttribute(this.cell, 2))
    geometry.setAttribute('aLook', new THREE.Float32BufferAttribute(this.look, 4))
    geometry.setIndex(this.index)
    return new THREE.Mesh(geometry, facadeMaterial(uniforms))
  }
}

export interface FacadeUniforms {
  uTime: { value: number }
  /** 灯光秀有多亮：读秒时收住，零点之后最亮 */
  uShow: { value: number }
  /** 全城的灯有多亮：读秒时压暗一点 */
  uCity: { value: number }
  /** 正在天上亮着的烟花：位置，和颜色乘以强度 */
  uFlashAt: { value: THREE.Vector3[] }
  uFlash: { value: THREE.Color[] }
}

export function facadeUniforms(time: { value: number }): FacadeUniforms {
  return {
    uTime: time,
    uShow: { value: 0.5 },
    uCity: { value: 1 },
    uFlashAt: { value: Array.from({ length: FLASHES }, () => new THREE.Vector3(0, 100, 0)) },
    uFlash: { value: Array.from({ length: FLASHES }, () => new THREE.Color(0, 0, 0)) },
  }
}

/**
 * 夜里城市的空气：离得越远，楼的轮廓越淡，越靠近地面越被街上的灯映亮。
 * 前后几排楼靠它分出层次，不然全是黑的，糊成一片
 */
export const AIR = `
  vec3 throughAir(vec3 col, float dist, float high) {
    float far = 1.0 - exp(-pow(max(dist - 45.0, 0.0) * 0.0043, 1.3));
    vec3 air = mix(vec3(0.105, 0.052, 0.075), vec3(0.016, 0.018, 0.066), smoothstep(-4.0, 40.0, high));
    return mix(col, air, far * 0.62);
  }
`

function facadeMaterial(uniforms: FacadeUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { ...uniforms },
    vertexShader: `
      attribute vec2 aCell;
      attribute vec4 aLook;
      varying vec2 vCell;
      flat varying vec4 vLook;
      varying vec3 vWorld;
      varying vec3 vFace;
      void main() {
        vCell = aCell;
        vLook = aLook;
        vWorld = position;
        vFace = normal;
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uShow;
      uniform float uCity;
      uniform vec3 uFlashAt[${FLASHES}];
      uniform vec3 uFlash[${FLASHES}];
      varying vec2 vCell;
      flat varying vec4 vLook;
      varying vec3 vWorld;
      varying vec3 vFace;
      ${AIR}
      float hash(vec2 p) {
        vec3 q = fract(vec3(p.xyx) * 0.1031);
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
      }
      vec3 hue(float h) {
        return clamp(abs(fract(h + vec3(0.0, 0.6667, 0.3333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
      }
      /** 正中一块方框，边缘按一个像素的宽度抹平，远看近看都不会锯齿 */
      float pane(vec2 f, vec2 half_, vec2 px) {
        vec2 d = 1.0 - smoothstep(half_ - px, half_ + px, abs(f - 0.5));
        return d.x * d.y;
      }
      void main() {
        int style = int(vLook.x + 0.5);
        float seed = vLook.y;
        float high = vWorld.y - ${QUAY.toFixed(2)};
        float dist = distance(cameraPosition, vWorld);
        vec3 wall;
        vec3 light = vec3(0.0);
        // 光从湖面那边偏左照过来：楼的几个面有明有暗，才看得出是立着的一栋
        vec2 inward = -normalize(vWorld.xz);
        vec3 sun = vec3(inward.x * 0.7 - inward.y * 0.62, 0.34, inward.y * 0.7 + inward.x * 0.62);
        float side = dot(vFace, sun) * 0.5 + 0.5;
        side = 0.32 + 1.05 * side * side;

        if (style == ${WALL.crown}) {
          vec2 px = fwidth(vCell) * 0.75 + 0.0001;
          float rise = vCell.y;
          float seam = abs(fract(vCell.x + 0.5) - 0.5);
          float rib = 1.0 - smoothstep(0.09, 0.09 + px.x * 1.5, seam);
          float course = 1.0 - smoothstep(0.06, 0.06 + px.y * 1.5, abs(fract(rise / 1.15) - 0.5) * 1.15);
          // 面与面相接的脊上嵌着灯条
          float hip = 1.0 - smoothstep(0.07, 0.07 + px.x * 1.5, min(vCell.x, vLook.w - vCell.x));
          int metal = int(vLook.z + 0.5);
          wall = metal == ${METAL.gold} ? vec3(0.86, 0.5, 0.17) : metal == ${METAL.teal} ? vec3(0.15, 0.5, 0.56) : vec3(0.44, 0.26, 0.56);
          vec3 lamp = metal == ${METAL.gold} ? vec3(1.0, 0.7, 0.36) : metal == ${METAL.teal} ? vec3(0.55, 0.95, 1.0) : vec3(1.0, 0.5, 0.88);
          wall *= (1.0 - 0.5 * course) * (0.85 + 0.35 * rib) * (0.86 + 0.28 * hash(floor(vec2(vCell.x, rise / 1.15 + 0.5)) + seed * 37.0));
          light = wall * lamp * (0.13 + 1.05 * exp(-rise * 0.21)) * side;
          light += lamp * hip * (0.35 + 0.55 * exp(-rise * 0.1));
          light *= uCity;
        } else if (style == ${WALL.roof}) {
          // 屋顶：薄薄一层雪，映着天光；边上一圈女儿墙，颜色深一点
          float patchy = hash(floor(vCell * 0.45) + seed * 31.0);
          wall = mix(vec3(0.2, 0.22, 0.3), vec3(0.3, 0.33, 0.43), patchy);
          light = wall * 0.16;
        } else if (style == ${WALL.blank}) {
          wall = vec3(0.16, 0.16, 0.2);
          light = wall * 0.12;
        } else {
          vec2 px = fwidth(vCell) * 0.75 + 0.0001;
          vec2 id = floor(vCell);
          vec2 f = vCell - id;
          float r = hash(id + seed * 311.0);
          float r2 = hash(id * 1.31 + seed * 97.0 + 7.0);
          float r3 = hash(id * 2.17 + seed * 53.0 + 3.0);
          // 有几扇窗的灯过一阵开、过一阵关
          if (r2 > 0.9) r = hash(vec2(r3 * 90.0, floor(uTime * 0.11 + r3 * 9.0)));
          vec3 warm = mix(vec3(1.0, 0.6, 0.26), vec3(1.0, 0.8, 0.52), r3);
          vec3 cool = vec3(0.66, 0.8, 1.0);

          if (style == ${WALL.home}) {
            wall = mix(vec3(0.24, 0.2, 0.19), vec3(0.17, 0.19, 0.25), step(0.5, seed));
            float w = pane(f, vec2(0.31, 0.29), px);
            // 天花板上的灯：窗的上半截亮，下半截暗；有的拉着半边窗帘
            float inside = mix(0.45, 1.0, smoothstep(0.2, 0.8, f.y)) * (r2 > 0.55 && r2 < 0.75 ? mix(0.4, 1.0, step(0.5, f.x)) : 1.0);
            light += (r2 < 0.8 ? warm : cool) * w * step(r, 0.42) * inside * (0.35 + 1.05 * r3);
            // 阳台的栏板接着楼里的光
            float ledge = 1.0 - smoothstep(0.17 - px.y, 0.17 + px.y, f.y);
            wall *= 1.0 + 0.8 * ledge;
            wall *= 1.0 - 0.5 * w * step(0.4, r);
          } else if (style == ${WALL.office}) {
            wall = mix(vec3(0.14, 0.16, 0.22), vec3(0.2, 0.2, 0.23), seed);
            float w = pane(f, vec2(0.47, 0.33), px);
            bool busy = hash(vec2(id.y, seed * 57.0)) < 0.32;
            float on = step(r, busy ? 0.92 : 0.12);
            light += mix(cool, warm, step(0.72, fract(seed * 7.0 + r2 * 0.4))) * w * on * (busy ? 0.6 + 0.6 * r3 : 0.25 + 0.6 * r3) * mix(0.7, 1.0, f.y);
            wall *= 1.0 - 0.55 * w * (1.0 - on);
          } else if (style == ${WALL.glass}) {
            // 玻璃映着天边的光，上下深浅不一，几块之间略有错开
            float sheen = 0.5 + 0.5 * sin(vWorld.y * 0.07 + hash(floor(vCell * 0.25) + seed) * 1.6 + seed * 6.0);
            wall = mix(vec3(0.05, 0.07, 0.14), vec3(0.2, 0.2, 0.36), sheen);
            light += wall * 0.05;
            float w = pane(f, vec2(0.43, 0.46), px);
            float on = step(r, 0.2);
            light += mix(vec3(0.5, 0.78, 0.95), warm, step(0.45, r2)) * w * on * (0.25 + 0.85 * r3);
            // 竖框
            light += vec3(0.05, 0.07, 0.11) * smoothstep(0.45 - px.x, 0.45 + px.x, abs(f.x - 0.5));
          } else {
            // 老楼：每五层一段，灯从每段的脚下往上打，越往上越暗。柱子亮，窗洞暗
            wall = vec3(0.62, 0.48, 0.3);
            float rise = fract(vCell.y / 5.0) * 5.0;
            float flood = 0.13 + 0.62 * exp(-rise * 0.62);
            float w = pane(f, vec2(0.25, 0.36), px);
            float pillar = smoothstep(0.36 - px.x, 0.36 + px.x, abs(f.x - 0.5));
            float cornice = 1.0 - smoothstep(0.18, 0.32, rise) + smoothstep(vLook.w - 0.5, vLook.w - 0.3, vCell.y);
            vec3 stone = vec3(1.0, 0.6, 0.24) * flood * (0.5 + 0.55 * pillar + 0.6 * min(cornice, 1.0));
            light += stone * side * (1.0 - w) * 0.72;
            light += warm * w * step(r, 0.42) * (0.4 + 0.9 * r3);
          }

          // 临街的一层是铺面：大块的橱窗，上面一道招牌
          if (id.y < 0.5) {
            vec2 shop = vec2(fract(vCell.x * 0.5), f.y);
            float which = hash(vec2(floor(vCell.x * 0.5), seed * 71.0));
            vec3 neon = which < 0.55 ? vec3(1.0, 0.74, 0.42) : which < 0.7 ? vec3(1.0, 0.93, 0.82) : which < 0.8 ? vec3(1.0, 0.32, 0.36) : which < 0.9 ? vec3(0.35, 0.85, 1.0) : vec3(0.7, 0.4, 1.0);
            float window_ = pane(shop, vec2(0.44, 0.3), vec2(px.x * 0.5, px.y));
            light = light * 0.2 + mix(vec3(1.0, 0.72, 0.42), neon, 0.4) * window_ * (0.4 + 0.8 * hash(vec2(which, seed)));
            light += neon * (1.0 - smoothstep(0.06 - px.y, 0.06 + px.y, abs(f.y - 0.9))) * 0.9 * step(0.25, which);
          }

          // 外墙的灯光秀：灯条沿着竖框
          int show = int(vLook.z + 0.5);
          if (show > 0 && high > 6.0) {
            float strip = smoothstep(0.42 - px.x, 0.42 + px.x, abs(f.x - 0.5));
            float t = uTime * 0.55;
            float glow;
            vec3 tint;
            if (show == ${SHOW.rise}) {
              // 一道道光从楼脚往上蹿
              glow = 0.5 + 0.5 * sin(vWorld.y * 0.16 - t * 3.4 + seed * 6.28);
              glow *= glow * glow;
              tint = mix(vec3(1.0, 0.66, 0.25), vec3(1.0, 0.9, 0.7), glow);
            } else if (show == ${SHOW.wave}) {
              // 彩带斜着流过整面墙
              glow = 0.25 + 0.75 * (0.5 + 0.5 * sin(vWorld.y * 0.11 + vCell.x * 0.55 - t * 2.2));
              tint = hue(vWorld.y * 0.006 - t * 0.05 + seed);
            } else {
              // 满墙的星点一亮一灭
              float at = hash(id + 13.0 + floor(t * 2.4 + r * 6.0));
              glow = step(0.72, at) * (0.5 + 0.5 * at);
              tint = mix(vec3(0.6, 0.8, 1.0), vec3(1.0, 0.95, 0.85), r2);
            }
            light += tint * strip * glow * uShow * 1.5;
          }
          light *= uCity;
        }

        // 天光，和街灯在墙脚映出来的一片暖
        if (style != ${WALL.roof}) wall *= side;
        vec3 col = wall * vec3(0.045, 0.05, 0.105) + light;
        if (style != ${WALL.roof}) col += wall * vec3(1.0, 0.55, 0.24) * exp(-max(high, 0.0) * 0.26) * 0.5 * uCity;
        // 天上炸开的烟花把墙面映亮一下
        for (int i = 0; i < ${FLASHES}; i++) {
          vec3 l = uFlashAt[i] - vWorld;
          float d = length(l);
          col += wall * uFlash[i] * max(dot(vFace, l) / d, 0.0) * pow(max(d, 1.0), -1.4) * 0.14;
        }
        gl_FragColor = vec4(throughAir(col, dist, high), 1.0);
        ${TONE}
      }
    `,
  })
}
