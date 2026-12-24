import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";

import type { UploadedImage } from "./read.ts";

/** How a call of the host ended. An answer of `useCall` fits. */
export type ImageAnswer = { ok: true; result?: unknown } | { ok: false; message: string };

/** What a person did: the images that came, or the ids of the images that go. */
export interface ImageChange {
  added: UploadedImage[];
  removed: string[];
}

interface Pending extends ImageChange {
  key: number;
}

interface ImagesOptions {
  value: readonly UploadedImage[] | undefined;
  onValueChange: ((images: UploadedImage[]) => void) | undefined;
  save: ((change: ImageChange) => Promise<ImageAnswer>) | undefined;
  onProblem: (problem: string) => void;
}

type Load = (image: UploadedImage) => Promise<ImageAnswer>;

const UNSEEN_MS = 10_000;
const LOAD_AGAIN_MS = [1000, 3000];
const messageOf = (error: unknown) => error instanceof Error ? error.message : String(error);
const has = (images: readonly UploadedImage[], id: string) => images.some((one) => one.id === id);

function changed(images: readonly UploadedImage[], { added, removed }: ImageChange): readonly UploadedImage[] {
  return [...images, ...added.filter((one) => !has(images, one.id))].filter((one) => !removed.includes(one.id));
}

/** Whether the list of the host does not show this change yet. A remove also waits for the add of its image. */
function unseen(given: readonly UploadedImage[], change: Pending, earlier: readonly Pending[]): boolean {
  if (change.added.some((one) => !has(given, one.id))) return true;
  return change.removed.some((id) => has(given, id) || earlier.some((one) => has(one.added, id)));
}

/**
 * The images of the page, or its own when the page gives none. With `save`, the host owns the list: the part sends only
 * what a person did, one change after the other, and shows it on top of the list of the host until that list has it. So an
 * old list of the host can hide nothing and undo nothing.
 */
export function useImages({ value, onValueChange, save, onProblem }: ImagesOptions) {
  const [own, setOwn] = useState<readonly UploadedImage[]>([]);
  const [pending, setPending] = useState<readonly Pending[]>([]);
  const [, drawAgain] = useReducer((times: number) => times + 1, 0);
  const given = value ?? own;
  const images = useMemo(() => pending.reduce(changed, given), [pending, given]);
  const queue = useRef(Promise.resolve());
  const lastKey = useRef(0);
  const latest = useRef({ images, onValueChange, save, onProblem });
  useLayoutEffect(() => { latest.current = { images, onValueChange, save, onProblem }; });
  useEffect(() => {
    setPending((now) => {
      const left = now.filter((one, at) => unseen(given, one, now.slice(0, at)));
      return left.length === now.length ? now : left;
    });
  }, [given, pending]);

  const drop = (key: number) => { setPending((now) => now.filter((one) => one.key !== key)); };
  const send = async (change: ImageChange, key: number) => {
    const answer = await (latest.current.save?.(change) ?? Promise.resolve({ ok: true as const })).catch((error: unknown): ImageAnswer => ({ ok: false, message: messageOf(error) }));
    if (!answer.ok) {
      drop(key);
      latest.current.onProblem(answer.message === "" ? "The images were not saved." : answer.message);
      return;
    }
    setOwn((now) => changed(now, change));
    setTimeout(() => { drop(key); }, UNSEEN_MS);
  };
  const change = (edit: (images: readonly UploadedImage[]) => ImageChange) => {
    const now = latest.current;
    const done = edit(now.images);
    if (done.added.length + done.removed.length === 0) return;
    const next = changed(now.images, done);
    latest.current = { ...now, images: next };
    if (now.save === undefined) {
      setOwn(next);
      drawAgain();
      now.onValueChange?.([...next]);
      return;
    }
    lastKey.current += 1;
    const key = lastKey.current;
    setPending((all) => [...all, { ...done, key }]);
    const run = () => send(done, key);
    queue.current = queue.current.then(run, run);
  };
  return { images, change };
}

/**
 * The picture of each image: its own, the one that a person just picked, or the one that `load` gives. Null: it is gone.
 * A load that fails runs two more times, and `lookAgain` asks for a picture that is gone one more time.
 */
export function usePictures(images: readonly UploadedImage[], load: Load | undefined) {
  const [pictures, setPictures] = useState<Readonly<Record<string, string | null | undefined>>>({});
  const asked = useRef(new Set<string>());
  const latest = useRef(load);
  useLayoutEffect(() => { latest.current = load; });

  const put = useCallback((id: string, picture: string | null | undefined) => {
    setPictures((now) => ({ ...Object.fromEntries(Object.entries(now).filter(([one]) => asked.current.has(one))), [id]: picture }));
  }, []);
  const ask = useCallback(async (image: UploadedImage, waits: readonly number[]) => {
    const answer = await (latest.current?.(image) ?? Promise.resolve({ ok: false as const, message: "no load" })).catch((error: unknown): ImageAnswer => ({ ok: false, message: messageOf(error) }));
    const [wait, ...later] = waits;
    if (answer.ok && typeof answer.result === "string" && answer.result !== "") put(image.id, answer.result);
    else if (wait === undefined || latest.current === undefined) put(image.id, null);
    else setTimeout(() => { if (asked.current.has(image.id)) void ask(image, later); }, wait);
  }, [put]);

  useEffect(() => {
    asked.current = new Set([...asked.current].filter((id) => has(images, id)));
    for (const image of images) {
      if (asked.current.has(image.id)) continue;
      asked.current.add(image.id);
      if (image.src === undefined) void ask(image, LOAD_AGAIN_MS);
      else put(image.id, image.src);
    }
  }, [images, ask, put]);
  useEffect(() => () => { asked.current = new Set(); }, []);

  const lookAgain = (id: string) => {
    const image = images.find((one) => one.id === id);
    if (image === undefined || pictures[id] !== null || load === undefined) return;
    put(id, undefined);
    void ask(image, []);
  };
  return { pictureOf: (image: UploadedImage): string | null | undefined => image.src ?? pictures[image.id], lookAgain };
}
