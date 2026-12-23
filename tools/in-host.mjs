export const PIN_MS = 5000

const pin = `((value) => {
  const pins = (globalThis.__dwInHostPins ??= new Set());
  const promise = Promise.resolve(value);
  pins.add(promise);
  const drop = () => { const timer = setTimeout(() => pins.delete(promise), ${String(PIN_MS)}); timer?.unref?.() };
  promise.then(drop, drop);
  return promise;
})`

export function pinnedFunction(declaration) {
  return `function (...args) { return ${pin}((${declaration}\n).apply(this, args)) }`
}

export function pinnedExpression(expression) {
  return `${pin}((${expression}\n))`
}
