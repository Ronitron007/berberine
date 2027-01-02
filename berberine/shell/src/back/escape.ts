export function closesOnEscape(event: KeyboardEvent): boolean {
  if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return false
  if (event.target instanceof Element && event.target.closest('input, textarea, [role=dialog], [role=alertdialog]') !== null) return false
  return document.querySelector('[role=dialog], [role=alertdialog]') === null
}
