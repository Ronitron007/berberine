import { useInsertionEffect } from 'react'
import type { Preview } from '@storybook/react-vite'
import { LAYERS } from '../../shell/src/skin/contract.ts'
import { DEFAULT_SKIN } from '../../shell/src/skin/default.ts'
import { applyMode, type Mode, MODES } from './mode.ts'
import { applySkin, atOnce, type Choice, LAYER_TITLES, SAME, SKINS } from './skins.ts'
import './preview.css'

const mixers = Object.fromEntries(LAYERS.map((layer) => [layer, {
  description: `${LAYER_TITLES[layer]} of another skin`,
  toolbar: {
    title: LAYER_TITLES[layer],
    dynamicTitle: true,
    items: [{ value: SAME, title: `${LAYER_TITLES[layer]}: same skin` }, ...SKINS.map(({ name, title }) => ({ value: name, title: `${LAYER_TITLES[layer]}: ${title}` }))],
  },
}]))

const preview: Preview = {
  parameters: {
    layout: 'fullscreen',
    controls: { expanded: true },
  },
  globalTypes: {
    skin: {
      description: 'The skin of the widget',
      toolbar: { title: 'Skin', icon: 'paintbrush', dynamicTitle: true, items: SKINS.map(({ name, title }) => ({ value: name, title: `Skin: ${title}` })) },
    },
    mode: {
      description: 'Light or dark',
      toolbar: { title: 'Mode', icon: 'contrast', dynamicTitle: true, items: MODES.map((mode) => ({ value: mode, title: `Mode: ${mode}` })) },
    },
    kit: {
      description: 'The version of the components',
      toolbar: { title: 'Components', icon: 'component', dynamicTitle: true, items: [{ value: 'today', title: 'Components: today' }, { value: 'next', title: 'Components: next' }] },
    },
    ...mixers,
  },
  initialGlobals: { skin: DEFAULT_SKIN, mode: 'system', kit: 'today', ...Object.fromEntries(LAYERS.map((layer) => [layer, SAME])) },
  decorators: [function WidgetWindow(Story, { globals, parameters, viewMode }) {
    const mode = globals['mode'] as Mode
    const { skin, colours, surface, shape, type, motion } = globals as Choice
    useInsertionEffect(() => {
      atOnce(() => {
        applySkin({ skin, colours, surface, shape, type, motion })
        applyMode(mode)
      })
    }, [skin, colours, surface, shape, type, motion, mode])
    useInsertionEffect(() => { document.body.dataset['kit'] = String(globals['kit']) }, [globals])
    if (parameters['bare'] === true) return <Story />
    return (
      <div className="bg-card p-4 text-foreground" style={{ width: parameters['wide'] === true ? 'clamp(320px, 100vw, 672px)' : 320, minHeight: viewMode === 'docs' && parameters['tall'] !== true ? undefined : 300 }}>
        <Story />
      </div>
    )
  }],
}

export default preview
