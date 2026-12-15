/**
 * Copy this file to src/secrets.ts and paste your Venice API key between the quotes.
 *
 * The key stays out of the widget state on purpose: any agent connected to berberine can read the whole state of a
 * widget, but not this file. The widget sends the key only to api.venice.ai. Git ignores src/secrets.ts.
 */
export const VENICE_API_KEY = ''
