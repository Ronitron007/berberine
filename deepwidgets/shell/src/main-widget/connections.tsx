/**
 * The Connections tab of the main widget. The tab is a placeholder: the Connections work on this branch fills it later.
 * The view is its own component so that work can replace this file.
 * @module @deepwidgets/shell/main-widget/connections
 */
import { Cable } from 'lucide-react'

/** The reserved Connections tab: an icon, a title, and one line. */
export function ConnectionsView() {
  return (
    <div className="dwm-reserved" data-dw="connections">
      <Cable className="dwm-reserved-icon" aria-hidden="true" />
      <strong>Reserved for Connections</strong>
      <p>Content comes with the Connections work in progress. This tab reserves the slot and the tab-bar position.</p>
    </div>
  )
}
