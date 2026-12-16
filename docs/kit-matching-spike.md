# Spike spec: small embedding model for kit matching

Dec 16, 2026 · @Rohan

Hand this whole page to a coding agent on Rohan's Mac. It says what the spike needs, what to run, and what to bring back.

## Goal

Find out whether a small code embedding model, run locally, can tell which kit component a hand-made component or bare HTML element in a widget should be. The answer is a number: how often the right kit part comes first, and how often it is in the top three.

This spike measures. It does not wire anything into Berberine.

## Background

- Berberine widgets are written by agents. Many hand-make parts that the kit (catalog shadcn-widgets@1, 24 components) already has, or should have.
- Detection is done. The TypeScript parser found 1,039 elements and 80 hand-made components in the 12 installed widgets, with no tag missed. That data is on branch `rohan/parts-detect-dataset`.
- The 12 installed widgets are on branch `spike/installed-widgets`, commit `672675260a`.
- 2026 tests found even large embedding models catch only 29 to 42% of code that does the same job written differently. So the study plan is: rules first, then a small model shortlists three kit parts, then the agent picks one.
- Known blind spots: what a canvas draws, and 9 real controls written as plain divs.

## What the agent needs

- The repo `Ronitron007/berberine` cloned on the Mac, with both branches above fetched.
- Node (the repo's own version). Python only if the chosen runtime needs it.
- The model: Jina's code embedding model, about 137 million parameters. Check its exact name and licence on its official model page before downloading, and note both in the results.
- Core ML as the runtime, since Berberine runs only on Mac for now. Convert the model to a Core ML package with Apple's coremltools, run it on the Mac, and first check that its outputs match the original model's on a few samples. Python is fine for the conversion and the scoring.
- Enough disk for the model, a few hundred MB.

## Rules

- No regex anywhere. Use the TypeScript compiler API or the dataset's own fields to read code.
- Work on a new branch off `rohan/parts-detect-dataset`. Change no app code. Do not merge.
- Everything runs locally. Send no widget code to any outside service.
- Download only the model and the packages needed to run it.
- Report honestly: anything not run, not checked or guessed is marked as such.

## Steps

1. **Read the dataset.** Open the detection data and its notes. Confirm the 80 hand-made components and 1,039 elements, and find the hand-checked list of which kit part each one should be. If there is no hand-checked list, stop at this step, make one for the 80 components, and mark it as the agent's own labels.
2. **Rules baseline.** Score a rules-only match first (tag name, role, props from the parser) against the hand-checked list. This is the number the model has to beat.
3. **Embed the kit.** For each of the 24 kit components, embed its source code. Make a second version that adds its name and one-line purpose.
4. **Embed the widgets' parts.** For each of the 80 hand-made components and the bare-HTML controls, embed its source, with and without its name.
5. **Shortlist.** For each part, rank kit components by cosine similarity and keep the top three.
6. **Score.** Report top-1 and top-3 accuracy, how many top picks are wrong, and the same split by kind of part (inputs, layout, display). List every part where the right answer was not in the top three.
7. **Compare.** Put rules, code-only embedding and code-plus-name embedding side by side.
8. **Cost.** Record model size on disk, load time, time per part, memory used, and whether Core ML ran it on the Neural Engine, GPU or CPU.
9. **Missing parts.** Note which parts matched nothing well, and check them against the seven missing kit parts already found (textarea, field, tooltip, toggle group, collapsible, list row, icon).

## What to bring back

- A results file in the repo under `docs/spikes/`, with the numbers, the comparison table and the failure list.
- The script, on the new branch, runnable with one command.
- A child page under the Notion page "Berberine: Claude's work log" with Ask, Why, Started and finished, What was done, What was searched, Findings, Conclusions (Claude's view), Gaps, Outputs.
- A short answer first: does the small model beat rules, and by how much.

## Not in this spike

- Wiring the scan into install, or into the agent's writing loop.
- Packaging the model into Berberine.
- Any automatic rewriting of widget code.
