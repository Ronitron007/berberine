export function checkList(name) {
  let failed = 0
  return {
    check(what, ok, detail = '') {
      if (!ok) failed += 1
      console.log(`${ok ? 'PASS' : 'FAIL'} ${what}${ok || detail === '' ? '' : `: ${String(detail).slice(0, 3000)}`}`)
    },
    finish() {
      console.log(failed === 0 ? `${name}: PASS` : `${name}: ${String(failed)} FAILED`)
      process.exit(failed === 0 ? 0 : 1)
    },
  }
}
