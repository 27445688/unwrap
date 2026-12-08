import { useSyncExternalStore } from 'react'
import type { HolidayId } from './holidays'
import { Throttle } from './soundmix'

// 音效。默认关闭，访客自己点开，选择记在这台设备上。
// 浏览器（包括微信）不允许没点过屏幕就出声：开关本身就是一次点击；之后再来，第一次点屏幕时接上。
// iPhone 拨到静音时 Web Audio 不出声，这正是我们要的，不去绕过它。

/** 一种声音可以有几个录音，每次随机挑一个，听起来不重复 */
const FILES = {
  boom: ['boom-1', 'boom-2', 'boom-3', 'boom-4'],
  'boom-big': ['boom-big-1', 'boom-big-2'],
  crackle: ['crackle'],
  bell: ['bell'],
  sleigh: ['sleigh'],
  cheer: ['cheer'],
  firecrackers: ['firecrackers'],
  gong: ['gong'],
  drums: ['drums'],
  whistle: ['whistle'],
  chime: ['chime'],
  paper: ['paper'],
} as const
export type SoundName = keyof typeof FILES

/** 每种声音的基准音量。文件的峰值都差不多，这里定的是它们之间谁该响、谁该轻 */
const VOLUME: Record<SoundName, number> = {
  boom: 0.55,
  'boom-big': 0.7,
  crackle: 0.3,
  bell: 0.8,
  sleigh: 0.5,
  cheer: 0.45,
  firecrackers: 0.6,
  gong: 0.7,
  drums: 0.65,
  whistle: 0.4,
  chime: 0.45,
  paper: 0.5,
}

/** 哪个节日用得上哪些声音：开了声音之后先把它们下载好 */
const NEEDED: Record<HolidayId, SoundName[]> = {
  christmas: ['boom', 'boom-big', 'crackle', 'chime', 'paper', 'sleigh', 'whistle'],
  newyear: ['boom', 'boom-big', 'crackle', 'chime', 'paper', 'bell', 'cheer'],
  spring: ['boom', 'boom-big', 'crackle', 'chime', 'paper', 'firecrackers', 'gong', 'drums'],
}

// 音频文件按需下载：没开声音的访客一个也不会下载
const urls = import.meta.glob<string>('../assets/sounds/*.mp3', { query: '?url', import: 'default' })

const KEY = 'unwrap:sound'
const listeners = new Set<() => void>()
let on = false
try {
  on = localStorage.getItem(KEY) === '1'
} catch {
  // 读不了就当没开
}

let context: AudioContext | null = null
let master: GainNode | null = null
let meter: AnalyserNode | null = null
const buffers = new Map<string, AudioBuffer>()
const loading = new Map<string, Promise<void>>()
const throttle = new Throttle(0.045, 7)
/** 一共响过多少声（开发时核对用） */
let played = 0

function audio(): AudioContext | null {
  if (!on) return null
  if (!context) {
    const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Context) return null
    context = new Context()
    // 总音量后面接一个限幅：几十个声音叠在一起也不会爆音
    const limiter = context.createDynamicsCompressor()
    limiter.threshold.value = -12
    limiter.knee.value = 8
    limiter.ratio.value = 14
    limiter.attack.value = 0.003
    limiter.release.value = 0.25
    master = context.createGain()
    master.gain.value = 0.8
    meter = context.createAnalyser()
    meter.fftSize = 2048
    master.connect(limiter).connect(meter).connect(context.destination)
  }
  return context
}

/** 在用户的一次点击里调用：让浏览器允许出声 */
function unlock() {
  const ctx = audio()
  if (ctx && ctx.state !== 'running' && !document.hidden) void ctx.resume()
}

async function load(file: string) {
  const ctx = audio()
  const find = urls[`../assets/sounds/${file}.mp3`]
  if (!ctx || !find || buffers.has(file)) return
  const data = await (await fetch(await find())).arrayBuffer()
  buffers.set(file, await ctx.decodeAudioData(data))
}

