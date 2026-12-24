export interface ElementRef { kind: 'tag' | 'role'; value: string }

export interface CompiledRule {
  tag?: string
  type?: { allow?: string[]; exclude?: string[] }
  role?: string[]
  attr?: { present?: string[]; absent?: string[]; holds?: { name: string; text: string }[] }
  hasChild?: ElementRef[]
  notInside?: ElementRef[]
}

export interface ProgramEntryMeta { entry: string; signature: string }

export interface PartMeta {
  name: string
  exports: string[]
  purpose: string
  matchWords: string[]
  rules: CompiledRule[]
  matchNone?: string
  program: ProgramEntryMeta[]
}

export interface PartsCatalog {
  index: string
  parts: Record<string, string>
  meta: Record<string, PartMeta>
}
