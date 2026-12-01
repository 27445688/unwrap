import { attachFx } from '../scene/fx'

export function FxOverlay() {
  return <canvas ref={attachFx} aria-hidden="true" className="fx-layer" />
}
