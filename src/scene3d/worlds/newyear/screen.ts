import * as THREE from 'three'
import { TONE, shaded, tinted } from '../../common'
import { AIR } from './facade'

// 临湖大楼上的大屏幕：平时写着年份和“新年快乐”，背后流光溢彩、放着烟花；读秒时显示数字

/** 屏幕有多宽、多高 */
const W = 34
const H = 17

/** 屏幕上的字：白字黑底，颜色在着色器里上 */
function makeCaption(year: string) {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 512
  const g = canvas.getContext('2d')!
  const texture = new THREE.CanvasTexture(canvas)
  texture.anisotropy = 4
  const write = (text: string, size: number, y: number) => {
    g.font = `900 ${size}px 'Arial Black', 'PingFang SC', 'Microsoft YaHei', 'Helvetica Neue', Arial, sans-serif`
    g.fillText(text, 512, y)
  }
  let showing: string | null | undefined
  /** digit 给了就显示这个数字，不给就是平时的画面 */
  const show = (digit: string | null) => {
    if (digit === showing) return
    showing = digit
    g.fillStyle = '#000'
    g.fillRect(0, 0, 1024, 512)
    g.fillStyle = '#fff'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    if (digit) write(digit, 430, 276)
    else {
      write(year, 250, 205)
      write('新年快乐', 92, 392)
    }
    texture.needsUpdate = true
  }
  show(null)
  return { texture, show }
}

export function buildScreen(year: string, time: { value: number }) {
  const caption = makeCaption(year)
  /** 读秒读到几（带小数）；平时是 0 */
  const count = { value: 0 }
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: time, uCount: count, uMap: { value: caption.texture } },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() {
        vUv = uv;
        vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uCount;
      uniform sampler2D uMap;
      varying vec2 vUv;
      varying vec3 vWorld;
      ${AIR}
      float hash(vec2 p) {
        vec3 q = fract(vec3(p.xyx) * 0.1031);
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
      }
      /** 屏幕里的一朵烟花：隔几秒换个地方、换个颜色再炸一次 */
      vec3 burst(vec2 p, float which) {
        float t = uTime / 2.8 + which * 0.31;
        float turn = floor(t);
        float age = fract(t);
        vec2 d = p - vec2(0.2 + 1.6 * hash(vec2(turn, which)), 0.35 + 0.5 * hash(vec2(which + 5.0, turn)));
        float r = length(d);
        float reach = 0.36 * (1.0 - exp(-age * 4.5));
        // 一根根从中间射出去的火星，头上最亮
        float spoke = abs(fract(atan(d.y, d.x + 0.0001) / 6.2831853 * 20.0) - 0.5) * 2.0;
        float trail = smoothstep(reach - 0.2, reach, r) * (1.0 - smoothstep(reach, reach + 0.02, r));
        float hueAt = hash(vec2(turn + 9.0, which));
        vec3 tint = hueAt < 0.4 ? vec3(1.0, 0.72, 0.25) : hueAt < 0.7 ? vec3(0.4, 0.95, 1.0) : vec3(1.0, 0.5, 0.75);
        return tint * smoothstep(0.35, 0.95, spoke) * trail * (1.0 - age) * 1.5;
      }
      void main() {
        // 灯珠：背景按一颗颗灯珠取色，走近了看得出是一块屏
        vec2 cells = vec2(136.0, 68.0);
        vec2 bead = vUv * cells;
        vec2 at = (floor(bead) + 0.5) / cells;
        vec2 p = vec2(at.x * 2.0, at.y);
        float flow = at.x * 0.75 - at.y * 0.4 + 0.07 * sin(at.y * 7.0 + uTime * 0.8) - uTime * 0.035;
        float k = 0.5 + 0.5 * sin(flow * 6.2831853);
        vec3 back = mix(mix(vec3(0.95, 0.03, 0.26), vec3(0.24, 0.04, 0.9), smoothstep(0.05, 0.5, k)), vec3(0.015, 0.22, 0.95), smoothstep(0.55, 0.98, k));
        back *= 0.4 + 0.25 * at.y;
        for (int i = 0; i < 4; i++) back += burst(p, float(i));
        // 往下飘的彩纸
        vec2 fall = vec2(at.x * 34.0, at.y * 17.0 + uTime * 1.6);
        vec2 id = floor(fall);
        float chip = hash(id);
        back += step(0.93, chip) * step(length(fract(fall) - 0.5), 0.3) * (0.55 + 0.45 * sin(uTime * 5.0 + chip * 60.0)) * vec3(1.0, 0.85, 0.5) * 0.5;

        if (uCount > 0.0) {
          // 读秒：底色沉下去，每一秒从正中荡开一圈光
          float r = length(p - vec2(1.0, 0.5));
          float beat = 1.0 - fract(uCount);
          float ring = (r - beat * 1.3) * 12.0;
          back = mix(vec3(0.05, 0.015, 0.16), vec3(0.32, 0.05, 0.6), exp(-r * 2.4)) + vec3(0.5, 0.3, 1.0) * exp(-ring * ring) * (1.0 - beat);
        }
        // 灯珠之间的缝
        vec2 gap = abs(fract(bead) - 0.5);
        float fine = clamp(1.0 - fwidth(bead.x) * 1.4, 0.0, 1.0);
        back *= 1.0 - 0.45 * fine * smoothstep(0.3, 0.5, max(gap.x, gap.y));

        // 字：先垫一圈暗影，免得和背景混在一起
        float ink = texture2D(uMap, vUv).r;
        float shade = texture2D(uMap, vUv + vec2(-0.004, 0.009)).r;
        vec3 text = mix(vec3(1.0, 0.82, 0.42), vec3(1.0, 0.97, 0.9), smoothstep(0.25, 0.75, vUv.y));
        vec3 col = mix(back * (1.0 - 0.6 * shade), text * 1.12, smoothstep(0.35, 0.65, ink));

        // 四边一圈跑马灯
        vec2 m = vUv * vec2(${W.toFixed(1)}, ${H.toFixed(1)});
        vec2 e = min(m, vec2(${W.toFixed(1)}, ${H.toFixed(1)}) - m);
        float along = (e.x < e.y ? m.y : m.x) / 0.85;
        float bulb = 1.0 - smoothstep(0.14, 0.32, length(vec2(min(e.x, e.y) - 0.45, (fract(along) - 0.5) * 0.85)));
        float lit = 0.35 + 0.95 * step(0.5, fract(floor(along) / 4.0 + uTime * 0.9));
        col = mix(col, vec3(0.02, 0.02, 0.03), 1.0 - smoothstep(0.82, 0.9, min(e.x, e.y)));
        col += vec3(1.0, 0.7, 0.36) * bulb * lit;
        gl_FragColor = vec4(mix(col, throughAir(col, distance(cameraPosition, vWorld), vWorld.y), 0.45), 1.0);
        ${TONE}
      }
    `,
  })

  const group = new THREE.Group()
  group.add(new THREE.Mesh(new THREE.PlaneGeometry(W, H), material))
  // 屏幕后面的箱体
  const frame = shaded(tinted(new THREE.BoxGeometry(W + 0.9, H + 0.9, 0.7).translate(0, 0, -0.65), new THREE.Color(0.1, 0.1, 0.15)), new THREE.Vector3(-0.6, 0.4, 0.7))
  group.add(new THREE.Mesh(frame, new THREE.MeshBasicMaterial({ vertexColors: true })))
  return { group, count, show: caption.show }
}
