const frameMat = new THREE.MeshStandardMaterial({ color: '#2a6f4f' });
const black = new THREE.MeshStandardMaterial({ color: '#1a1a1a' });
const metal = new THREE.MeshStandardMaterial({ color: '#aaaaaa' });
const brown = new THREE.MeshStandardMaterial({ color: '#6b4226' });

function tube(name, a, b, r, mat) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const len = A.distanceTo(B);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 12), mat);
  m.position.copy(A).add(B).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  m.name = name;
  scene.add(m);
  return m;
}

function wheel(name, x) {
  const g = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.025, 12, 48), black);
  g.add(tire);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.30, 0.008, 8, 48), metal);
  g.add(rim);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.1, 12), metal);
  hub.rotation.x = Math.PI / 2;
  g.add(hub);
  for (let i = 0; i < 6; i++) {
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.28, 4), metal);
    s.rotation.z = (i * Math.PI) / 6;
    s.position.set(0, 0, 0);
    // spoke lies along Y by default; rotate about Z
    g.add(s);
  }
  g.position.set(x, 0.355, 0);
  g.name = name;
  scene.add(g);
}
wheel('rearwheel', 0);
wheel('frontwheel', 1.10);

const R = [0, 0.355, 0], BB = [0.45, 0.28, 0], S = [0.40, 0.90, 0];
const H1 = [0.98, 0.90, 0], H2 = [1.02, 0.75, 0], F = [1.10, 0.355, 0];
tube('seattube', BB, S, 0.014, frameMat);
tube('toptube', S, H1, 0.014, frameMat);
tube('downtube', BB, H2, 0.016, frameMat);
tube('headtube', H1, H2, 0.02, frameMat);
tube('seatstay_l', [0, 0.355, 0.06], [0.40, 0.88, 0.04], 0.01, frameMat);
tube('seatstay_r', [0, 0.355, -0.06], [0.40, 0.88, -0.04], 0.01, frameMat);
tube('chainstay_l', [0, 0.355, 0.06], [0.45, 0.28, 0.04], 0.01, frameMat);
tube('chainstay_r', [0, 0.355, -0.06], [0.45, 0.28, -0.04], 0.01, frameMat);
tube('fork_l', [1.02, 0.75, 0.05], [1.10, 0.355, 0.05], 0.011, frameMat);
tube('fork_r', [1.02, 0.75, -0.05], [1.10, 0.355, -0.05], 0.011, frameMat);

tube('seatpost', [0.40, 0.90, 0], [0.38, 1.02, 0], 0.012, metal);
const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.05, 0.14), brown);
saddle.name = 'saddle';
saddle.position.set(0.39, 1.035, 0);
scene.add(saddle);

tube('stem', [0.98, 0.90, 0], [0.98, 1.05, 0], 0.012, metal);
tube('handlebar', [0.98, 1.05, -0.3], [0.98, 1.05, 0.3], 0.011, metal);

const crank = tube('crank', [0.45, 0.28, 0], [0.45, 0.28, 0.1], 0.015, metal);
crank.name = 'crankaxle';
tube('crankarm', [0.45, 0.28, 0.1], [0.45, 0.10, 0.1], 0.01, metal);
const pedal = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.02, 0.07), black);
pedal.name = 'pedal';
pedal.position.set(0.45, 0.10, 0.14);
scene.add(pedal);

tube('grip_l', [0.98, 1.05, 0.2], [0.98, 1.05, 0.3], 0.016, black);
tube('grip_r', [0.98, 1.05, -0.3], [0.98, 1.05, -0.2], 0.016, black);
tube('crankarm2', [0.45, 0.28, -0.1], [0.45, 0.46, -0.1], 0.01, metal);
tube('crankaxle2', [0.45, 0.28, 0], [0.45, 0.28, -0.1], 0.015, metal);
const pedal2 = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.02, 0.07), black);
pedal2.name = 'pedal2';
pedal2.position.set(0.45, 0.46, -0.14);
scene.add(pedal2);
