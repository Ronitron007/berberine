import { announce } from "@ui-sdk/core";
import { createFileInputController, FileInput, FileInputDropzone, FileInputTrigger } from "@ui-sdk/react/file-input";
import { ImageOffIcon, ImagePlusIcon, XIcon } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState } from "react";

import { clsx } from "clsx";

import { type ImageAnswer, type ImageChange, useImages, usePictures } from "./image-upload/images.ts";
import { useAlone, usePaste } from "./image-upload/paste.ts";
import { BIGGEST_FILE, cannotShow, leftOut, readImage, TYPES, type UploadedImage, whyNot } from "./image-upload/read.ts";
import { View } from "./image-upload/view.tsx";

export interface ImageUploadProps {
  /** What the images are, such as "Screenshots". It is also the accessible name of the group. */
  label: string;
  /** Keeps the label for a screen reader only. */
  hideLabel?: boolean;
  /** The images. With no value, the part keeps them itself, and a new `key` empties it. */
  value?: readonly UploadedImage[];
  /** Runs with the whole new list, for images that only the page keeps, such as in a draft. It does not run with `save`. */
  onValueChange?: (images: UploadedImage[]) => void;
  /**
   * Keeps the images in the widget. It gets only what a person did, so it never overwrites a change of an agent:
   * `({ added, removed }) => call("changeImages", { added, removed })`. `added` has each picture in `src`, at most 2000 px on
   * its longer side, and `removed` has ids. The change shows at once, and a refusal takes it back and shows its message.
   */
  save?: (change: ImageChange) => Promise<ImageAnswer>;
  /** Gets the picture of an image with no `src`, as a data: URL: `({ id }) => call("image", { id })`. */
  load?: (image: UploadedImage) => Promise<ImageAnswer>;
  /** The most images. The default is 4. */
  max?: number;
  /** Takes no image and removes none. A person can still look at the images. */
  disabled?: boolean;
  /** Layout classes of the outer element, such as a width. */
  className?: string;
}

const READ_MS = 4000;
const NO_FILES: File[] = [];
const FOCUS = "focus-visible:outline-(length:--brne-focus-width,2px) focus-visible:outline-offset-(--brne-focus-gap,3px) focus-visible:outline-focus";
const count = (images: number) => `${String(images)} ${images === 1 ? "image" : "images"}`;

interface TileProps {
  image: UploadedImage;
  /** Such as "image 1 of 3, bug.png". */
  name: string;
  /** Undefined while it loads, and null when it is gone. */
  picture: string | null | undefined;
  onOpen: () => void;
  onRemove: (() => void) | undefined;
}

function Tile({ image, name, picture, onOpen, onRemove }: TileProps) {
  return (
    <li className="relative size-16" data-brne="image-upload-image">
      <button
        type="button"
        aria-label={`Show ${name}`}
        title={image.name}
        onClick={onOpen}
        className={clsx("flex size-full items-center justify-center rounded-md brne-raised", FOCUS, picture === undefined && "animate-pulse bg-foreground/12 motion-reduce:animate-none")}
      >
        {picture === null ? <ImageOffIcon aria-hidden="true" className="size-(--brne-icon-large,--spacing(5)) text-muted-foreground" /> : null}
        {typeof picture === "string" ? <img src={picture} alt="" draggable={false} className="size-full rounded-[inherit] object-cover" /> : null}
      </button>
      {onRemove === undefined ? null : (
        <button
          type="button"
          aria-label={`Remove ${name}`}
          onClick={onRemove}
          className={clsx("absolute end-0 top-0 flex size-[max(24px,--spacing(6))] items-center justify-center rounded-sm rounded-se-md transition-colors brne-raised", FOCUS, "focus-visible:z-1")}
          data-brne="image-upload-remove"
        >
          <XIcon aria-hidden="true" className="size-(--brne-icon-tiny,--spacing(3))" />
        </button>
      )}
    </li>
  );
}

interface TilesProps {
  images: readonly UploadedImage[];
  pictureOf: (image: UploadedImage) => string | null | undefined;
  onOpen: (id: string) => void;
  onRemove: ((image: UploadedImage, at: number) => void) | undefined;
}

