# Scene format: three.js code

A scene is one JavaScript file. The renderer runs it as a function body. Two names are in scope:

- `THREE`: three.js r170, the core build only. There are no addons, no loaders, and no imports.
- `scene`: a `THREE.Group`. Add your objects to it.

## Space

- Right-handed. Y is up. The ground is the plane y = 0.
- X points right in the FRONT view. Z points toward the FRONT camera.
- Lengths are in metres.

## Rules

- Add objects with `scene.add(...)`.
- Give each top-level object a short unique `.name`. The renderer labels and measures the top-level objects by name.
- Do not add lights, a camera, a renderer, animation, DOM access, network access, or textures from a URL. The renderer adds the lights, a ground grid at y = 0, and the axes.

## Example

```js
const grey = new THREE.MeshStandardMaterial({ color: '#888888' });
const slab = new THREE.Mesh(new THREE.BoxGeometry(1, 0.1, 1), grey);
slab.name = 'slab';
slab.position.set(0, 0.05, 0);
scene.add(slab);
```
