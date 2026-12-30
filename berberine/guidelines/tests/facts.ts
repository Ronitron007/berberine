import type { Box, ControlFact, PlateFact, TextFact } from '../src/looks/measure.ts'
import type { Seen } from '../src/looks/rules.ts'

export const box = (left: number, top: number, width: number, height: number): Box => ({ left, top, right: left + width, bottom: top + height })

export const text = (change: Partial<TextFact> = {}): TextFact => ({
  text: 'Keep on top', box: box(16, 16, 80, 18), size: 13, weight: 400, lineHeight: 18, lines: 1, color: '0,0,0,255', seen: true, off: false, cut: false, told: false, starts: false, ...change,
})

export const control = (name: string, at: Box, change: Partial<ControlFact> = {}): ControlFact => ({
  name, kind: 'button', box: at, reach: { width: at.right - at.left, height: at.bottom - at.top }, fill: '', group: -1, layer: 0, inText: false, off: false, slowest: 0, ...change,
})

export const plate = (name: string, at: Box, corner: number, change: Partial<PlateFact> = {}): PlateFact => ({
  name, box: at, corners: [corner, corner, corner, corner], line: true, fill: false, shadow: false, clips: false, inside: -1, levels: 1, starts: false, ...change,
})

export const seen = (change: Partial<Seen> = {}): Seen => ({
  window: { width: 340, height: 480, scrollWidth: 340 }, accent: '255,196,35,255', texts: [], controls: [], plates: [], spaces: [], behind: [], ...change,
})