function Tiles({ images, pictureOf, onOpen, onRemove }: TilesProps) {
  if (images.length === 0) return null;
  return (
    <ul className="contents">
      {images.map((image, at) => (
        <Tile
          key={image.id}
          image={image}
          name={`image ${String(at + 1)} of ${String(images.length)}, ${image.name}`}
          picture={pictureOf(image)}
          onOpen={() => { onOpen(image.id); }}
          onRemove={onRemove === undefined ? undefined : () => { onRemove(image, at); }}
        />
      ))}
    </ul>
  );
}

const QUIET = "text-muted-foreground group-hover/add:text-inherit group-data-drag-accept/drop:text-inherit";

/** The button that opens the file picker: the whole width with a hint while there is no image, and then a tile. */
function Add({ small, hidden, max, disabled }: { small: boolean; hidden: boolean; max: number; disabled: boolean }) {
  const name = max === 1 ? "Add an image" : "Add images";
  const look = clsx(
    "group/add border-dashed brne-well transition-colors disabled:pointer-events-none disabled:opacity-(--brne-fade,45%)",
    "hover:bg-accent group-data-drag-accept/drop:border-solid group-data-drag-accept/drop:border-primary-border group-data-drag-accept/drop:bg-accent motion-reduce:transition-none",
    FOCUS,
  );
  if (small) {
    return <FileInputTrigger aria-label={name} disabled={disabled} className={clsx("flex size-16 shrink-0 items-center justify-center rounded-md", hidden ? "sr-only" : look)} data-brne="image-upload-add"><ImagePlusIcon aria-hidden="true" className={clsx("size-(--brne-icon-large,--spacing(5))", QUIET)} /></FileInputTrigger>;
  }
  return (
    <FileInputTrigger disabled={disabled} className={clsx("flex min-h-16 w-full min-w-0 items-center justify-center gap-2.5 rounded-md px-3 py-2 text-start", look)} data-brne="image-upload-add">
      <ImagePlusIcon aria-hidden="true" className={clsx("size-(--brne-icon-large,--spacing(5)) shrink-0", QUIET)} />
      <span className="flex min-w-0 flex-col">
        <span className="brne-text-control-small">{name}</span>
        <span className={clsx("brne-text-label brne-own-hint group-data-drag-accept/drop:hidden", QUIET)}>or paste, or drop {max === 1 ? "one" : "them"} here</span>
        <span className="hidden brne-text-label brne-own-hint group-data-drag-accept/drop:block">Drop to add</span>
      </span>
    </FileInputTrigger>
  );
}

/** The sentence of the last refusal. The next change clears it, after a person had the time to read it. */
function useProblem() {
  const [problem, setProblem] = useState("");
  const since = useRef(0);
  return {
    problem,
    setProblem: (text: string) => {
      since.current = Date.now();
      setProblem(text);
    },
    clearProblem: () => {
      const shown = since.current;
      setTimeout(() => { if (since.current === shown) setProblem(""); }, Math.max(0, shown + READ_MS - Date.now()));
    },
  };
}

/** Moves the focus to a control that is still there, after the one with the focus went away. */
function useRefocus(images: readonly UploadedImage[]) {
  const root = useRef<HTMLDivElement>(null);
  const goal = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (goal.current === null) return;
    const tiles = root.current?.querySelectorAll<HTMLElement>("[data-brne=image-upload-remove]") ?? [];
    const next = tiles[Math.min(goal.current, tiles.length - 1)] ?? root.current?.querySelector<HTMLElement>("[data-brne=image-upload-add]");
    goal.current = null;
    if (document.activeElement === document.body) next?.focus();
  }, [images]);
  return { root, refocus: (at: number) => { if (root.current?.contains(document.activeElement) === true) goal.current = at; } };
}

/**
 * Lets a person add images with a button, by paste, or by drop, and look at them. It shrinks each one in the page. To keep them, the widget needs the host files of `recipes`.
 * @match-words image upload, upload photo, photo picker, attach screenshot, attachment, file upload, drop zone, paste picture, add pictures
 * @match-rule tag=input + type=file + attr=accept~image
 * @program none: a program can not keep a picture. The widget needs host actions that write its file.
 */
