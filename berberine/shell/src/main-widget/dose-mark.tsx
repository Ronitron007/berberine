/**
 * The Dose mark of the brand for a light surface (docs/brand/logos/logo-dose-scored.svg): an Ink tablet on Hive. The
 * head of the panel and the setup page show it.
 * @module @berberine/shell/main-widget/dose-mark
 */

/** The mark. `className` sets its size; the default is 18 px, the size in the head of the panel. */
export function DoseMark({ className = 'size-[18px]' }: { className?: string }) {
  return (
    <svg viewBox="0 0 256 256" className={`${className} shrink-0`} aria-hidden="true" data-brne="dose-mark">
      <rect width="256" height="256" rx="36" className="fill-hive" />
      <rect x="56" y="72" width="144" height="112" rx="22" className="fill-ink" />
      <rect x="126" y="88" width="4" height="80" rx="1" className="fill-hive" />
    </svg>
  )
}
