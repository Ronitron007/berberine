import type { ReactNode } from 'react'
import { clock, MINUTE } from './time.ts'

interface Light { at: number, colors: [string, string, string] }
const LIGHTS: Light[] = [
  { at: 0, colors: ['#3b4a7a', '#f08a6b', '#ffd08a'] },
  { at: 0.16, colors: ['#8cc7d6', '#b9dfe0', '#fbe7b8'] },
  { at: 0.62, colors: ['#79bbd0', '#a9d8dc', '#dcefe4'] },
  { at: 0.86, colors: ['#4a4e8c', '#c96f7e', '#ffb067'] },
  { at: 1, colors: ['#23265e', '#77558c', '#c96f7e'] },
  { at: 1.08, colors: ['#14163a', '#23265e', '#34356b'] },
]
const NIGHT: Light = { at: 1.08, colors: ['#14163a', '#23265e', '#34356b'] }
const STARS = Array.from({ length: 26 }, (_, index) => ({ x: (index * 37) % 100, y: (index * index * 3) % 17 }))

const channel = (hex: string, start: number) => parseInt(hex.slice(start, start + 2), 16)
const mix = (from: string, to: string, share: number) => `rgb(${[1, 3, 5].map((start) => Math.round(channel(from, start) + (channel(to, start) - channel(from, start)) * share)).join(' ')})`

function lightAt(time: number): string {
  const high = LIGHTS.find((light) => light.at >= time) ?? NIGHT
  const low = LIGHTS.findLast((light) => light.at < time) ?? high
  const share = high.at === low.at ? 0 : Math.min(1, (time - low.at) / (high.at - low.at))
  const [top, middle, bottom] = [0, 1, 2].map((band) => mix(low.colors[band] ?? '#000000', high.colors[band] ?? '#000000', share))
  return `linear-gradient(${String(top)} 0 38%, ${String(middle)} 38% 62%, ${String(bottom)} 62%)`
}

export function Sky({ rise, set, now, children }: { rise: number, set: number, now: number, children?: ReactNode }) {
  const time = Math.min(1.12, Math.max(0, (now - rise) / Math.max(MINUTE, set - rise)))
  const day = Math.min(1, time)
  const dusk = Math.min(1, Math.max(0, (time - 0.6) / 0.5))
  const sun = { left: `${String(5 + day * 90)}%`, bottom: `${String(10 + Math.sin(Math.PI * day) * 56 - (time > 1 ? 40 : 0))}%`, background: mix('#ffd23f', '#ff8a3d', dusk) }
  return (
    <div className="sky" style={{ background: lightAt(time) }}>
      {time > 0.88 && (
        <svg className="stars" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true">
          {STARS.map(({ x, y }, index) => <rect key={index} x={x} y={y} width=".14" height=".5" fill="#fff" opacity={Math.min(0.9, (time - 0.88) * 7)} />)}
        </svg>
      )}
      <div className="sun" role="img" aria-label={time >= 1 ? 'The sun is down' : `The sun sets at ${clock(set)}`} style={sun} />
      <svg className="hills" viewBox="0 0 1200 60" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 26L150 6 280 24 470 2 660 26 850 5 1010 23 1200 8V60H0Z" fill={mix('#5fa79c', '#2f2f66', dusk)} />
        <path d="M0 38C260 18 520 46 780 32S1120 24 1200 36V60H0Z" fill={mix('#1f5f5e', '#17163a', dusk)} />
      </svg>
      <span className="rise">{clock(rise)}</span>
      <span className="set">{clock(set)}</span>
      {children}
    </div>
  )
}
