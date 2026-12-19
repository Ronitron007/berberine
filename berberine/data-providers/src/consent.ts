/**
 * Injectable consent prompt for data-provider grants.
 * @module @berberine/data-providers/consent
 */

import type { ConsentDecision, ConsentPrompt, ConsentRequest } from './types.ts'

/** Always deny. Safe default when no Electron dialog is wired. */
export function createDenyConsentPrompt(): ConsentPrompt {
  return {
    async request(_input: ConsentRequest): Promise<ConsentDecision> {
      return 'deny'
    },
  }
}

/** Scripted consent for unit tests. */
export function createScriptedConsentPrompt(decisions: ConsentDecision[] | ((input: ConsentRequest) => ConsentDecision | Promise<ConsentDecision>)): ConsentPrompt & { readonly calls: ConsentRequest[] } {
  const calls: ConsentRequest[] = []
  let index = 0
  return {
    calls,
    async request(input) {
      calls.push(input)
      if (typeof decisions === 'function') return decisions(input)
      const next = decisions[index++]
      if (next === undefined) throw new Error('scripted consent ran out of decisions')
      return next
    },
  }
}

/**
 * Build the native dialog copy. Electron main (or a test harness) shows this via `dialog.showMessageBox`.
 * The spike keeps the dialog behind {@link ConsentPrompt} so host unit tests never load Electron.
 */
export function consentDialogCopy(input: ConsentRequest): { title: string, message: string, detail: string } {
  const ops = input.operations.join(', ')
  return {
    title: 'Allow data provider access?',
    message: `${input.requester.kind} “${input.requester.id}” wants read-only access`,
    detail: [
      `Caller type: ${input.requester.kind}`,
      `Slug / id: ${input.requester.id}`,
      `Plugin: ${input.requester.pluginId}`,
      `Source package: ${input.requester.sourcePackage}`,
      `Operations: ${ops}`,
      '',
      'Berberine will open Composio only for these read-only operations.',
      'Your Composio API key and Connect Link never reach the widget page.',
    ].join('\n'),
  }
}

/**
 * Wire a native Electron `dialog.showMessageBox` as a ConsentPrompt.
 * @param showMessageBox - Electron dialog function (injectable for tests).
 */
export function createElectronConsentPrompt(
  showMessageBox: (options: {
    type: 'question'
    buttons: string[]
    defaultId: number
    cancelId: number
    title: string
    message: string
    detail: string
  }) => Promise<{ response: number }>,
): ConsentPrompt {
  return {
    async request(input) {
      const copy = consentDialogCopy(input)
      const result = await showMessageBox({
        type: 'question',
        buttons: ['Allow', 'Deny'],
        defaultId: 1,
        cancelId: 1,
        title: copy.title,
        message: copy.message,
        detail: copy.detail,
      })
      return result.response === 0 ? 'allow' : 'deny'
    },
  }
}
