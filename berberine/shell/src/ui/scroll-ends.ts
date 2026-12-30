export type ScrollEnds = "none" | "top" | "bottom" | "both";

export function scrollEnds(element: HTMLElement): ScrollEnds {
  const top = element.scrollTop > 1;
  const bottom = element.scrollTop + element.clientHeight < element.scrollHeight - 1;
  return top && bottom ? "both" : top ? "top" : bottom ? "bottom" : "none";
}
