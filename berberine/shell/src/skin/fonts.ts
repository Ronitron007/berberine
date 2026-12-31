const OWN_FONTS: Readonly<Record<string, { file: string, weights: string }>> = { 'bricolage grotesque': { file: 'BricolageGrotesque.ttf', weights: '400 800' } }

export const OWN_FONT_FILES = Object.values(OWN_FONTS).map(({ file }) => file)

export const fontFaces = (names: readonly string[]) => [...new Set(names)].flatMap((name) => {
  const own = OWN_FONTS[name.toLowerCase()]
  return own === undefined ? [] : [`@font-face { font-family: "${name}"; src: url("/widget/assets/${own.file}") format("truetype"); font-weight: ${own.weights}; font-display: swap }`]
})
