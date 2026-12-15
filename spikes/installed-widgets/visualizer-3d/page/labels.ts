/**
 * Label placement as callouts. Labels never sit on the model: each one goes into a column at the left or the right of
 * the labelled points, on the side of its own point, and a thin line joins it to its point. In a column the labels keep
 * the top-to-bottom order of their points and never overlap.
 */
export interface Anchor { x: number; y: number; w: number; h: number }
export interface Placed { left: number; top: number; side: 'left' | 'right'; lineX: number; lineY: number }

const GAP = 4
/** Every label stays this far inside the frame. */
const MARGIN = 12
const CLEAR = 16
/** The longest leader line, in pixels. */
const LEADER = 180
/** Bands at the top and the bottom of the stage that labels must not cover. */
export interface Insets { top: number; bottom: number }

/** Spread tops so no two boxes overlap, keep them in the stage, and stay as near to the wanted tops as possible. */
function spread(want: number[], heights: number[], stageH: number, inset: Insets): number[] {
  const floor = Math.max(MARGIN, inset.top)
  const tops = want.map((t) => Math.max(floor, t))
  for (let i = 1; i < tops.length; i++) {
    const min = (tops[i - 1] as number) + (heights[i - 1] as number) + GAP
    if ((tops[i] as number) < min) tops[i] = min
  }
  const last = tops.length - 1
  if (last >= 0) {
    const over = (tops[last] as number) + (heights[last] as number) - (stageH - Math.max(MARGIN, inset.bottom))
    if (over > 0) {
      tops[last] = (tops[last] as number) - over
      for (let i = last - 1; i >= 0; i--) {
        const max = (tops[i + 1] as number) - GAP - (heights[i] as number)
        if ((tops[i] as number) > max) tops[i] = max
      }
    }
  }
  return tops.map((t) => Math.max(floor, t))
}

/** span: the left and right screen edges of the whole model, so the columns clear it, not only the labelled points. */
export function placeLabels(anchors: readonly Anchor[], stageW: number, stageH: number, span?: { minX: number; maxX: number }, inset: Insets = { top: MARGIN, bottom: 52 }): Placed[] {
  const out: Placed[] = new Array(anchors.length)
  if (anchors.length === 0) return out
  const xs = anchors.map((a) => a.x)
  const minX = Math.min(span?.minX ?? Infinity, ...xs), maxX = Math.max(span?.maxX ?? -Infinity, ...xs)
  const sides: Record<'left' | 'right', number[]> = { left: [], right: [] }
  // Split at the median point, so each column holds about half of the labels.
  const byX = anchors.map((_, i) => i).sort((a, b) => (anchors[a] as Anchor).x - (anchors[b] as Anchor).x)
  byX.forEach((i, k) => sides[k < Math.ceil(byX.length / 2) ? 'left' : 'right'].push(i))

  for (const side of ['left', 'right'] as const) {
    const ids = sides[side].sort((a, b) => (anchors[a] as Anchor).y - (anchors[b] as Anchor).y)
    if (ids.length === 0) continue
    const widest = Math.max(...ids.map((i) => (anchors[i] as Anchor).w))
    // The column edge that faces the model: just outside the labelled points, but inside the stage.
    const edge = side === 'left'
      ? Math.max(MARGIN + widest, Math.min(minX - CLEAR, stageW / 2))
      : Math.min(stageW - MARGIN - widest, Math.max(maxX + CLEAR, stageW / 2))
    const tops = spread(ids.map((i) => (anchors[i] as Anchor).y - (anchors[i] as Anchor).h / 2), ids.map((i) => (anchors[i] as Anchor).h), stageH, inset)
    ids.forEach((i, k) => {
      const a = anchors[i] as Anchor
      const top = tops[k] as number
      // A leader line is at most LEADER pixels long, and the text stays inside the frame.
      const near = side === 'left' ? Math.max(edge, a.x - LEADER) : Math.min(edge, a.x + LEADER)
      const left = Math.min(stageW - MARGIN - a.w, Math.max(MARGIN, side === 'left' ? near - a.w : near))
      out[i] = { left, top, side, lineX: side === 'left' ? left + a.w : left, lineY: top + a.h / 2 }
    })
  }
  return out
}
