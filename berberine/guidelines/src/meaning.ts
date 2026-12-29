interface Tensor { name: string; shape: number[]; at: number; bytes: number; scale?: number; zero?: number; signed?: boolean }
interface Header { layers: number; words: string[]; tensors: Tensor[] }
interface Weights { data: Float32Array | Uint8Array | Int8Array; scale: number; zero: number; columns: number }
interface Block { query: Dense; key: Dense; value: Dense; joined: Dense; joinedNorm: Norm; wide: Dense; narrow: Dense; narrowNorm: Norm }
interface Dense { weights: Weights; scales: Float32Array; bias: Float32Array }
interface Norm { gain: Float32Array; bias: Float32Array }

export interface Meaning { size: number; of: (text: string) => Float32Array }

const HEADS = 12
const LONGEST = 128
const TINY = 1e-12
const LONGEST_WORD = 100
const ROWS_AT_ONCE = 4

export function normalised(vector: Float32Array): Float32Array {
  const length = Math.hypot(...vector) || 1
  return vector.map((value) => value / length)
}

export function closeness(one: ArrayLike<number>, other: ArrayLike<number>): number {
  let sum = 0
  for (let at = 0; at < one.length; at += 1) sum += (one[at] as number) * (other[at] as number)
  return sum
}

function pieces(text: string, ids: ReadonlyMap<string, number>): number[] {
  const plain = text.normalize('NFD').replaceAll(/\p{Mn}/gu, '').toLowerCase()
  const words = plain.match(/[\p{L}\p{N}]+|[^\s\p{L}\p{N}]/gu) ?? []
  const unknown = ids.get('[UNK]') as number
  const split = (word: string): number[] => {
    const found: number[] = []
    let from = 0
    while (from < word.length) {
      let to = word.length
      let id: number | undefined
      while (to > from && (id = ids.get((from === 0 ? '' : '##') + word.slice(from, to))) === undefined) to -= 1
      if (id === undefined) return [unknown]
      found.push(id)
      from = to
    }
    return found
  }
  const inner = words.flatMap((word) => word.length > LONGEST_WORD ? [unknown] : split(word)).slice(0, LONGEST - 2)
  return [ids.get('[CLS]') as number, ...inner, ids.get('[SEP]') as number]
}

function multiply(rows: Float32Array[], { weights: { data, zero, columns }, scales, bias }: Dense): Float32Array[] {
  return rows.map((row) => {
    const out = new Float32Array(columns)
    const lift = row.reduce((sum, value) => sum + value, 0)
    for (let from = 0; from < row.length; from += ROWS_AT_ONCE) {
      const [one, two, three, four] = [row[from] as number, row[from + 1] as number, row[from + 2] as number, row[from + 3] as number]
      const first = from * columns
      const second = first + columns
      const third = second + columns
      const fourth = third + columns
      for (let to = 0; to < columns; to += 1) {
        (out[to] as number) += one * (data[first + to] as number) + two * (data[second + to] as number) + three * (data[third + to] as number) + four * (data[fourth + to] as number)
      }
    }
    for (let to = 0; to < columns; to += 1) out[to] = ((out[to] as number) - lift * zero) * (scales[to] as number) + (bias[to] as number)
    return out
  })
}

function addNormed(rows: Float32Array[], before: Float32Array[], norm: Norm): Float32Array[] {
  return rows.map((row, place) => levelled(row.map((value, at) => value + ((before[place] as Float32Array)[at] as number)), norm))
}

function levelled(row: Float32Array, { gain, bias }: Norm): Float32Array {
  const mean = row.reduce((sum, value) => sum + value, 0) / row.length
  const spread = Math.sqrt(row.reduce((sum, value) => sum + (value - mean) ** 2, 0) / row.length + TINY)
  return row.map((value, at) => (value - mean) / spread * (gain[at] as number) + (bias[at] as number))
}

function errorFunction(x: number): number {
  const t = 1 / (1 + 0.3275911 * Math.abs(x))
  const tail = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * Math.exp(-x * x)
  return x < 0 ? tail - 1 : 1 - tail
}

const gelu = (x: number): number => x * 0.5 * (1 + errorFunction(x / Math.SQRT2))

