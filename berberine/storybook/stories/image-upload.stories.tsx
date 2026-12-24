import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent, waitFor } from 'storybook/test'
import { ImageUpload, type UploadedImage } from '@berberine/shell/ui/image-upload.tsx'

export default {
  title: 'Type/Image Upload',
  component: ImageUpload,
  args: { label: 'Screenshots', onValueChange: fn() },
} satisfies Meta<typeof ImageUpload>
type Story = StoryObj<typeof ImageUpload>

function painted(name: string, width: number, height: number, hue: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const pen = canvas.getContext('2d')
  if (pen === null) throw new Error('no canvas')
  const sky = pen.createLinearGradient(0, 0, 0, height)
  sky.addColorStop(0, `hsl(${String(hue)} 70% 78%)`)
  sky.addColorStop(1, `hsl(${String(hue + 40)} 60% 52%)`)
  pen.fillStyle = sky
  pen.fillRect(0, 0, width, height)
  pen.fillStyle = `hsl(${String(hue + 180)} 40% 30%)`
  pen.beginPath()
  pen.moveTo(0, height)
  pen.lineTo(width * 0.35, height * 0.4)
  pen.lineTo(width * 0.6, height * 0.75)
  pen.lineTo(width * 0.8, height * 0.55)
  pen.lineTo(width, height)
  pen.fill()
  return { name, canvas }
}
const PICTURES = [painted('header.png', 1200, 700, 200), painted('phone.png', 400, 900, 20), painted('menu.png', 640, 640, 130), painted('dock.png', 900, 200, 280)]
const IMAGES: UploadedImage[] = PICTURES.map(({ name, canvas }, at) => ({ id: `${String(at).repeat(32)}.png`, name, width: canvas.width, height: canvas.height, src: canvas.toDataURL() }))
const STORED = IMAGES.map(({ src: _src, ...image }) => image)

const fileOf = async (at: number) => {
  const picture = PICTURES[at]
  if (picture === undefined) throw new Error('no picture')
  const blob = await new Promise<Blob | null>((done) => { picture.canvas.toBlob(done) })
  return new File([blob ?? ''], picture.name, { type: 'image/png' })
}
const carrying = (files: File[]) => {
  const data = new DataTransfer()
  for (const file of files) data.items.add(file)
  return data
}
const drag = (type: string, target: Element, data: DataTransfer) => { target.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, composed: true, dataTransfer: data })) }

const Live: Story['render'] = function Render(args) {
  const [images, setImages] = useState(args.value ?? [])
  return <ImageUpload {...args} value={images} onValueChange={(next) => { setImages(next); return args.onValueChange?.(next) }} />
}

export const Default: Story = {}
export const WithImages: Story = { render: Live, args: { value: IMAGES.slice(0, 3) } }
export const Full: Story = { render: Live, args: { value: IMAGES } }
export const ManyImages: Story = { render: Live, args: { value: Array.from({ length: 11 }, (_, at) => ({ ...(IMAGES[at % 4] ?? { name: '', width: 1, height: 1 }), id: `many-${String(at)}` })), max: 12 } }
export const OneImage: Story = { args: { label: 'Cover', max: 1 } }
export const Disabled: Story = { render: Live, args: { value: IMAGES.slice(0, 2), disabled: true } }
export const DisabledEmpty: Story = { args: { disabled: true } }
export const Loading: Story = { args: { value: STORED.slice(0, 2), load: () => new Promise(() => {}) } }
export const AFileIsGone: Story = { args: { value: STORED.slice(0, 1), load: () => Promise.resolve({ ok: false, message: 'The file of this image is gone.' }) } }