function ensure(file: string) {
  if (buffers.has(file) || loading.has(file)) return
  loading.set(
    file,
    load(file)
      .catch(() => {
        // 下载或解码失败：这个声音就不响，不影响别的
      })
      .finally(() => loading.delete(file)),
  )
}

/** 把这个节日用得上的声音先下载好（没开声音时什么也不做） */
export function preloadSounds(holiday: HolidayId) {
  if (!on) return
  for (const name of NEEDED[holiday]) for (const file of FILES[name]) ensure(file)
}

export interface PlayOptions {
  /** 相对这种声音基准音量的倍数 */
  volume?: number
  /** 播放速度，同时改变音高：1 是原样 */
  rate?: number
  /** 左右声道：-1 最左，1 最右 */
  pan?: number
  /** 晚多少秒才响 */
  delay?: number
}

export function playSound(name: SoundName, options: PlayOptions = {}) {
  const ctx = audio()
  if (!ctx || !master || ctx.state !== 'running') return
  const files = FILES[name]
  const file = files[Math.floor(Math.random() * files.length)]
  const buffer = buffers.get(file)
  if (!buffer) {
    // 还没下载好：这一声不响，顺手去下载，下次就有了
    ensure(file)
    return
  }
  if (!throttle.take(name, ctx.currentTime)) return
  const source = ctx.createBufferSource()
  source.buffer = buffer
  source.playbackRate.value = options.rate ?? 1
  const gain = ctx.createGain()
  gain.gain.value = VOLUME[name] * (options.volume ?? 1)
  source.connect(gain)
  if (options.pan && ctx.createStereoPanner) {
    const panner = ctx.createStereoPanner()
    panner.pan.value = Math.max(-1, Math.min(1, options.pan))
    gain.connect(panner).connect(master)
  } else {
    gain.connect(master)
  }
  source.onended = () => throttle.done(name)
  source.start(ctx.currentTime + (options.delay ?? 0))
  played++
}

/** 读秒的滴答：一声很短的提示音，不用录音。last 是零点前的最后一秒，音高一些 */
export function playTick(last: boolean) {
  const ctx = audio()
  if (!ctx || !master || ctx.state !== 'running') return
  const tone = ctx.createOscillator()
  tone.frequency.value = last ? 1320 : 880
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0.0001, ctx.currentTime)
  gain.gain.exponentialRampToValueAtTime(0.16, ctx.currentTime + 0.008)
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + (last ? 0.5 : 0.16))
  tone.connect(gain).connect(master)
  tone.start()
  tone.stop(ctx.currentTime + 0.55)
  played++
}

export function setSoundOn(next: boolean) {
  on = next
  try {
    localStorage.setItem(KEY, next ? '1' : '0')
  } catch {
    // 存不了：这次打开页面期间仍然有效
  }
  if (next) unlock()
  else void context?.suspend()
  listeners.forEach((listener) => listener())
}

export function useSoundOn(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => on,
  )
}

// 上次开着声音的访客：这次第一次点屏幕或按键时接上
if (on) {
  const first = () => {
    unlock()
    window.removeEventListener('pointerdown', first, true)
    window.removeEventListener('keydown', first, true)
  }
  window.addEventListener('pointerdown', first, true)
  window.addEventListener('keydown', first, true)
}
// 切到别的标签页就停，切回来再接上
document.addEventListener('visibilitychange', () => {
  if (!context || !on) return
  if (document.hidden) void context.suspend()
  else void context.resume()
})

// 开发时核对用：__sound.level() 是此刻输出的音量（0 是没声），__sound.played() 是一共响过多少声
if (import.meta.env.DEV) {
  Object.assign(window, {
    __sound: {
      played: () => played,
      state: () => context?.state ?? 'none',
      loaded: () => [...buffers.keys()].sort(),
      level: () => {
        if (!meter) return 0
        const samples = new Float32Array(meter.fftSize)
        meter.getFloatTimeDomainData(samples)
        return Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length)
      },
      peak: () => {
        if (!meter) return 0
        const samples = new Float32Array(meter.fftSize)
        meter.getFloatTimeDomainData(samples)
        return samples.reduce((max, v) => Math.max(max, Math.abs(v)), 0)
      },
    },
  })
}
