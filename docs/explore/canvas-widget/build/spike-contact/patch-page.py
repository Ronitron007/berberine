import sys

path = sys.argv[1]
s = open(path).read()


def swap(old, new, count=1):
    global s
    assert s.count(old) == count, (old, s.count(old))
    s = s.replace(old, new)


swap('<script type="module">\nimport * as THREE from \'./node_modules/three/build/three.module.js\';',
     '<script type="importmap">{"imports":{"three":"./node_modules/three/build/three.module.js"}}</script>\n'
     '<script type="module">\nimport * as THREE from \'three\';\n'
     'import { MeshBVH } from \'./node_modules/three-mesh-bvh/build/index.module.js\';')

swap('  const boxes = {}, issues = [];', '  const boxes = {}, issues = [], partMeshes = {};')

swap("      if (!box.isEmpty()) boxes[child.name || `unnamed${++unnamed}`] = box;",
     "      if (box.isEmpty()) continue;\n"
     "      const id = child.name || `unnamed${++unnamed}`;\n"
     "      boxes[id] = new THREE.Box3().setFromObject(child, true);\n"
     "      partMeshes[id] = [];\n"
     "      child.traverse((o) => { if (o.isMesh) partMeshes[id].push(o); });")

swap('    boxes[p.id] = new THREE.Box3().setFromObject(mesh);',
     '    boxes[p.id] = new THREE.Box3().setFromObject(mesh, true);\n    partMeshes[p.id] = [mesh];')

swap("  return { sheet: sheet.toDataURL('image/png'), readback: readbackOf(scene, boxes, issues), gpu };",
     "  const readback = readbackOf(scene, boxes, issues);\n"
     "  const t0 = performance.now();\n"
     "  readback.contacts = contactsOf(partMeshes, boxes, span);\n"
     "  readback.contacts.ms = Math.round(performance.now() - t0);\n"
     "  return { sheet: sheet.toDataURL('image/png'), readback, gpu };")

swap('window.renderScene = function (scene) {', '''function contactsOf(partMeshes, boxes, span) {
  const tol = Math.max(span * 1e-3, 1e-9), reach = span * 0.25;
  const ids = Object.keys(partMeshes);
  const trees = new Map();
  const treeOf = (mesh) => { if (!trees.has(mesh)) trees.set(mesh, new MeshBVH(mesh.geometry)); return trees.get(mesh); };
  const toA = new THREE.Matrix4(), h1 = { point: new THREE.Vector3() }, h2 = { point: new THREE.Vector3() };
  let frameMismatch = 0, tests = 0;
  const gapOf = (a, b) => {
    let best = Infinity;
    for (const ma of partMeshes[a]) for (const mb of partMeshes[b]) {
      tests++;
      toA.copy(ma.matrixWorld).invert().multiply(mb.matrixWorld);
      const tree = treeOf(ma);
      if (tree.intersectsGeometry(mb.geometry, toA)) return 0;
      const hit = tree.closestPointToGeometry(mb.geometry, toA, h1, h2, 0, Infinity);
      if (!hit) continue;
      const p1 = h1.point.clone().applyMatrix4(ma.matrixWorld);
      const p2 = h2.point.clone().applyMatrix4(mb.matrixWorld);
      const world = p1.distanceTo(p2);
      if (Math.abs(world - hit.distance) > tol) frameMismatch++;
      best = Math.min(best, Math.min(world, hit.distance));
    }
    return best;
  };
  const parent = Object.fromEntries([...ids, '(ground)'].map((id) => [id, id]));
  const find = (x) => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  const join = (a, b) => { parent[find(a)] = find(b); };
  const touching = Object.fromEntries(ids.map((id) => [id, []]));
  const gaps = [];
  for (const id of ids) if (boxes[id].min.y <= tol) { join(id, '(ground)'); touching[id].push('(ground)'); }
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    const a = ids[i], b = ids[j];
    if (!boxes[a].clone().expandByScalar(reach).intersectsBox(boxes[b])) continue;
    const gap = gapOf(a, b);
    if (gap <= tol) { join(a, b); touching[a].push(b); touching[b].push(a); }
    else if (gap <= reach) gaps.push({ a, b, gap });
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
  return { tolerance: tol, touching_pairs: pairs, on_ground: ids.filter((id) => touching[id].includes('(ground)')), floating_groups: floating, touching, tests, frameMismatch };
}

window.renderScene = function (scene) {''')

open(path, 'w').write(s)
print('patched')