export const ByKeyboard: Story = { render: Live, parameters: { tall: true }, args: { value: IMAGES.slice(0, 3) }, play: async ({ canvas }) => {
  const second = canvas.getByRole('button', { name: 'Show image 2 of 3, phone.png' })
  second.focus()
  await userEvent.keyboard('{Enter}')
  const dialog = await waitFor(() => {
    const found = document.querySelector('[data-brne=image-upload-view]')
    if (!(found instanceof HTMLElement)) throw new Error('no view')
    return found
  })
  await expect(dialog).toHaveAccessibleName('phone.png')
  await userEvent.keyboard('{ArrowRight}')
  await expect(dialog).toHaveAccessibleName('menu.png')
  await userEvent.keyboard('{ArrowLeft}{ArrowLeft}')
  await expect(dialog).toHaveAccessibleName('header.png')
  await userEvent.keyboard('{Enter}')
  await expect(dialog.querySelector('img')?.clientWidth).toBe(1200)
  await userEvent.keyboard('{ArrowRight}')
  await expect(dialog).toHaveAccessibleName('header.png')
  await userEvent.keyboard('{Escape}')
  await waitFor(async () => { await expect(document.querySelector('[data-brne=image-upload-view]')).toBeNull() })
  await waitFor(async () => { await expect(second).toHaveFocus() })
  canvas.getByRole('button', { name: 'Remove image 2 of 3, phone.png' }).focus()
  await userEvent.keyboard('{Enter}')
  await waitFor(async () => { await expect(canvas.getByRole('button', { name: 'Remove image 2 of 2, menu.png' })).toHaveFocus() })
} }
export const LargeView: Story = { render: Live, parameters: { tall: true }, args: { value: IMAGES }, play: async ({ canvas }) => {
  await userEvent.click(canvas.getByRole('button', { name: 'Show image 1 of 4, header.png' }))
  await waitFor(async () => { await expect(document.querySelector('[data-brne=image-upload-view] img')).toBeVisible() })
} }
export const RealSize: Story = { render: Live, parameters: { tall: true }, args: { value: IMAGES }, play: async ({ canvas }) => {
  await userEvent.click(canvas.getByRole('button', { name: 'Show image 1 of 4, header.png' }))
  const picture = await waitFor(() => {
    const found = document.querySelector('[data-brne=image-upload-picture]')
    if (found === null) throw new Error('no picture')
    return found
  })
  await userEvent.click(picture)
  await expect(picture.querySelector('img')?.clientWidth).toBe(1200)
} }
export const DropAnywhere: Story = { render: Live, play: async ({ canvas, args }) => {
  const data = carrying([await fileOf(0), await fileOf(1)])
  drag('dragenter', document.body, data)
  drag('dragover', document.body, data)
  await waitFor(async () => { await expect(canvas.getByText('Drop to add')).toBeVisible() })
  drag('drop', document.body, data)
  await canvas.findByRole('button', { name: 'Show image 2 of 2, phone.png' })
  await expect(args.onValueChange).toHaveBeenCalledOnce()
} }
export const WhileDragging: Story = { render: Live, play: async ({ canvas }) => {
  const data = carrying([await fileOf(0)])
  drag('dragenter', document.body, data)
  drag('dragover', document.body, data)
  await waitFor(async () => { await expect(canvas.getByText('Drop to add')).toBeVisible() })
} }
export const TwoOnOnePage: Story = {
  render: () => <div className="flex flex-col gap-3"><ImageUpload label="Before" /><ImageUpload label="After" /></div>,
  play: async ({ canvas }) => {
    const after = canvas.getByRole('group', { name: 'After' })
    const button = after.querySelector('button') ?? after
    const data = carrying([await fileOf(2)])
    drag('dragenter', document.body, data)
    drag('dragover', document.body, data)
    drag('drop', document.body, data)
    drag('dragenter', button, data)
    drag('dragover', button, data)
    drag('drop', button, data)
    await canvas.findByRole('button', { name: 'Show image 1 of 1, menu.png' })
    await expect(canvas.getByRole('group', { name: 'Before' }).querySelector('img')).toBeNull()
  },
}
export const WrongFile: Story = { play: async ({ canvas }) => {
  const data = carrying([new File(['x'], 'notes.pdf', { type: 'application/pdf' })])
  drag('drop', canvas.getByRole('group', { name: 'Screenshots' }).querySelector('button') ?? document.body, data)
  await expect(await canvas.findByRole('alert')).toHaveTextContent('“notes.pdf” can’t be shown here, so use a PNG or JPEG image.')
} }
