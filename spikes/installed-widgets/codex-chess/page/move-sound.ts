let context: AudioContext | undefined
let lastPly: number | undefined

/** Chromium can require a pointer or keyboard gesture before playing audio. */
export function unlockSound() {
  if (typeof AudioContext === 'undefined') return
  context ??= new AudioContext()
  if (context.state === 'suspended') void context.resume().catch(() => {})
}

/** Play one short wooden tap for a newly observed move in the live game. */
export function observeMove(ply: number) {
  const previous = lastPly
  lastPly = ply
  if (previous === undefined || ply <= previous || typeof AudioContext === 'undefined') return
  context ??= new AudioContext()
  if (context.state !== 'running') return
  const now = context.currentTime
  const tone = context.createOscillator()
  const volume = context.createGain()
  tone.type = 'triangle'
  tone.frequency.setValueAtTime(680, now)
  tone.frequency.exponentialRampToValueAtTime(155, now + .045)
  volume.gain.setValueAtTime(.001, now)
  volume.gain.exponentialRampToValueAtTime(.24, now + .002)
  volume.gain.exponentialRampToValueAtTime(.001, now + .075)
  tone.connect(volume).connect(context.destination)
  tone.onended = () => { tone.disconnect(); volume.disconnect() }
  tone.start(now)
  tone.stop(now + .08)
}
