export interface ThreeRenderer { update(text: string | null, isStreaming: boolean): void, dispose(): void }
export interface ThreeRendererOptions { library: unknown, fontUrl?: string | null, enterAnimation?: boolean, onError?: (errors: { message: string, severity?: string }[]) => void }
export const threeLibrary: unknown
export function createRenderer(container: HTMLElement, options: ThreeRendererOptions): ThreeRenderer
