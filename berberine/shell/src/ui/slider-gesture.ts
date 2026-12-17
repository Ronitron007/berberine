import { useRef, useState } from "react";

// berberine `kit_components.content`: the moving value of a Slider of UI SDK, for the Slider and the PlayerBar. A page
// uses these parts, not this file.

/**
 * `moving` is the value while a person moves the thumb, or null. UI SDK commits only a gesture that ends on another value
 * than its start (`slider_stuck_moving` of the review of #250). Thus the moving value also ends at the end of each gesture:
 * a key up, a pointer up or cancel, or a blur. A key up while a pointer holds the thumb ends nothing. That end waits for the handlers of UI SDK, which listen on the document, so
 * a commit comes first and the part never shows the old value in between. Each move counts in `moves`. A deferred end
 * clears the moving value only when no move came after its gesture ended, so the end of one gesture never clears the
 * moving value of the next one.
 */
export function useGesture() {
  const [moving, setMoving] = useState<number | null>(null);
  const moves = useRef(0);
  const held = useRef(false);
  const end = () => {
    held.current = false;
    const ended = moves.current;
    setTimeout(() => {
      if (moves.current === ended) setMoving(null);
    }, 0);
  };
  return {
    moving,
    /** Takes a value of `onValueChange`, or null when the gesture is over. */
    move: (next: number | null) => {
      moves.current += 1;
      setMoving(next);
    },
    /** Keeps a pressed thumb at its place until it moves. */
    hold: (at: number) => {
      moves.current += 1;
      setMoving((now) => now ?? at);
    },
    /** The handlers of the Slider of UI SDK. */
    ends: { onPointerDown: () => { held.current = true; }, onKeyUp: () => { if (!held.current) end(); }, onPointerUp: end, onPointerCancel: end, onBlur: end },
  };
}
