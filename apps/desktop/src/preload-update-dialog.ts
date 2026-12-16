/** Isolated response-only bridge for shell-owned update dialogs. */
import { contextBridge, ipcRenderer } from 'electron'
import { UPDATE_DIALOG_IPC, type UpdateDialogApi, type UpdateDialogView } from './update-dialog.ts'

const api: UpdateDialogApi = {
  status: () => ipcRenderer.invoke(UPDATE_DIALOG_IPC.status) as Promise<UpdateDialogView | null>,
  respond: (revision, index) => ipcRenderer.invoke(UPDATE_DIALOG_IPC.respond, revision, index) as Promise<void>,
  // berberine-trim: packaged_app.release_build; added method.
  resize: height => ipcRenderer.invoke(UPDATE_DIALOG_IPC.resize, height) as Promise<void>,
  subscribe: (listener) => {
    const receive = (_event: Electron.IpcRendererEvent, view: UpdateDialogView | null): void => { listener(view) }
    ipcRenderer.on(UPDATE_DIALOG_IPC.changed, receive)
    return () => { ipcRenderer.removeListener(UPDATE_DIALOG_IPC.changed, receive) }
  },
}
// berberine-trim: packaged_app.release_build. The page of the own window has the same bridge.
// if (location.href === 'dsh-app://shell/update-dialog.html') contextBridge.exposeInMainWorld('dshUpdateDialog', api)
if (['dsh-app://shell/update-dialog.html', 'dsh-app://shell/berberine-message.html'].includes(location.href)) contextBridge.exposeInMainWorld('dshUpdateDialog', api)
