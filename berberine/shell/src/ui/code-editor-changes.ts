import { diff } from "@codemirror/merge";

// berberine `kit_components.content`: the changes that make one text into another, for the CodeEditor. A page uses
// code-editor.tsx, not this file. `diff` of @codemirror/merge 6.13.0 compares letters. With many small edits, such as a
// new name in each line, it gives up and replaces almost the whole text, and the cursor of a person goes with it. Thus
// `diff` first compares whole lines, with one letter for each line.

interface TextChange { from: number; to: number; insert: string }

/** The letters before the surrogates, which `diff` keeps together. With more different lines, two lines share a letter. */
const LETTERS = 0xd800;
/** Up to this size, `diff` compares each letter of a block of lines. */
const SMALL = 2000;

/** Each line as one letter. Two lines that differ only in their indent get the same one, as a formatter makes them. */
function lettersOf(lines: string[], letters: Map<string, string>): string {
  return lines.map((line) => {
    const text = line.trim();
    const letter = letters.get(text) ?? String.fromCharCode(letters.size % LETTERS);
    letters.set(text, letter);
    return letter;
  }).join("");
}

/** How many letters two lines share at their start and at their end. */
function shared(one = "", other = ""): number {
  const most = Math.min(one.length, other.length);
  let [start, end] = [0, 0];
  while (start < most && one[start] === other[start]) start += 1;
  while (end < most - start && one.at(-1 - end) === other.at(-1 - end)) end += 1;
  return start + end;
}

/** How many lines of two blocks belong together from the start. The other ones belong together from the end. */
function splitOf(before: string[], after: string[], count: number): number {
  const fromEnd = (index: number) => shared(before[before.length - count + index], after[after.length - count + index]);
  let [score, best, split] = [0, 0, 0];
  for (let index = 0; index < count; index += 1) {
    score += shared(before[index], after[index]) - fromEnd(index);
    if (score >= best) [best, split] = [score, index + 1];
  }
  return split;
}

/** The changes from `now` to `next`, in places of `now`. They touch no line that stays the same. */
export function changesTo(now: string, next: string): TextChange[] {
  const [old, young] = [now.split("\n"), next.split("\n")];
  const starts = [0];
  for (const line of old) starts.push((starts.at(-1) ?? 0) + line.length + 1);
  const start = (line: number) => starts[line] ?? 0;
  const changes: TextChange[] = [];

  const compare = (from: number, before: string, after: string) => {
    if (before === after) return;
    for (const { fromA, toA, fromB, toB } of diff(before, after, { scanLimit: 500, timeout: 50 })) changes.push({ from: from + fromA, to: from + toA, insert: after.slice(fromB, toB) });
  };
  /** Takes lines away, or adds some, at the end of the line before them: the cursor at the start of the next line stays there. */
  const replace = (line: number, end: number, added: string[]) => {
    if (line > 0) changes.push({ from: start(line) - 1, to: start(end) - 1, insert: added.map((text) => `\n${text}`).join("") });
    else changes.push({ from: 0, to: start(end), insert: added.map((text) => `${text}\n`).join("") });
  };

  let [a, b] = [0, 0];
  const pair = (count: number) => {
    for (const end = a + count; a < end; a += 1, b += 1) compare(start(a), old[a] ?? "", young[b] ?? "");
  };
  const letters = new Map<string, string>();
  for (const { fromA, toA, toB } of diff(lettersOf(old, letters), lettersOf(young, letters), { timeout: 50 })) {
    pair(fromA - a);
    const [before, after] = [old.slice(a, toA), young.slice(b, toB)];
    const count = Math.min(before.length, after.length);
    if (before.length === after.length) pair(count);
    else if (count > 0 && start(toA) - start(a) + after.join("\n").length <= SMALL) compare(start(a), before.join("\n"), after.join("\n"));
    else {
      const split = splitOf(before, after, count);
      pair(split);
      replace(a, toA - count + split, young.slice(b, toB - count + split));
      [a, b] = [toA - count + split, toB - count + split];
      pair(count - split);
    }
    [a, b] = [toA, toB];
  }
  pair(old.length - a);
  return changes;
}