function attend(rows: Float32Array[], block: Block): Float32Array[] {
  const [queries, keys, values] = [multiply(rows, block.query), multiply(rows, block.key), multiply(rows, block.value)]
  const width = (rows[0] as Float32Array).length / HEADS
  const mixed = queries.map((query) => {
    const out = new Float32Array(query.length)
    for (let start = 0; start < query.length; start += width) {
      const part = query.subarray(start, start + width)
      const scores = keys.map((key) => closeness(part, key.subarray(start, start + width)) / Math.sqrt(width))
      const top = Math.max(...scores)
      const shares = scores.map((score) => Math.exp(score - top))
      const total = shares.reduce((sum, share) => sum + share, 0)
      for (const [place, value] of values.entries()) {
        const share = (shares[place] as number) / total
        for (let at = start; at < start + width; at += 1) (out[at] as number) += share * (value[at] as number)
      }
    }
    return out
  })
  return addNormed(multiply(mixed, block.joined), rows, block.joinedNorm)
}

export function readMeaning(file: Uint8Array): Meaning {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength)
  const headLength = view.getUint32(0, true)
  const header = JSON.parse(new TextDecoder().decode(file.subarray(4, 4 + headLength))) as Header
  const start = Math.ceil((headLength + 4) / 4) * 4
  const tensors = new Map(header.tensors.map((tensor) => [tensor.name, tensor]))
  const weights = (name: string): Weights => {
    const tensor = tensors.get(name)
    if (tensor === undefined) throw new Error(`the model file has no ${name}`)
    const raw = new Uint8Array(file.subarray(start + tensor.at, start + tensor.at + tensor.bytes)).buffer
    const data = tensor.scale === undefined ? new Float32Array(raw) : tensor.signed === true ? new Int8Array(raw) : new Uint8Array(raw)
    return { data, scale: tensor.scale ?? 1, zero: tensor.zero ?? 0, columns: tensor.shape.at(-1) as number }
  }
  const numbers = (name: string): Float32Array => weights(name).data as Float32Array
  const dense = (name: string): Dense => ({ weights: weights(name), scales: numbers(`${name}.scales`), bias: numbers(`${name}.bias`) })
  const norm = (name: string): Norm => ({ gain: numbers(`${name}.weight`), bias: numbers(`${name}.bias`) })
  const row = ({ data, scale, zero, columns }: Weights, at: number): Float32Array =>
    Float32Array.from(data.subarray(at * columns, (at + 1) * columns), (value) => (value - zero) * scale)

  const [words, places, kinds] = ['word', 'position', 'token_type'].map((name) => weights(`embeddings.${name}_embeddings`)) as [Weights, Weights, Weights]
  const firstNorm = norm('embeddings.LayerNorm')
  const kind = row(kinds, 0)
  const blocks = Array.from({ length: header.layers }, (_, layer): Block => {
    const at = `encoder.layer.${layer}`
    return {
      query: dense(`${at}.attention.self.query`), key: dense(`${at}.attention.self.key`), value: dense(`${at}.attention.self.value`),
      joined: dense(`${at}.attention.output.dense`), joinedNorm: norm(`${at}.attention.output.LayerNorm`),
      wide: dense(`${at}.intermediate.dense`), narrow: dense(`${at}.output.dense`), narrowNorm: norm(`${at}.output.LayerNorm`),
    }
  })
  const ids = new Map(header.words.map((word, id) => [word, id]))

  const of = (text: string): Float32Array => {
    let rows = pieces(text, ids).map((id, place) => {
      const [word, position] = [row(words, id), row(places, place)]
      return levelled(word.map((value, at) => value + (position[at] as number) + (kind[at] as number)), firstNorm)
    })
    for (const block of blocks) {
      const attended = attend(rows, block)
      rows = addNormed(multiply(multiply(attended, block.wide).map((wide) => wide.map(gelu)), block.narrow), attended, block.narrowNorm)
    }
    const sum = new Float32Array(words.columns)
    for (const one of rows) for (let at = 0; at < sum.length; at += 1) (sum[at] as number) += one[at] as number
    return normalised(sum)
  }
  return { size: words.columns, of }
}
