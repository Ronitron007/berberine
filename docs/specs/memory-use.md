# Memory use `memory_use`

On 2027-01-02 the operator saw that berberine used 1 GB of memory with no widget on. This spec records the measurement and the three changes that the operator approved on that day.

## What used the memory `memory_use.measured`

The app was 0.3.19, build 22, after 2 hours and 40 minutes. The numbers are the physical footprint of each process.

| Process | Memory |
|---|---|
| The host | 448 MB |
| Electron main | 158 MB |
| The pages of the app (switcher, panel, dock) | 148 MB |
| The page of the one widget that was on | 74 MB |
| The hidden DSH window | 63 MB |
| The GPU process | 59 MB |
| The esbuild service | 39 MB |
| The network process and one small page process | 27 MB |

An empty Electron app of the same version used 86 MB. Each open AI chat also runs one MCP adapter of about 29 MB. The part `connect.native` of `docs/specs/connect.md` makes it smaller.

## The host gives memory back early `memory_use.host_heap`

- Electron main starts the host with the V8 flag `--optimize-for-size`.

- The growth of the host is not a leak. V8 keeps the memory that a call released. In one run with no flag, the live heap grew only from 53 to 56 MB after 16 turns on and off and 280 other calls. In the runs of the table below, the footprint of a host with no flag grew by about 100 MB.

The measurement used a copy of the data home, with the host of 0.3.19 and no window. Each value is the mean of two runs.

| | No flag | `--optimize-for-size` |
|---|---|---|
| Footprint after the start | 227 MB | 139 MB |
| Footprint after 6 turns on and off, and 250 other calls | 325 MB | 152 MB |
| Start of the host | 0.87 s | 0.91 s |
| `widget_list`, median | 11.8 ms | 11.9 ms |
| One turn on and one turn off, median | 0.82 s | 0.99 s |
| One turn on and one turn off, CPU time | 0.92 s | 1.41 s |

- With the flag, the footprint stayed from 149 to 153 MB through 32 turns on and off and 960 other calls.

- `--max-semi-space-size=2` alone gave 166 MB after the start, but 279 MB after the calls. `--optimize-for-size` with a semi-space of 8 MB gave no better value than the flag alone.

## No DSH window on macOS `memory_use.dsh_window`

- On macOS, Electron main makes no DSH window. Nobody can see that window (`main_widget.provisional`).

- With `BERBERINE_DSH_WINDOW=1`, Electron main makes the hidden window as before. `tools/smoke-desktop.mjs` sets this key, because its checks read the DSH page.

- A second launch, `berberine://open`, and a click on the Dock icon open the panel, as before.

- On Windows and Linux, the app keeps the DSH window.

## No idle build tool `memory_use.build_tool`

- The gate `compile` stops the esbuild service when its last open build ends. The next build starts the service again.

- A build that ends must not stop a service that another build uses.

## Checks `memory_use.checks`

- `apps/desktop/tests/host-process.spec.ts` checks the flag in the arguments of the real child process.

- `apps/desktop/tests/main-startup.spec.ts` checks that macOS gets no DSH window, and that a second launch opens the panel.

- `berberine/mcp/tests/build-tool-stop.test.ts` checks that three parallel builds each give their own answer, and that no esbuild process stays.

- `tools/smoke-packaged-app.mjs` checks that the packaged app makes no DSH window.
