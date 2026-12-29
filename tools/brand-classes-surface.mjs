const FILL = 'bg-(?:background|card|popover|well|foreground|secondary|primary|accent|muted|destructive|destructive-text|info|info-fill|success|success-fill|warning|warning-fill)'
const LINE = 'border(?:-[xytrblse])?-(?:input|border|foreground|muted-foreground|primary|primary-border|thumb-border|destructive|destructive-text|info|info-border|success|success-border|warning|warning-border)'
const SURFACE = new RegExp(`^!?(?:${FILL}|${LINE})(?:/[\\d.]+)?!?$`)
const TEXT_SELECTION = 'selection:'

export const NOT_MOVED_YET = [
  'program/controls.tsx', 'ui/checkbox.tsx', 'ui/chip-group.tsx', 'ui/closable-tabs-item.tsx', 'ui/closable-tabs.tsx', 'ui/combobox.tsx', 'ui/date-picker.tsx', 'ui/input.tsx',
  'ui/number-input.tsx', 'ui/progress.tsx', 'ui/segmented-control.tsx', 'ui/select.tsx', 'ui/slider.tsx', 'ui/switch.tsx', 'ui/tabs.tsx', 'ui/textarea.tsx', 'ui/toggle.tsx',
]

export const ALLOWED = [
  { file: 'ui/composer.tsx', classes: ['border-primary-border'], reason: 'the bar beside a quote is a mark, not a surface' },
  { file: 'ui/heatmap.tsx', classes: ['border-border'], reason: 'the dashed line of a cell with no value is a mark, and the data gives each other fill' },
  { file: 'ui/image-upload.tsx', classes: ['hover:bg-accent', 'group-data-drag-accept/drop:bg-accent', 'group-data-drag-accept/drop:border-primary-border'], reason: 'the drop zone is a well, and a well has no look under the pointer or under a dragged file' },
  { file: 'ui/image-upload.tsx', classes: ['bg-foreground/12'], reason: 'a picture that loads shows the fill of a Skeleton' },
  { file: 'ui/list.tsx', classes: ['after:bg-primary', 'after:border-primary-border'], reason: 'the bar at the start of the chosen row is a mark' },
  { file: 'ui/message.tsx', classes: ['border-input'], reason: 'the bar beside a quote is a mark, not a surface' },
  { file: 'ui/page.tsx', classes: ['bg-card', 'border-input'], reason: 'the page is the ground under the surfaces, and its two lines divide it' },
  { file: 'ui/skeleton.tsx', classes: ['bg-foreground/12'], reason: 'it stands in for text that loads, so it has no body' },
  { file: 'ui/status-dot.tsx', classes: ['bg-info', 'bg-success', 'bg-primary', 'bg-destructive-text', 'border-muted-foreground', 'border-info', 'border-success', 'border-primary-border', 'border-destructive-text'], reason: 'a dot of 8 points is a mark' },
  { file: 'ui/table.tsx', classes: ['bg-muted/50', 'hover:bg-muted/50', 'data-[state=selected]:bg-muted'], reason: 'a row of a table has lines and no body, and a person does not press it' },
]

export function surfaceFindings(classesByFile, utilityOf) {
  const out = []
  for (const [file, classes] of classesByFile) {
    const own = classes.filter((token) => SURFACE.test(utilityOf(token)) && !token.startsWith(TEXT_SELECTION))
    const allowed = ALLOWED.filter((entry) => entry.file === file).flatMap((entry) => entry.classes)
    if (NOT_MOVED_YET.includes(file)) {
      if (own.length === 0) out.push(`${file}: take it out of NOT_MOVED_YET, because it draws no surface of its own`)
      continue
    }
    out.push(...own.filter((token) => !allowed.includes(token)).map((token) => `${file}: ${token} draws a surface; name a material and a tone of src/skin/contract.ts`))
    out.push(...allowed.filter((token) => !own.includes(token)).map((token) => `${file}: take ${token} out of ALLOWED, because the file does not have it`))
  }
  const gone = [...new Set([...NOT_MOVED_YET, ...ALLOWED.map((entry) => entry.file)])].filter((file) => !classesByFile.has(file))
  return [...out, ...gone.map((file) => `${file}: the list names a file that does not exist`)]
}
