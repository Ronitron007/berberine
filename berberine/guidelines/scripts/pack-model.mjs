import { readFile, writeFile } from "node:fs/promises";

const [modelFile, tokenizerFile, outFile] = process.argv.slice(2);
const WIRE = { varint: 0, eight: 1, block: 2, four: 5 };
const FIELD = { graph: 7, node: 1, tensor: 5 };
const FLOAT = 1;
const INT8 = 3;

const bytes = await readFile(modelFile);

function varint(at) {
  let value = 0;
  let scale = 1;
  let byte;
  do {
    byte = bytes[at++];
    value += (byte & 127) * scale;
    scale *= 128;
  } while (byte & 128);
  return [value, at];
}

function* fields([at, end]) {
  while (at < end) {
    let key;
    [key, at] = varint(at);
    const wire = key & 7;
    let value;
    if (wire === WIRE.varint) [value, at] = varint(at);
    else if (wire === WIRE.block) {
      let length;
      [length, at] = varint(at);
      value = [at, at + length];
      at += length;
    } else if (wire === WIRE.four) {
      value = [at, at + 4];
      at += 4;
    } else if (wire === WIRE.eight) at += 8;
    else throw new Error(`wire type ${wire}`);
    yield [key >>> 3, value];
  }
}

const text = ([from, to]) => bytes.toString("utf8", from, to);
const sizes = (value) => {
  if (!Array.isArray(value)) return [value];
  const list = [];
  for (let at = value[0]; at < value[1];) {
    let size;
    [size, at] = varint(at);
    list.push(size);
  }
  return list;
};

const tensors = new Map();
const uses = new Map();
for (const [field, graph] of fields([0, bytes.length])) {
  if (field !== FIELD.graph) continue;
  for (const [kind, body] of fields(graph)) {
    if (kind === FIELD.tensor) {
      const tensor = { shape: [] };
      for (const [part, value] of fields(body)) {
        if (part === 1) tensor.shape.push(...sizes(value));
        if (part === 2) tensor.type = value;
        if (part === 8) tensor.name = text(value);
        if (part === 4) tensor.floats = value;
        if (part === 5) tensor.whole = sizes(value)[0];
        if (part === 9) tensor.data = bytes.subarray(...value);
      }
      tensors.set(tensor.name, tensor);
    }
    if (kind === FIELD.node) {
      const node = { inputs: [] };
      for (const [part, value] of fields(body)) {
        if (part === 1) node.inputs.push(text(value));
        if (part === 3) node.name = text(value);
      }
      uses.set(node.name, node.inputs);
    }
  }
}

const packed = [];
const add = (name, tensor, quantized) => packed.push({ name, shape: tensor.shape, data: tensor.data, ...quantized });
function addQuantized(name, source) {
  const base = source.replace(/_quantized$/, "");
  const step = tensors.get(`${base}_scale`);
  const zero = tensors.get(`${base}_zero_point`);
  const scale = step.data ?? bytes.subarray(...step.floats);
  const signed = zero.type === INT8;
  if (scale.length === 4) {
    add(name, tensors.get(source), { scale: scale.readFloatLE(0), zero: zero.whole ?? (signed ? zero.data.readInt8(0) : zero.data.readUInt8(0)), signed });
    return;
  }
  if (zero.data?.some((value) => value !== 0) ?? zero.whole !== 0) throw new Error(`${name} has a zero point for each column`);
  add(name, tensors.get(source), { scale: 1, zero: 0, signed });
  add(`${name}.scales`, { shape: [scale.length / 4], data: scale }, {});
}

for (const name of ["word_embeddings", "position_embeddings", "token_type_embeddings"]) addQuantized(`embeddings.${name}`, `embeddings.${name}.weight_quantized`);
for (const [name, tensor] of tensors) if (tensor.type === FLOAT && /\.(weight|bias)$/.test(name)) add(name, tensor, {});
const layers = [...tensors.keys()].filter((name) => /^encoder\.layer\.\d+\.output\.dense\.bias$/.test(name)).length;
for (let layer = 0; layer < layers; layer += 1) {
  for (const place of ["attention/self/query", "attention/self/key", "attention/self/value", "attention/output/dense", "intermediate/dense", "output/dense"]) {
    addQuantized(`encoder.layer.${layer}.${place.replaceAll("/", ".")}`, uses.get(`/encoder/layer.${layer}/${place}/MatMul_quant`)[1]);
  }
}

const vocabulary = JSON.parse(await readFile(tokenizerFile, "utf8")).model.vocab;
let offset = 0;
const header = {
  layers,
  words: Object.entries(vocabulary).sort((a, b) => a[1] - b[1]).map(([word]) => word),
  tensors: packed.map(({ data, ...tensor }) => {
    const at = offset;
    offset += Math.ceil(data.length / 4) * 4;
    return { ...tensor, at, bytes: data.length };
  }),
};
const head = Buffer.from(JSON.stringify(header));
const start = Math.ceil((head.length + 4) / 4) * 4;
const out = Buffer.alloc(start + offset);
out.writeUInt32LE(head.length, 0);
head.copy(out, 4);
for (const [index, { data }] of packed.entries()) data.copy(out, start + header.tensors[index].at);
await writeFile(outFile, out);
console.log(`${outFile}: ${layers} layers, ${packed.length} tensors, ${(out.length / 1e6).toFixed(1)} MB`);
