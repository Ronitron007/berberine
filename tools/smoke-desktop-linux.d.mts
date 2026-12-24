export const linuxGroupWatcherSource: string

export function parseProcNetTcpListeners(text: string): Map<string, number>

export function linuxListenPorts(pid: number): number[]
