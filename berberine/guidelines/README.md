# @berberine/guidelines

The design rules of Apple and Material in one searchable record, a checker that measures drawn parts, and the widget Guidelines that shows both.

## The record

`data/guidelines.jsonl` has one rule on each line, 1,133 in all. Each rule is in our own words. It has a stable id, the guide pages that it comes from, its numbers, and the addresses of the pictures of the guide. `src/record.ts` has the fields. [`CODEBOOK.md`](CODEBOOK.md) tells how a rule is written.

| File | Content |
|---|---|
| `data/sources/` | What each agent wrote: the rules of each guide, the common rules, and the doubles |
| `data/links.jsonl` | The common rules and the rules of each guide that they replace |
| `data/ranks.jsonl` | The marks for look, use, and cost, and the level: `first`, `next`, `later`, `not-for-us` |
| `data/adopted.jsonl` | What the new look does with each rule of the level `first` |
| `data/asks.jsonl` | Questions that a person could ask to find the rule |
| `data/vectors.bin` | The meaning of each rule as numbers |

The repository is public, and the text and the pictures of the guides are not ours. Thus the record has no sentence of a guide and no picture. `scripts/check-sources.mjs` refuses a rule that repeats seven words of its source.

## Search

```bash
node scripts/find.mjs "the corners look off"
```

```ts
import { openGuidelines } from '@berberine/guidelines'

const search = await openGuidelines()
search.find('how big should a button be', { tier: 'both' }, 5)
search.get('both.pointer-target-size')
```

The search compares the meaning of the question with each rule, and adds a small part for equal words. `src/meaning.ts` runs the model all-MiniLM-L6-v2 on this computer with no package and no network. The model file is `minilm.bin` in the cache folder. Without the file, the search compares words only.

To make the model file, get `onnx/model_quantized.onnx` and `tokenizer.json` of `Xenova/all-MiniLM-L6-v2`. Then run this command.

```bash
node scripts/pack-model.mjs <model_quantized.onnx> <tokenizer.json> ~/.cache/berberine-guidelines/minilm.bin
```

`node eval/run.mjs` asks 48 questions with graded answers.

| Search | A good rule is in the first three | The first rule is good |
|---|---|---|
| Meaning and words | 98% | 83% |
| Words only | 83% | 71% |

## Checker

`scripts/look.mjs` opens the stories of a running Storybook in headless Chrome, measures each drawing, and counts the faults of 17 rules. `src/looks/rules.ts` has the rules. Each rule names its guidelines.

```bash
corepack pnpm --filter @berberine/storybook dev
node scripts/look.mjs --only button --list
node scripts/look.mjs --look plain
```

| Option | Effect |
|---|---|
| `--only <text>` | Only the stories with this text in the id |
| `--look today,next` | The looks to measure: `today`, `next`, or the name of a skin |
| `--mode light,dark` | The modes to measure |
| `--list` | One line for each fault |
| `--sums <file>` | Write the counts, which the widget shows |

## Scoring sheet for a skin framework

`data/skin-sheet.jsonl` has a test for each guideline that a skin framework can carry, and a reason for each one that is out. [`SKIN-SHEET.md`](SKIN-SHEET.md) tells how to test and how the score is counted. `scripts/skin-score.mjs` prints the score of a round of answers.

`data/skin-rounds/` keeps each round of a real framework. `round-1.jsonl` is the first round of the skin framework at commit `4fc41d1f`, and `round-2.jsonl` is the second round at commit `8e14e3e4`. In round 2, the judges tested the 207 guidelines that the change can touch and 48 of the others. The other answers come from round 1. `round-3.jsonl` is the third round at commit `b3376762`. In round 3, the judges tested the 201 guidelines that the text sizes, the motion, and the new checks can touch. The other answers come from round 2. `round-4.jsonl` is the fourth round at commit `2974b6f3`. In round 4, the judges tested 179 guidelines again, because the stricter checks of a skin file can change them. The other answers come from round 3. `round-5.jsonl` is the fifth round at commit `30600031`. In round 5, the judges tested the 198 guidelines that the new states, sizes, and spaces can touch. The other answers come from round 4. `round-6.jsonl` is the sixth round at commit `cc174974`. In round 6, the judges tested the 295 guidelines that the arrangement, the icons, the new colours, and the new motion can touch. The other answers come from round 5. `round-7.jsonl` is the seventh round at commit `7613e696`. In round 7, the judges tested the 311 guidelines that the new materials, the made looks, the wider sizes, and the new pieces can touch. The other answers come from round 6. The part `icons` counts as covered since round 6. Each answer that is not a full point says what the framework lacks, and `gap` names the group of the gap. `new-look.skin.json` is the new look written as a skin for that framework.

## Widget

`scripts/install-widget.mjs` puts the source of the widget in `~/berberine-widgets/guidelines`. Then an agent installs that folder with `widget_install`. The widget loads a picture from its guide when a person opens the rule, and keeps it in the cache folder. `scripts/prefetch.mjs` loads the pictures of one level before.

## Make the record again

Run the scripts in this order.

1. `scripts/fetch.mjs` gets the pages of both guides.

2. `scripts/extract.mjs` makes numbered text and a list of pictures from them.

3. `scripts/build-record.mjs` joins the files of `data/` into `data/guidelines.jsonl`.

4. `scripts/build-vectors.mjs` makes `data/vectors.bin`.

The cache folder is `~/.cache/berberine-guidelines`. The variable `BERBERINE_GUIDELINES_CACHE` names another folder.
