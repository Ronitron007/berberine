export function ringOutside(element: Element): number {
  const { outlineStyle, outlineWidth, outlineOffset } = getComputedStyle(element)
  return outlineStyle === 'none' ? Number.NaN : Number.parseFloat(outlineWidth) + Number.parseFloat(outlineOffset)
}
