import type { Theme } from '../lib/holidays'
import type { World, WorldEnv } from './stage'

type Loader = () => Promise<{ default: (env: WorldEnv) => World }>

// 已经做成三维的节日。没列在这里的仍然用 src/scene 里的平面场景
export const WORLD_LOADERS: Partial<Record<Theme, Loader>> = {
  christmas: () => import('./worlds/christmas'),
  newyear: () => import('./worlds/newyear'),
  spring: () => import('./worlds/spring'),
}

export const has3D = (theme: Theme) => theme in WORLD_LOADERS
