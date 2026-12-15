/** The few names of the Strudel packages that the page uses. The packages ship no types. */
declare module '@strudel/core' {
  export interface StrudelSpan {
    begin: { valueOf(): number }
    end: { valueOf(): number }
  }
  export interface StrudelHap {
    part: StrudelSpan
    whole?: StrudelSpan
    value: Record<string, unknown>
    hasOnset(): boolean
  }
  export interface StrudelPattern {
    lpf(value: number): StrudelPattern
    lpq(value: number): StrudelPattern
    hpf(value: number): StrudelPattern
    room(value: number): StrudelPattern
    delay(value: number): StrudelPattern
    delaytime(value: number): StrudelPattern
    delayfeedback(value: number): StrudelPattern
    postgain(value: number): StrudelPattern
    fast(value: number): StrudelPattern
    queryArc(begin: number, end: number): StrudelHap[]
  }
  export function isPattern(value: unknown): value is StrudelPattern
  export function stack(...patterns: unknown[]): StrudelPattern
}
declare module '@strudel/mini' {
  export function miniAllStrings(): void
}
declare module '@strudel/tonal' {}
declare module '@strudel/webaudio' {
  export interface StrudelRepl {
    scheduler?: { now(): number, started?: boolean }
    setPattern(pattern: unknown, autostart?: boolean): Promise<unknown>
    setCps(cps: number): unknown
    start(): void
    stop(): void
    pause(): void
  }
  export interface SuperdoughController {
    output: { destinationGain: GainNode | null }
  }
  export function webaudioRepl(options?: Record<string, unknown>): StrudelRepl
  export function initAudio(options?: { disableWorklets?: boolean } & Record<string, unknown>): Promise<void>
  export function getAudioContext(): AudioContext
  export function getSuperdoughAudioController(): SuperdoughController
  export function setSuperdoughAudioController(controller: unknown): void
  export function registerSynthSounds(): void
  export function registerZZFXSounds(): void
}
