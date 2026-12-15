/**
 * The Dose mark of the brand (docs/brand/logos/logo-dose-scored.svg): a tablet in the text colour of the accent fill on
 * the accent fill, Ink on Hive in each skin. It reads skin tokens, so it shows on each skin. The head of the panel and
 * the setup page show it.
 * @module @berberine/shell/main-widget/dose-mark
 */

/** The mark. `className` sets its size; the default is 18 px, the size in the head of the panel. */
export function DoseMark({ className = 'size-[18px]' }: { className?: string }) {
  return (
    <svg viewBox="0 0 256 256" className={`${className} shrink-0`} aria-hidden="true" data-brne="dose-mark">
      <rect width="256" height="256" rx="36" className="fill-primary" />
      <rect x="56" y="72" width="144" height="112" rx="22" className="fill-primary-foreground" />
      <rect x="126" y="88" width="4" height="80" rx="1" className="fill-primary" />
    </svg>
  )
}
