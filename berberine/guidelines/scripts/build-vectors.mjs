import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { availableParallelism } from "node:os";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { readMeaning } from "../src/meaning.ts";
import { parseGuidelines } from "../src/record.ts";
import { vectorOf, writeVectors } from "../src/search.ts";
import { cacheFolder } from "../src/cache.ts";

const DATA = new URL("../data/", import.meta.url);

if (isMainThread) {
  const guidelines = parseGuidelines(await readFile(new URL("guidelines.jsonl", DATA), "utf8"));
  const hands = Math.max(1, Math.floor(availableParallelism() / 2));
  const parts = await Promise.all(Array.from({ length: hands }, (_, hand) => new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: guidelines.filter((_guideline, at) => at % hands === hand) });
    worker.once("message", resolve);
    worker.once("error", reject);
  })));
  const found = new Map(parts.flat());
  const size = found.values().next().value.length;
  await writeFile(new URL("vectors.bin", DATA), writeVectors(new Map([...found].sort(([one], [other]) => one < other ? -1 : 1)), size));
  console.log(`${found.size} guidelines, ${size} numbers each`);
} else {
  const meaning = readMeaning(await readFile(join(cacheFolder(), "minilm.bin")));
  parentPort.postMessage(workerData.map((guideline) => [guideline.id, vectorOf(guideline, meaning)]));
}
