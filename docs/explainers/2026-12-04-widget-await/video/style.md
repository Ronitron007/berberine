# Style of the explainer `widget_await` `explainer_await.style`

## Look `style.look`

The subject is messages, records, and times. The viewer must read real JSON on the screen. The look is a lab notebook of an engineer: precise, quiet, and forensic.

- Ground: warm paper. The paper keeps long code panels calm and keeps the look apart from the dark 3Blue1Brown look.

- Data: white panels with a thin ink border, in a mono font. Every value on a panel comes from `src/data.json`, which `scripts/extract_data.py` copies from the run files.

- Engine: Remotion 4.0.547 (React and TypeScript). The reason: frame-exact layout of long text and tables, the pins and the pattern of the TWIM project, and one file for each scene.

## Palette `style.palette`

One color for each concept. A color never changes its meaning.

| Token | Hex | Concept |
|---|---|---|
| `paper` | `#F4F1EA` | Ground |
| `ink` | `#1B1F24` | Text and borders |
| `muted` | `#6B6F76` | Notes, axes, labels of a source |
| `page` | `#0F766E` | The page and the person (`by: "user"`) |
| `host` | `#3730A3` | The widget host |
| `log` | `#B45309` | The change log, records, cursors |
| `call` | `#15803D` | The call record and the outcome `ok` |
| `agent` | `#9D174D` | The agent, the model, the agent app |
| `mcp` | `#1D4ED8` | MCP messages (requests, responses, notifications) |
| `fault` | `#DC2626` | A finding, a mistake, the empty part of the path |

## Fonts `style.fonts`

- IBM Plex Sans for prose and labels. License: SIL Open Font License 1.1.

- IBM Plex Mono for JSON, code, records, and cursors. License: SIL Open Font License 1.1.

Both load through `@remotion/google-fonts`.

## Sizes `style.sizes`

The composition is 1920 by 1080. The draft renders at a scale of 2/3 (1280 by 720).

| Use | Size at 1080p | Size at 720p |
|---|---|---|
| Scene title | 54 px | 36 px |
| Prose, labels | 34 px | 23 px |
| JSON and code | 30 px | 20 px |
| Source label | 22 px | 15 px |

No text is smaller than 22 px at 1080p.

## Motion `style.motion`

- One easing for all moves: `Easing.bezier(0.2, 0.8, 0.2, 1)`, 18 frames.

- Text and panels enter with opacity and a rise of 24 px. They leave with opacity only.

- A beat is the start of one sentence of the take (`src/beats.json`). Each scene starts its steps at beats, so the picture follows the voice.

- A lit field gets a colored background at 18% and a 3 px left bar in the color of its concept. Only one field is lit at a time.

- At most about 12 lines of JSON and one table on the screen at one time. A long table shows row by row.

- Animate only from `useCurrentFrame()` with `interpolate()` and `spring()`. No CSS transitions.

## Motif `style.motif`

- The outline strip: five boxes at the top of each scene, `page` → `widget host` → `change log` → `?` → `agent`. The box of the scene is lit. In `part.design` and later, `?` reads `widget_await`.

- The record ticket: each record is a ticket with its `seq` on a tab at the left, in `log` color. A call record has a `call` color tab. The ticket ties to the ticket image of the scene `request_and_response`.

- The source tag: a small `muted` line at the bottom left names the file of the data on the screen, such as `runs/claude-2026-12-03T17-46-30-002Z/changes.json`.

## Audio `style.audio`

The scenes play their takes with `<Audio>` inside each scene, from `public/audio/<scene>.wav`. `src/durations.json` sets the length of each scene from ffprobe of its take. The pilot uses a scratch take of macOS `say`. The real takes replace it. For a real take, sentence starts come from Whisper word timings, as `scripts/beats_from_words.py` of the TWIM project does (`~/Practice/MeditationPractice/explainers/2026-11-28-twim/video/twim/scripts/`).

## Pilot `style.pilot`

The pilot is the scene `the_timeline`, with a scratch take of macOS `say` (voice Samantha, 165 words a minute, `scripts/scratch_take.py`). It ran end to end on 2026-12-04: take, beats, render, and audio in the MP4. What the pilot changed:

- A render with `--scale` of 2/3 fails, because the height is not a whole number. Render at 1920 by 1080, then make the 720p copy with `ffmpeg -vf scale=1280:720`.

- At 26 px, JSON and record labels were 17 px at 720p, below the floor. All code text is now 30 px at 1080p.

- A panel of one record must follow the voice. The panel of record 6 shows while the voice names record 6, and the panel of record 8 replaces it when the voice names records 7 and 8.

- `remotion.config.ts` sets `setOverwriteOutput(false)`, so a render never replaces an older render. Each render gets a new suffix.
