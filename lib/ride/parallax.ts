export const TILE = 2400;
export const LAYERS = { far: 100, mid: 30, near: 10 };
/** Pixels a depth-10 object travels between two stops. */
const PX_PER_STOP = 1600;

/** Leftward shift of a repeating tile. Nearer layers (smaller depth) move faster. */
export function layerShift(position: number, depth: number) {
  const px = (position * PX_PER_STOP * 10) / depth;
  return ((px % TILE) + TILE) % TILE;
}