function ImageUpload({ label, hideLabel = false, value, onValueChange, save, load, max = 4, disabled = false, className }: ImageUploadProps) {
  const labelId = useId();
  const { problem, setProblem, clearProblem } = useProblem();
  const [reading, setReading] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const [files] = useState(createFileInputController);
  const { images, change } = useImages({ value, onValueChange, save, onProblem: setProblem });
  const { pictureOf, lookAgain } = usePictures(images, load);
  const { root, refocus } = useRefocus(images);
  const alone = useAlone();
  usePaste(root, (pasted) => { files.addFiles(pasted, { reason: "paste" }); });

  const add = async (picked: File[]) => {
    clearProblem();
    setReading((now) => now + picked.length);
    const read = await Promise.all(picked.map((file) => readImage(file).catch(() => file)));
    setReading((now) => now - picked.length);
    const good = read.flatMap((one) => one instanceof File ? [] : [one]);
    const bad = read.find((one) => one instanceof File);
    if (bad !== undefined) setProblem(cannotShow(bad.name));
    if (good.length === 0) return;
    change((now) => {
      const fitting = good.slice(0, Math.max(0, max - now.length));
      if (fitting.length < good.length) setProblem(leftOut(max, good.length - fitting.length));
      if (fitting.length > 0) announce(`${count(fitting.length)} added`);
      refocus(now.length);
      return { added: fitting, removed: [] };
    });
  };
  const remove = (image: UploadedImage, at: number) => {
    clearProblem();
    refocus(at);
    change(() => ({ added: [], removed: [image.id] }));
    announce("Image removed");
  };

  const show = (id: string | null) => {
    setOpen(id);
    if (id !== null) lookAgain(id);
  };
  return (
    <FileInput
      ref={root}
      role="group"
      aria-labelledby={labelId}
      aria-busy={reading > 0}
      controller={files}
      value={NO_FILES}
      accept={TYPES}
      multiple={max > 1}
      maxFiles={Math.max(0, max - images.length)}
      maxSize={BIGGEST_FILE}
      disabled={disabled}
      announcement={() => null}
      onValueChange={(picked) => { void add(picked); }}
      onReject={(rejected) => { setProblem(whyNot(rejected, max)); }}
      className={clsx("flex min-w-0 flex-col gap-(--brne-field-gap,--spacing(1))", className)}
      data-brne="image-upload"
    >
      <div className={hideLabel ? "sr-only" : clsx("flex min-w-0 justify-between gap-2 brne-text-label text-muted-foreground", disabled && "opacity-(--brne-fade,45%)")}>
        <span id={labelId} className="min-w-0 wrap-anywhere">{label}</span>
        {max === 1 || images.length === 0 ? null : <span className="shrink-0 tabular-nums">{images.length} of {max}</span>}
      </div>
      <FileInputDropzone target={alone ? "document" : "element"} className="group/drop flex min-w-0 flex-wrap gap-2">
        <Tiles images={images} pictureOf={pictureOf} onOpen={show} onRemove={disabled ? undefined : remove} />
        {Array.from({ length: reading }, (_, at) => <span key={at} aria-hidden="true" className="size-16 animate-pulse rounded-md bg-foreground/12 motion-reduce:animate-none" data-brne="image-upload-reading" />)}
        {images.length >= max || (disabled && images.length > 0) ? null : <Add small={images.length + reading > 0} hidden={images.length + reading >= max} max={max} disabled={disabled} />}
      </FileInputDropzone>
      {problem === "" ? null : <p role="alert" className="m-0 brne-text-label brne-own-hint wrap-anywhere text-destructive-text" data-brne="image-upload-problem">{problem}</p>}
      <View images={images} pictureOf={pictureOf} open={open} onOpenChange={show} />
    </FileInput>
  );
}

export { ImageUpload };
export type { ImageAnswer, ImageChange, UploadedImage };
