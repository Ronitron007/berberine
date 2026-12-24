import { useCallback, useEffect, useState } from 'react'
import { useCall, usePageVisible, type CallResult } from '@berberine/widget-kit'
import { z } from 'zod'
import { ActivitySchema, CallContentsSchema, type Activity, type CallContents, type CallFilter } from './activity-schema.ts'

const READ_EVERY_MS = 1000

export interface Reading<Value> {
  value: Value | undefined
  error: string | undefined
}

function readingOf<Schema extends z.ZodType>(answer: CallResult, schema: Schema): Reading<z.infer<Schema>> {
  if (!answer.ok) return { value: undefined, error: answer.message }
  const parsed = schema.safeParse(answer.result)
  return parsed.success ? { value: parsed.data, error: undefined } : { value: undefined, error: `The host gave an answer that the page can not read: ${z.prettifyError(parsed.error)}` }
}

function useRepeatedRead<Schema extends z.ZodType>(action: string, argsText: string, schema: Schema, goesOn: (reading: Reading<z.infer<Schema>>) => boolean, shown: boolean): [Reading<z.infer<Schema>>, () => void] {
  const call = useCall()
  const visible = usePageVisible()
  const [reading, setReading] = useState<Reading<z.infer<Schema>>>({ value: undefined, error: undefined })
  const [turn, setTurn] = useState(0)
  useEffect(() => {
    if (!shown || !visible) return
    let stopped = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const read = async (): Promise<void> => {
      const next = readingOf(await call(action, JSON.parse(argsText) as Record<string, unknown>), schema)
      if (stopped) return
      setReading((before) => next.error === undefined ? next : { ...next, value: before.value })
      if (goesOn(next)) timer = setTimeout(() => { void read() }, READ_EVERY_MS)
    }
    void read()
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [action, argsText, call, goesOn, schema, shown, turn, visible])
  return [reading, useCallback(() => { setTurn((before) => before + 1) }, [])]
}

const always = (): boolean => true
const untilEnded = ({ value }: Reading<CallContents>): boolean => value === undefined || value.call.state.kind === 'running'

export function useActivity(filter: CallFilter, shown: boolean): [Reading<Activity>, () => void] {
  return useRepeatedRead('calls', JSON.stringify(filter), ActivitySchema, always, shown)
}

export function useCallContents(id: string, shown: boolean): Reading<CallContents> {
  return useRepeatedRead('call', JSON.stringify({ id }), CallContentsSchema, untilEnded, shown)[0]
}
