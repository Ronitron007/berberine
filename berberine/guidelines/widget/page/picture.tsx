import { useEffect, useState, useSyncExternalStore } from 'react'
import { useCall } from '@berberine/widget-kit'
import { Play } from '@berberine/shell/ui/icons.tsx'
import { pictureName, type Figure } from './model.ts'

type Loaded = { data: string } | { refusal: string } | undefined
type Size = 'small' | 'large'
const MOST_KEPT = 240
const DARK = '(prefers-color-scheme: dark)'
const kept = new Map<string, string>()

function keep(key: string, data: string): void {
  kept.set(key, data)
  const oldest = kept.keys().next().value
  if (kept.size > MOST_KEPT && oldest !== undefined) kept.delete(oldest)
}

const watchDark = (changed: () => void): (() => void) => {
  const query = matchMedia(DARK)
  query.addEventListener('change', changed)
  return () => { query.removeEventListener('change', changed) }
}
const useDark = (): boolean => useSyncExternalStore(watchDark, () => matchMedia(DARK).matches)

function usePicture(url: string, size: Size): Loaded {
  const call = useCall()
  const key = `${size} ${url}`
  const [answers, setAnswers] = useState<Record<string, Loaded>>({})
  useEffect(() => {
    if (kept.has(key)) return undefined
    let gone = false
    void call('picture', { url, size }).then((answer) => {
      const data = answer.ok ? (answer.result as { data: string }).data : undefined
      if (data !== undefined) keep(key, data)
      if (!gone) setAnswers((all) => ({ ...all, [key]: data === undefined ? { refusal: answer.ok ? '' : answer.message } : { data } }))
    })
    return () => { gone = true }
  }, [call, key, size, url])
  const data = kept.get(key)
  return data === undefined ? answers[key] : { data }
}

export function Picture({ figure, size, told = false }: { figure: Figure, size: Size, told?: boolean }) {
  const isDark = useDark() && figure.dark !== undefined
  const url = isDark ? figure.dark ?? figure.url : figure.url
  const loaded = usePicture(url, size)
  const data = loaded !== undefined && 'data' in loaded ? loaded.data : size === 'large' ? kept.get(`small ${url}`) : undefined
  const failed = loaded !== undefined && 'refusal' in loaded
  return (
    <span className="picture" data-size={size} data-dark={isDark}>
      {data !== undefined ? <img alt={told ? pictureName(figure) : ''} src={data} draggable={false} /> : failed ? <span className="picture-none">The picture did not load</span> : null}
      {figure.type === 'video' && data !== undefined ? <span className="picture-film"><Play />Film, first frame</span> : null}
    </span>
  )
}
