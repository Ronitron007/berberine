/** Draws a CSS colour on one point, so each way to write a colour gives the same three numbers. */
function pixel(colors: string[]): number[] {
  const context = document.createElement('canvas').getContext('2d')!
  for (const color of colors) {
    context.fillStyle = color
    context.fillRect(0, 0, 1, 1)
  }
  return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)]
}

function luminance(rgb: number[]): number {
  const [red, green, blue] = rgb.map((value) => (value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4))
  return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!
}

/** The WCAG contrast of the text of an element with the fills behind it. */
export function contrast(element: Element): number {
  const fills: string[] = []
  for (let box: Element | null = element; box !== null; box = box.parentElement) fills.unshift(getComputedStyle(box).backgroundColor)
  const [high, low] = [pixel([...fills, getComputedStyle(element).color]), pixel(fills)].map(luminance).sort((one, other) => other - one)
  return (high! + 0.05) / (low! + 0.05)
}
