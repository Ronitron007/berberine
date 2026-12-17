// berberine `kit_components.content`: the text of a length of time, for the TimeText and the PlayerBar. A page uses these
// parts, not this file.

const two = (count: number) => String(count).padStart(2, "0");

/** Gives "4:59", and "1:04:59" from one hour up. It takes whole seconds. */
export function clockText(seconds: number): string {
  const [hours, minutes] = [Math.floor(seconds / 3600), Math.floor(seconds / 60)];
  return hours > 0 ? `${String(hours)}:${two(minutes % 60)}:${two(seconds % 60)}` : `${String(minutes)}:${two(seconds % 60)}`;
}
