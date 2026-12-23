export function DoseMark({ className = 'size-[18px]' }: { className?: string }) {
  return (
    <svg viewBox="0 0 256 256" className={`${className} shrink-0`} aria-hidden="true" data-brne="dose-mark">
      <rect width="256" height="256" rx="36" className="fill-primary" />
      <rect x="56" y="72" width="144" height="112" rx="22" className="fill-primary-foreground" />
      <rect x="126" y="88" width="4" height="80" rx="1" className="fill-primary" />
    </svg>
  )
}
