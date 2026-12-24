export const MINUTE = 60_000
export const HOUR = 60 * MINUTE

export const midnight = (day: string) => new Date(`${day}T00:00:00`).getTime()
export const clock = (at: number) => new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
export const dayName = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })

export function length(minutes: number): string {
  if (minutes < 60) return `${String(minutes)} min`
  const rest = minutes % 60
  return `${String(Math.floor(minutes / 60))} hr${rest === 0 ? '' : ` ${String(rest)} min`}`
}
