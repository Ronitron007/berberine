export function groupsOf(pairs) {
  const groups = []
  for (const pair of pairs) {
    const touched = groups.filter((group) => pair.some((key) => group.has(key)))
    const merged = new Set([...pair, ...touched.flatMap((group) => [...group])])
    for (const group of touched) groups.splice(groups.indexOf(group), 1)
    groups.push(merged)
  }
  return groups.map((group) => [...group].sort()).sort((a, b) => (a[0] < b[0] ? -1 : 1))
}

export const pathOf = (key) => key.slice(0, key.indexOf('#'))
export const symbolOf = (key) => key.slice(key.indexOf('#') + 1)
const ownNameOf = (key) => symbolOf(key).split('.').pop()

const membership = (group, exists) => {
  const members = new Set(group)
  const gone = new Set(group.filter((key) => !exists(key)))
  const takePlace = (key, isSuccessor) => {
    const old = [...gone].find(isSuccessor)
    if (old === undefined) return false
    gone.delete(old)
    members.add(key)
    return true
  }
  const isMemberOrMoved = (key) => members.has(key) || takePlace(key, (old) => ownNameOf(old) === ownNameOf(key))
  const isRenamed = (key) => takePlace(key, (old) => pathOf(old) === pathOf(key))
  return ([first, second]) => {
    const isFirstKnown = isMemberOrMoved(first)
    const isSecondKnown = isMemberOrMoved(second)
    if (isFirstKnown && isSecondKnown) return true
    return (isFirstKnown && isRenamed(second)) || (isSecondKnown && isRenamed(first))
  }
}

export function newPairs(pairs, knownGroups, exists) {
  const checks = knownGroups.map((group) => membership(group, exists))
  return pairs.filter((pair) => !checks.some((isKnown) => isKnown(pair)))
}
