import sys

path = sys.argv[1]
s = open(path).read()
start = s.index('function contactsOf(partMeshes, boxes, span) {')
end = s.index('window.renderScene = function (scene) {')
new = '''function contactsOf(partMeshes, boxes, span) {
  const tol = Math.max(span * 1e-3, 1e-9), reach = span * 0.02;
  const ids = Object.keys(partMeshes);
  const trees = new Map();
  const treeOf = (mesh) => { if (!trees.has(mesh)) trees.set(mesh, new MeshBVH(mesh.geometry)); return trees.get(mesh); };
  const toA = new THREE.Matrix4(), h1 = { point: new THREE.Vector3() }, h2 = { point: new THREE.Vector3() };
  let hitTests = 0, gapTests = 0;
  const meshBox = new Map();
  const boxOf = (mesh) => { if (!meshBox.has(mesh)) meshBox.set(mesh, new THREE.Box3().setFromObject(mesh, true)); return meshBox.get(mesh); };
  const near = (ma, mb, margin) => boxOf(ma).clone().expandByScalar(margin).intersectsBox(boxOf(mb));
  const hits = (a, b) => {
    for (const ma of partMeshes[a]) for (const mb of partMeshes[b]) {
      if (!near(ma, mb, 0)) continue;
      hitTests++;
      toA.copy(ma.matrixWorld).invert().multiply(mb.matrixWorld);
      if (treeOf(ma).intersectsGeometry(mb.geometry, toA)) return true;
    }
    return false;
  };
  const gapOf = (a, b) => {
    let best = Infinity;
    for (const ma of partMeshes[a]) for (const mb of partMeshes[b]) {
      if (!near(ma, mb, reach)) continue;
      gapTests++;
      toA.copy(ma.matrixWorld).invert().multiply(mb.matrixWorld);
      const hit = treeOf(ma).closestPointToGeometry(mb.geometry, toA, h1, h2, 0, Infinity);
      if (!hit) continue;
      const p1 = h1.point.clone().applyMatrix4(ma.matrixWorld);
      const p2 = h2.point.clone().applyMatrix4(mb.matrixWorld);
      best = Math.min(best, p1.distanceTo(p2));
    }
    return best;
  };
  const parent = Object.fromEntries([...ids, '(ground)'].map((id) => [id, id]));
  const find = (x) => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  const join = (a, b) => { parent[find(a)] = find(b); };
  const touching = Object.fromEntries(ids.map((id) => [id, []]));
  const link = (a, b) => { join(a, b); touching[a].push(b); touching[b].push(a); };
  for (const id of ids) if (boxes[id].min.y <= tol) { join(id, '(ground)'); touching[id].push('(ground)'); }
  const candidates = [];
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    const a = ids[i], b = ids[j];
    if (!boxes[a].clone().expandByScalar(reach).intersectsBox(boxes[b])) continue;
    if (hits(a, b)) link(a, b); else candidates.push([a, b]);
  }
  const gaps = [];
  for (const [a, b] of candidates) {
    if (find(a) === find(b)) continue;
    const gap = gapOf(a, b);
    if (gap <= tol) link(a, b); else if (gap <= reach) gaps.push({ a, b, gap });
  }
  const groups = {};
  for (const id of ids) (groups[find(id)] ||= []).push(id);
  const floating = Object.entries(groups).filter(([root]) => root !== find('(ground)')).map(([, members]) => {
    const inside = new Set(members);
    const out = gaps.filter((g) => inside.has(g.a) !== inside.has(g.b)).sort((x, y) => x.gap - y.gap)[0];
    const ground = Math.min(...members.map((id) => boxes[id].min.y));
    return {
      parts: members,
      nearest: out ? { from: inside.has(out.a) ? out.a : out.b, to: inside.has(out.a) ? out.b : out.a, gap: Math.round(out.gap * 10000) / 10000 } : null,
      above_ground: Math.round(ground * 10000) / 10000,
    };
  });
  const pairs = Object.values(touching).reduce((n, list) => n + list.filter((x) => x !== '(ground)').length, 0) / 2;
  return { tolerance: tol, touching_pairs: pairs, on_ground: ids.filter((id) => touching[id].includes('(ground)')), floating_groups: floating, touching, tests: hitTests + gapTests, frameMismatch: gapTests };
}

'''
open(path, 'w').write(s[:start] + new + s[end:])
print('patched two-pass')
