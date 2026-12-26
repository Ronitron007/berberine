# Notices of the 3D scene

The folders `page/vendor/` and `src/vendor/` hold bundled code of other projects. The rest of this widget is berberine code.

| File | Holds |
|---|---|
| `page/vendor/scene.js` | `@openuidev/threejs-lang` 0.0.0 with `@openuidev/lang-core` 1.3.0, three.js r187, and zod 4.6.6 |
| `src/vendor/lang.js` | the parser of `@openuidev/lang-core` 1.3.0, with zod 4.6.6 |
| `src/vendor/catalog.js` | the component schema that `@openuidev/threejs-lang` 0.0.0 writes, and its drawing guide with the changes below |

The `.d.ts` files beside them are berberine code.

## Source and changes

The two OpenUI packages come from https://github.com/jaibhasin/openui, a fork of https://github.com/thesysdev/openui, at the commit `02a8fbee4b4bf4d439063a078f184744d78f8c97`. `docs/explore/scene-slot/build-vendor.mjs` in the berberine repository makes the bundles. It changes the source in six places:

- The usage events of the parser are removed.

- A started query fetch has a `catch`.

- The canvas goes into the element `[data-scene-canvas]` of the page, when the page has one.

- A formula that a drawing uses in many places is worked out one time in each pass, and an inner `@Each` keeps its own loop variable.

- The tag of a `Label` stays inside the picture, and its dot stays on its part while the drawing turns.

- The drawing guide leaves out what this widget refuses or does not teach, and names the shared options of the parts one time.

## OpenUI

The `package.json` of each of the two packages gives the license MIT. The license file is in the root of the repository.

```text
The MIT License (MIT)

Copyright (c) 2011-2024 Thesys Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## three.js

From https://github.com/mrdoob/three.js, release r187 (npm `three` 0.187.0).

```text
The MIT License

Copyright © 2010-2026 three.js authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## zod

From https://github.com/colinhacks/zod, version 4.6.6.

```text
MIT License

Copyright (c) 2025 Colin McDonnell

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
