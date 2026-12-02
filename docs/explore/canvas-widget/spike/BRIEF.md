# Brief for one run

You take part in a small experiment. The operator researches how well a model builds a 3D scene when it can look at a render of its own work. The operator's goal is a canvas widget where models draw in 3D. Your run is one data point. Do the task plainly. Do not try to help the experiment in any other way.

Your prompt gives you four values: OBJECT, FORMAT_FILE, EXT, and RUN.

## Task

Build OBJECT as a 3D scene, in the format that FORMAT_FILE describes. Make it recognisable at a glance and physically sensible: true proportions, parts that touch in the real thing touch here, nothing floats, nothing pokes through another part.

## Steps

1. Read FORMAT_FILE. Read no other file outside RUN. Other runs would bias you.

2. Write `RUN/v0.EXT` from your head. Run nothing and render nothing before v0 is saved. v0 must be your honest first attempt.

3. Render v0 with this command, from the repository root:

   ```
   apps/desktop/node_modules/.bin/electron docs/explore/canvas-widget/spike/render.cjs RUN/v0.EXT RUN/v0
   ```

   It prints one JSON line. Ignore a line that starts with `sandbox_extension_issue_file`. On success the JSON names a PNG and a readback file. The PNG has four views (ISO, FRONT, RIGHT, TOP) with the axes, a ground grid, and a label on each part. The readback has the measured box of each part, and automatic checks (`floating`, `below_ground`, `overlap`). The boxes are axis-aligned, so a rotated part reads larger than it is, and an `overlap` can be intended. On failure the JSON has `error`.

   Two options exist. `--focus=id,id` frames only those parts. `--no-labels` hides the labels. With an option, use another out-prefix, such as `RUN/v0-focus`.

4. Look at the PNG with the Read tool, and read the readback. Decide what is wrong.

5. If something is wrong, save a corrected full copy as `RUN/v1.EXT`, render it to `RUN/v1`, and look again. Never edit an earlier version. You can make at most 3 corrected versions: v1, v2, v3. Stop as soon as you would change nothing.

6. A fix for a render error counts as a corrected version.

## Rules

- The operator's standing rule is Look Before You Build: research what already exists before you build. For this run that research is done. Do not search the web, and do not install anything.
- Write only inside RUN.
- Do not start sub-agents or background tasks.
- Do not make up a result. If a render fails and you cannot fix it, say so.

## Final reply (at most 150 words)

- The versions you made.
- For each look: what you noticed, and whether you noticed it in the picture or in the readback numbers.
- What you changed.
- One line: what information you were missing.
