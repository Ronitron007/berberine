# Fit with the widget system `repo_fit`

This file records what the widget system has and does not have for a canvas widget. It is a part of `canvas_research`.

A read-only agent read the repository at `main` `f158c36f14` on 2026-12-01. Each line is "verified (the agent read the file)", unless the line has a different label.

## Facts `repo_fit.facts`

- The MCP tools are `widget_describe`, `widget_call`, `widget_changes`, `widget_template`, `widget_install`, `widget_reload`, `widget_remove`, and `library_template`. `deepwidgets/mcp/src/index.ts:153-157`, `:900-992`.

- Each MCP tool result is text and `structuredContent`. No code under `deepwidgets/` makes an `image` content block. `deepwidgets/mcp/src/index.ts:346-358`.

- No path gives an agent a picture of a widget. `capturePage` occurs only in `tools/smoke-desktop.mjs:2283`. The render check returns only strings.

- The kit core has react, react-dom, the types of the two, `@openuidev/react-lang`, zod, `@deepwidgets/widget-kit`, and `@deepwidgets/shell`. `deepwidgets/kit/src/folder.ts:17-26`.

- `three` is not in `pnpm-lock.yaml`. inferred: an agent can add `three` as a kit extra.

- A widget origin sends this policy: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'`. `apps/desktop/src/deepwidgets-origin.ts:137`.

- inferred from that policy: a page can use WebGL, same-origin workers, and `data:` images. A page cannot use blob workers, `blob:` images, WebAssembly, or requests to other hosts.

- An agent calls a widget with `widget_call {slug, action, args}`. The page gets SSE frames that have only a revision number. Then the page runs its queries again. `deepwidgets/widgets/src/index.ts:801`, `:994`, `:1348`.

- The state is in the tables `state`, `program`, `requests`, and `windows`. There is no file store and no blob store. The runtime has no size limit. inferred: the 300 MiB default of the HTTP bridge applies.

- A new built-in widget touches these places: `BUILT_IN_WIDGET_FOLDERS` (`deepwidgets/widgets/src/index.ts:54`), the `web` template list (`packages/util/official-bundles/src/bundles.ts:18`), `apps/cli/package.json:92-100`, a Vite entry of the shell or a page link, and the smoke lists.

- A widget window has `sandbox:true`. No file in `apps/desktop/src` sets a GPU switch. `apps/desktop/src/deepwidgets-windows.ts:266-280`.

## Gaps for a canvas widget `repo_fit.gaps`

- No picture goes back to the agent. There is no capture, and there is no image block.

- `three` is not in the kit core.

- The policy does not permit WebAssembly or `blob:`. Thus a page cannot run a CSG kernel such as manifold-3d or replicad. A page also cannot use a texture from a blob.

- There is no blob store. A raster paint layer or an imported mesh has no place to stay.

- The policy has `script-src 'self'`. Thus a page cannot run code that a model writes. Model-written three.js fits only the page install path (`widget_install` with `page/`). A declarative scene fits `widget_call` and the widget state.
