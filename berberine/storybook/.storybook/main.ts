/**
 * Storybook of the widget kit: one page for each component of `berberine/shell/src/ui/`. It is a tool for people. The
 * app and the widget pages never load it.
 */
import type { StorybookConfig } from '@storybook/react-vite'
import tailwindcss from '@tailwindcss/vite'

const config: StorybookConfig = {
  framework: '@storybook/react-vite',
  stories: ['../stories/**/*.stories.tsx'],
  addons: ['@storybook/addon-docs'],
  // The classes of docs/specs/kit-components.md, in their order, and then the entries of programs (`kit_in_programs`).
  storySorts: [{ order: ['Press', 'Type', 'Choose', 'Move', 'Layout', 'Popups', 'State', 'Facts', 'Records', 'Charts', 'Content', 'Programs'] }],
  features: { sidebarOnboardingChecklist: false },
  core: { disableTelemetry: true, disableWhatsNewNotifications: true },
  typescript: { reactDocgen: 'react-docgen' },
  viteFinal: (vite) => ({ ...vite, plugins: [...(vite.plugins ?? []), tailwindcss()] }),
}

export default config
