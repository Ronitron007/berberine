import type { StorybookConfig } from '@storybook/react-vite'
import tailwindcss from '@tailwindcss/vite'

const config: StorybookConfig = {
  framework: '@storybook/react-vite',
  stories: ['../stories/**/*.stories.tsx'],
  staticDirs: [{ from: '../../shell/src/fonts', to: '/widget/assets' }],
  addons: ['@storybook/addon-docs'],
  storySorts: [{ order: ['Skins', 'Press', 'Type', 'Choose', 'Move', 'Layout', 'Popups', 'State', 'Facts', 'Records', 'Charts', 'Content', 'Programs'] }],
  features: { sidebarOnboardingChecklist: false },
  core: { disableTelemetry: true, disableWhatsNewNotifications: true },
  typescript: { reactDocgen: 'react-docgen' },
  viteFinal: (vite) => ({ ...vite, plugins: [...(vite.plugins ?? []), tailwindcss()] }),
}

export default config
