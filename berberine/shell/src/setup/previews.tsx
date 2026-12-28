import type { ReactNode } from 'react'
import type { StarterSlug } from './teach-widgets.ts'

const SPINES = ['#5b6fb5', '#297d75', '#a8663b', '#7a5a96']

function SyncPreview() {
  return (
    <>
      {SPINES.map((color, at) => <rect key={color} x={at % 2 === 0 ? 12 : 84} y={at < 2 ? 12 : 23} width="66" height="9" rx="2" fill={color} />)}
      <rect x="10" y="33" width="142" height="2.5" fill="var(--muted-foreground)" opacity=".45" />
      {[46, 58, 70].map((y, at) => (
        <g key={y}>
          <rect x="14" y={y - 4} width="8" height="8" rx="2" fill={at === 0 ? 'var(--success)' : 'none'} stroke={at === 0 ? 'none' : 'var(--muted-foreground)'} />
          {at === 0 ? <path d={`M16 ${String(y)}l1.6 1.8 3-3.6`} fill="none" stroke="var(--card)" strokeWidth="1.4" /> : null}
          <rect x="28" y={y - 2} width={[74, 104, 88][at]} height="4" rx="2" fill="var(--foreground)" opacity={at === 0 ? 0.25 : 0.6} />
        </g>
      ))}
    </>
  )
}

function CanvasPreview() {
  return (
    <g fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17 27c13-2 27-1 40 0 1 8 1 17 0 25-14 1-27 1-40-1-1-8-1-16 0-24z" stroke="#4c8fe0" />
      <path d="M126 24c12 0 20 7 20 16s-9 16-21 16-20-7-20-16 8-16 21-16z" stroke="#e08a3c" />
      <path d="M62 39c12-7 24-7 37 0m-7-6 7 6-8 4" stroke="var(--foreground)" />
      <path d="M27 38c4-3 6 3 10 0s6 3 10 0M116 41c4-3 6 3 10 0s5 2 8 0" stroke="var(--muted-foreground)" />
      <path d="M58 68c16-4 32 3 48-1" stroke="#4fa36c" />
    </g>
  )
}

function ScenePreview() {
  return (
    <>
      <ellipse cx="76" cy="70" rx="42" ry="6" fill="var(--foreground)" opacity=".1" />
      <path d="M76 38 104 52 76 66 48 52z" fill="#7fa8d8" />
      <path d="M48 52 76 66v8L48 60z" fill="#4d78ab" />
      <path d="M104 52 76 66v8l28-14z" fill="#3b608d" />
      <path d="M76 10 98 21 76 32 54 21z" fill="#f0c38a" />
      <path d="M54 21 76 32v10L54 31z" fill="#d79a52" />
      <path d="M98 21 76 32v10l22-11z" fill="#b67c3a" />
      <path d="M88 24h30" stroke="var(--foreground)" />
      <rect x="118" y="17" width="34" height="13" rx="3" fill="var(--card)" stroke="var(--muted-foreground)" />
      <rect x="123" y="22" width="24" height="3.5" rx="1.75" fill="var(--foreground)" opacity=".6" />
    </>
  )
}

function MorningPreview() {
  return (
    <>
      <defs>
        <linearGradient id="setup-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#6f86c9" /><stop offset="1" stopColor="#f4b27c" /></linearGradient>
      </defs>
      <rect x="10" y="8" width="142" height="34" rx="5" fill="url(#setup-sky)" />
      <circle cx="52" cy="28" r="8" fill="#ffe3a3" />
      <path d="M10 36c22-9 40-4 62-2s50-10 80-3v6a5 5 0 0 1-5 5H15a5 5 0 0 1-5-5z" fill="#46507f" />
      <rect x="34" y="48" width="118" height="17" rx="2.5" fill="var(--primary)" />
      <rect x="40" y="54.5" width="62" height="4" rx="2" fill="var(--primary-foreground)" opacity=".8" />
      <rect x="34" y="68" width="118" height="9" rx="2.5" fill="var(--muted-foreground)" opacity=".25" />
      {[56, 72].map((y) => <rect key={y} x="12" y={y - 1.5} width="15" height="3.5" rx="1.75" fill="var(--muted-foreground)" opacity=".6" />)}
    </>
  )
}

const PREVIEWS: Record<StarterSlug, () => ReactNode> = { 'handoff': SyncPreview, 'canvas': CanvasPreview, 'scene-slot': ScenePreview, 'morning': MorningPreview }

export function WidgetPreview({ id }: { id: StarterSlug }) {
  const Drawing = PREVIEWS[id]
  return <svg className="brnes-preview" viewBox="0 0 162 82" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><Drawing /></svg>
}
