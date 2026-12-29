import { addons } from 'storybook/manager-api'

addons.setConfig({
  sidebar: { showRoots: true },
  layoutCustomisations: { showPanel: ({ storyId }: { storyId?: string }, open: boolean) => open && storyId?.startsWith('skins-') !== true },
})
