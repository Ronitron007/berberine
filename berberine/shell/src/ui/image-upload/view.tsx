import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogTitle } from "@ui-sdk/react/dialog";
import { ImageOffIcon, XIcon } from "lucide-react";
import { type RefObject, useRef, useState } from "react";

import { clsx } from "clsx";

import { Button } from "../button.tsx";
import type { UploadedImage } from "./read.ts";
import { PrevNext } from "../prev-next.tsx";
import { Tooltip } from "../tooltip.tsx";

interface ViewProps {
  images: readonly UploadedImage[];
  pictureOf: (image: UploadedImage) => string | null | undefined;
  /** The id of the image that shows, or null while the view is closed. */
  open: string | null;
  onOpenChange: (id: string | null) => void;
}

interface PictureProps {
  ref: RefObject<HTMLButtonElement | null>;
  image: UploadedImage;
  picture: string | null | undefined;
  real: boolean;
  onRealChange: (real: boolean) => void;
}

const goesAcross = (key: string) => key === "ArrowLeft" || key === "ArrowRight";

/** One image in the large view. A press shows it at its real size, and then the box scrolls, also with the arrow keys. @internal */
function Picture({ ref, image, picture, real, onRealChange }: PictureProps) {
  const gone = picture === null;
  return (
    <div className="flex min-h-0 min-w-0 flex-1 overflow-auto p-1.5 pt-0">
      <button
        ref={ref}
        type="button"
        aria-label={gone ? undefined : `${image.name}, ${real ? "fit it to the window" : "show it at its real size"}`}
        onClick={() => { if (!gone) onRealChange(!real); }}
        onKeyDown={(event) => { if (real && goesAcross(event.key)) event.stopPropagation(); }}
        className={clsx(
          "m-auto flex rounded-sm focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus",
          real ? "shrink-0 cursor-zoom-out" : "size-full min-w-0",
          !real && !gone && "cursor-zoom-in",
        )}
        data-brne="image-upload-picture"
      >
        {gone ? (
          <span className="m-auto flex flex-col items-center gap-2 text-xs text-muted-foreground">
            <ImageOffIcon aria-hidden="true" className="size-6" />
            This image is gone.
          </span>
        ) : <img src={picture} alt="" width={image.width} height={image.height} draggable={false} className={clsx("rounded-sm", real ? "max-w-none" : "size-full object-scale-down")} />}
      </button>
    </div>
  );
}

/** The large view of the images. Escape and a press beside it close it, and the arrow keys go through the images. @internal */
function View({ images, pictureOf, open, onOpenChange }: ViewProps) {
  const [real, setReal] = useState<string | null>(null);
  const picture = useRef<HTMLButtonElement>(null);
  const at = images.findIndex((one) => one.id === open);
  const image = images[at];
  const go = (to: number) => images[to] === undefined ? undefined : () => { onOpenChange(images[to]?.id ?? null); };
  return (
    <Dialog open={image !== undefined} onOpenChange={(next) => { if (next) return; setReal(null); onOpenChange(null); }}>
      <DialogBackdrop className="fixed inset-0 bg-backdrop transition-opacity duration-100 data-starting-style:opacity-0 data-ending-style:opacity-0 motion-reduce:transition-none" />
      <DialogContent
        initialFocus={() => picture.current}
        onKeyDown={(event) => {
          if (!goesAcross(event.key)) return;
          const move = go(at + (event.key === "ArrowRight" ? 1 : -1));
          if (move === undefined) return;
          event.preventDefault();
          move();
        }}
        className={clsx(
          "fixed inset-2 m-auto flex h-auto max-h-none w-auto max-w-5xl flex-col rounded-lg border border-input bg-popover p-0 text-popover-foreground brne-raised overflow-hidden outline-none",
          "transition-opacity duration-100 data-starting-style:opacity-0 data-ending-style:opacity-0 motion-reduce:transition-none",
        )}
        data-brne="image-upload-view"
      >
        <div className="flex min-w-0 shrink-0 items-center gap-2 p-1.5 ps-3">
          <DialogTitle className="m-0 min-w-0 flex-1 truncate text-xs font-semibold">{image?.name}</DialogTitle>
          {images.length < 2 ? null : <PrevNext label="Image" position={`${String(at + 1)} / ${String(images.length)}`} onPrevious={go(at - 1)} onNext={go(at + 1)} />}
          <Tooltip text="Close"><DialogClose render={<Button variant="ghost" size="icon-sm" />}><XIcon aria-hidden="true" /></DialogClose></Tooltip>
        </div>
        {image === undefined ? null : <Picture ref={picture} image={image} picture={pictureOf(image)} real={real === image.id} onRealChange={(next) => { setReal(next ? image.id : null); }} />}
      </DialogContent>
    </Dialog>
  );
}

export { View };
