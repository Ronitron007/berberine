import { useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";

import type { UploadedImage } from "./read.ts";

/** How a call of the host ended. An answer of `useCall` fits. */
export type ImageAnswer = { ok: true; result?: unknown } | { ok: false; message: string };

type Change = (images: UploadedImage[]) => void | Promise<ImageAnswer>;
type Edit = (images: readonly UploadedImage[]) => readonly UploadedImage[];

const REFRESH_MS = 3000;
const idsOf = (images: readonly UploadedImage[]) => images.map((one) => one.id).join(" ");
const messageOf = (error: unknown) => error instanceof Error ? error.message : String(error);

interface Held {
  images: readonly UploadedImage[];
  /** The ids that the page gave when the change started. */
  from: string;
  saved: boolean;
}

/**
 * The images of the page, or its own when the page gives none. Changes run one after the other. While the host saves one,
 * the new list shows. It stays until the page gives another list, and a refusal takes it back.
 */
export function useImages(value: readonly UploadedImage[] | undefined, onValueChange: Change | undefined, onProblem: (problem: string) => void) {
  const [own, setOwn] = useState<readonly UploadedImage[]>([]);
  const [held, setHeld] = useState<Held | null>(null);
  const [, drawAgain] = useReducer((times: number) => times + 1, 0);
  const given = value ?? own;
  const fresh = held?.saved === true && held.from !== idsOf(given);
  const shown = held === null || fresh ? given : held.images;
  const queue = useRef(Promise.resolve());
  const latest = useRef({ images: shown, given, kept: value === undefined, onValueChange, onProblem });
  useLayoutEffect(() => { latest.current = { images: shown, given, kept: value === undefined, onValueChange, onProblem }; });

  useEffect(() => {
    if (held?.saved !== true) return;
    const timer = setTimeout(() => { setHeld(null); }, fresh ? 0 : REFRESH_MS);
    return () => { clearTimeout(timer); };
  }, [held, fresh]);

  const run = async (edit: Edit) => {
    const now = latest.current;
    const next = edit(now.images);
    if (idsOf(next) === idsOf(now.images)) return;
    latest.current = { ...now, images: next };
    if (now.kept) setOwn(next);
    drawAgain();
    const saving = now.onValueChange?.([...next]);
    if (saving === undefined) return;
    const holding = { images: next, from: idsOf(now.given), saved: false };
    setHeld(holding);
    const answer = await saving.catch((error: unknown): ImageAnswer => ({ ok: false, message: messageOf(error) }));
    if (answer.ok) {
      setHeld({ ...holding, saved: true });
      return;
    }
    latest.current = { ...latest.current, images: now.images };
    if (now.kept) setOwn(now.images);
    setHeld(null);
    now.onProblem(answer.message === "" ? "The images were not saved." : answer.message);
  };
  const change = (edit: Edit) => {
    const next = () => run(edit);
    queue.current = queue.current.then(next, next);
  };
  return { images: shown, change };
}

/** The picture of each image: its own, the one that a person just picked, or the one that `load` gives. Null: it is gone. */
export function usePictures(images: readonly UploadedImage[], load: ((image: UploadedImage) => Promise<ImageAnswer>) | undefined) {
  const [pictures, setPictures] = useState<Readonly<Record<string, string | null>>>({});
  const asked = useRef<string[]>([]);
  useEffect(() => {
    const ids = images.map((one) => one.id);
    const put = (id: string, picture: string | null) => {
      setPictures((now) => ({ ...Object.fromEntries(Object.entries(now).filter(([one]) => asked.current.includes(one))), [id]: picture }));
    };
    asked.current = asked.current.filter((id) => ids.includes(id));
    for (const image of images) {
      if (asked.current.includes(image.id)) continue;
      asked.current.push(image.id);
      if (image.src !== undefined) put(image.id, image.src);
      else if (load === undefined) put(image.id, null);
      else {
        load(image).then(
          (answer) => { put(image.id, answer.ok && typeof answer.result === "string" && answer.result !== "" ? answer.result : null); },
          (error: unknown) => { console.error(`ImageUpload "${image.name}":`, error); put(image.id, null); },
        );
      }
    }
  }, [images, load]);
  return (image: UploadedImage): string | null | undefined => image.src ?? pictures[image.id];
}
