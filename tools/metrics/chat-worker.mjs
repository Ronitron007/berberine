import { parentPort } from 'node:worker_threads'
import { readChatFile } from './chat-log.mjs'

parentPort.on('message', (path) => {
  try {
    parentPort.postMessage({ path, chat: readChatFile(path) })
  } catch (error) {
    parentPort.postMessage({ path, failed: error.code ?? error.message })
  }
})
