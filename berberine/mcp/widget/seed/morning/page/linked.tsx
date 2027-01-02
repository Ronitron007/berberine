import { useState, type MouseEvent, type SyntheticEvent } from 'react'
import { useCall } from '@berberine/widget-kit'

const LINK = /(https:\/\/[^\s"<>]*[^\s"<>.,;:!?)\]'”’])/

const still = (event: SyntheticEvent) => { event.stopPropagation() }
export const hasLink = (text: string) => LINK.test(text)
export const keepPress = { onPointerDown: still, onKeyDown: still, onClick: still }

export function Linked({ text }: { text: string }) {
  const call = useCall()
  const [failed, setFailed] = useState('')
  const go = (url: string) => (event: MouseEvent) => {
    event.preventDefault()
    event.stopPropagation()
    void call('go', { url }).then((reply) => { setFailed(reply.ok ? '' : reply.message) })
  }
  return (
    <>
      {text.split(LINK).map((part, index) => (index % 2 === 0
        ? part
        : <a key={index} href={part} title={part} draggable={false} {...keepPress} onClick={go(part)}>{part.slice('https://'.length).split('/')[0]}</a>))}
      {failed !== '' && <small role="alert" className="bad"> {failed}</small>}
    </>
  )
}
