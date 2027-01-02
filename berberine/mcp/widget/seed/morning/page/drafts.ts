const draftKey = (about: string) => `morning:draft:${about}`

export function readDraft(about: string): string {
  try {
    return localStorage.getItem(draftKey(about)) ?? ''
  } catch {
    return ''
  }
}

export function keepDraft(about: string, text: string): void {
  try {
    if (text === '') localStorage.removeItem(draftKey(about))
    else localStorage.setItem(draftKey(about), text)
  } catch (error) {
    console.warn('morning: the draft is not stored, so it lives as long as the card', error)
  }
}
