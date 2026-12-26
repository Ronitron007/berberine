const PACKAGE_START = '(?:^|/node_modules/)'
const PATH_END = '(?:/|$)'

export const OMITTED_PARTS = [
  { part: 'LibreOffice', pattern: new RegExp(`${PACKAGE_START}@deepseek-ai/libreoffice-kit(?:-[^/]+)?${PATH_END}`, 'u') },
  { part: 'local speech engine', pattern: new RegExp(`${PACKAGE_START}sherpa-onnx-[^/]+${PATH_END}`, 'u') },
  { part: 'repository docs', pattern: new RegExp(`${PACKAGE_START}@deepseek-ai/dsh/docs${PATH_END}`, 'u') },
]

export function omittedPart(path) {
  const normalized = path.replaceAll('\\', '/')
  return OMITTED_PARTS.find(({ pattern }) => pattern.test(normalized))?.part
}
