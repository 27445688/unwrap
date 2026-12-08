import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { holidayOf, type HolidayId } from '../lib/holidays'
import { prefersReducedMotion } from '../lib/motion'
import { has3D } from '../scene3d/loaders'
import type { Stage3D } from '../scene3d/stage'
import { createChristmas } from './christmas'
import { Engine, type Scene } from './engine'
import { releaseActiveScene, setActiveScene } from './input'
import { createNewYear } from './newyear'
import { createSpring } from './spring'

/** 首屏文字块的右边缘、下边缘，和场景主体的脚最低能落到哪里（视口像素） */
export interface ContentBox {
  right: number
  bottom: number
  floor: number
}

const SCENES: Record<HolidayId, () => Scene> = {
  christmas: createChristmas,
  newyear: createNewYear,
  spring: createSpring,
}

// 开发和排查时可以用 ?scene=2d 强制走平面场景
const supports3D = () =>
  typeof WebGL2RenderingContext !== 'undefined' && new URLSearchParams(window.location.search).get('scene') !== '2d'

// three.js 体积不小，单独成块。页面一加载就开始下载，不等组件挂载
const stageModule = supports3D() ? import('../scene3d/stage') : null

/** 三维场景：整页只用一块画布、一个渲染器，切节日时在里面换世界 */
function Scene3D({
  holiday,
  quiet,
  gifts,
  content,
  onFail,
}: {
  /** null：这个节日还没有三维场景，暂时让位给平面场景 */
  holiday: HolidayId | null
  quiet: boolean
  gifts: number
  content: ContentBox | null
  onFail: () => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const stage = useRef<Stage3D | null>(null)
  const [ready, setReady] = useState(false)
  const fail = useEffectEvent(onFail)

  useEffect(() => {
    let cancelled = false
    let created: Stage3D | null = null
    ;(stageModule ?? import('../scene3d/stage'))
      .then(({ Stage3D }) => {
        if (cancelled) return
        created = new Stage3D(canvas.current!, { animated: !prefersReducedMotion(), onSlow: () => fail() })
        stage.current = created
        setReady(true)
      })
      .catch(() => fail())
    return () => {
      cancelled = true
      stage.current = null
      if (!created) return
      releaseActiveScene(created)
      created.destroy()
    }
  }, [])

  useEffect(() => {
    const current = stage.current
    if (!ready || !current) return
    if (holiday) {
      // 场景要知道离零点还有多久、今天是不是这个节日
      const { startMs, endMs } = holidayOf(holiday)
      current.setSchedule(startMs, endMs)
      setActiveScene(current)
    }
    current.show(holiday).catch(() => fail())
  }, [holiday, ready])

  useEffect(() => {
    stage.current?.setQuiet(quiet)
  }, [quiet, ready])

  useEffect(() => {
    stage.current?.setGifts(gifts)
  }, [gifts, ready])

  useEffect(() => {
    if (content) stage.current?.setContentBox(content.right, content.bottom, content.floor)
  }, [content, ready])

  return <canvas ref={canvas} aria-hidden="true" className="scene-canvas" />
}

function Canvas2D({ holiday, quiet, front }: { holiday: HolidayId; quiet: boolean; front: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const engine = useRef<Engine | null>(null)

  useEffect(() => {
    const created = new Engine(canvas.current!, SCENES[holiday](), !prefersReducedMotion())
    engine.current = created
    created.start()
    return () => {
      created.destroy()
      releaseActiveScene(created)
      engine.current = null
    }
  }, [holiday])

  useEffect(() => {
    engine.current?.setQuiet(quiet)
  }, [quiet])

  useEffect(() => {
    if (front && engine.current) setActiveScene(engine.current)
  }, [front])

  return <canvas ref={canvas} aria-hidden="true" className="scene-canvas scene-layer" />
}

/** 平面场景：不支持 WebGL 或带不动三维的设备用。切换节日时新场景在旧场景上方淡入 */
function Scene2D({ holiday, quiet }: { holiday: HolidayId; quiet: boolean }) {
  const [layers, setLayers] = useState([{ key: 0, id: holiday }])
  const front = layers[layers.length - 1]
  if (front.id !== holiday) {
    setLayers([front, { key: front.key + 1, id: holiday }])
  }

  useEffect(() => {
    if (layers.length < 2) return
    const timer = window.setTimeout(() => setLayers((list) => list.slice(-1)), 1000)
    return () => window.clearTimeout(timer)
  }, [layers])

  return layers.map((layer, i) => (
    <Canvas2D key={layer.key} holiday={layer.id} quiet={quiet} front={i === layers.length - 1} />
  ))
}

/** 铺满视口的节日场景：做了三维的节日用三维，其余的（以及带不动三维的设备）用平面场景 */
export function SceneStage({
  holiday,
  quiet,
  gifts,
  content,
}: {
  holiday: HolidayId
  quiet: boolean
  /** 树下属于用户的礼物个数 */
  gifts: number
  content: ContentBox | null
}) {
  const [flat, setFlat] = useState(() => !supports3D())
  const in3D = !flat && has3D(holiday)

  // 从平面场景切回三维时，平面场景多留一会儿垫在下面，等三维淡入完再撤
  const [under, setUnder] = useState<HolidayId | null>(in3D ? null : holiday)
  if (!in3D && under !== holiday) setUnder(holiday)
  useEffect(() => {
    if (!in3D || !under) return
    const timer = window.setTimeout(() => setUnder(null), 600)
    return () => window.clearTimeout(timer)
  }, [in3D, under])

  return (
    <div className="scene-stage">
      {under && <Scene2D holiday={under} quiet={quiet || in3D} />}
      {!flat && (
        <Scene3D
          holiday={in3D ? holiday : null}
          quiet={quiet}
          gifts={gifts}
          content={content}
          onFail={() => setFlat(true)}
        />
      )}
    </div>
  )
}
