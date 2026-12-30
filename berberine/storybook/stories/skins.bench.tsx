import { type ReactNode, useState } from 'react'
import { Lightbulb, Moon, Plus, Sun } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@berberine/shell/ui/alert.tsx'
import { Badge } from '@berberine/shell/ui/badge.tsx'
import { Button } from '@berberine/shell/ui/button.tsx'
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@berberine/shell/ui/card.tsx'
import { Checkbox } from '@berberine/shell/ui/checkbox.tsx'
import { ChipGroup } from '@berberine/shell/ui/chip-group.tsx'
import { Empty } from '@berberine/shell/ui/empty.tsx'
import { Input } from '@berberine/shell/ui/input.tsx'
import { List, ListRow } from '@berberine/shell/ui/list.tsx'
import { Progress } from '@berberine/shell/ui/progress.tsx'
import { SegmentedControl } from '@berberine/shell/ui/segmented-control.tsx'
import { Select } from '@berberine/shell/ui/select.tsx'
import { Skeleton } from '@berberine/shell/ui/skeleton.tsx'
import { Slider } from '@berberine/shell/ui/slider.tsx'
import { Switch } from '@berberine/shell/ui/switch.tsx'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@berberine/shell/ui/tabs.tsx'
import { Toggle } from '@berberine/shell/ui/toggle.tsx'
import type { Lamp, Lights } from './skins.fixtures.ts'

const SCENES = [{ value: 'dinner', label: 'Dinner' }, { value: 'film', label: 'Film' }, { value: 'sleep', label: 'Sleep' }]
const DAYS = [{ value: 'mon', label: 'Mon' }, { value: 'tue', label: 'Tue' }, { value: 'wed', label: 'Wed' }, { value: 'thu', label: 'Thu' }, { value: 'fri', label: 'Fri' }]
const FADES = [{ value: 'none', label: 'No fade' }, { value: 'slow', label: 'Fade in 5 minutes' }]

function Lamps({ lamps, onSwitch }: { lamps: Lamp[], onSwitch: (id: string) => void }) {
  const [open, setOpen] = useState(lamps[0]?.id)
  if (lamps.length === 0) return <Empty icon={<Lightbulb />} title="No lamps yet" hint="Turn a lamp on, then look for it here." action={<Button size="sm">Find lamps</Button>} />
  return (
    <List label="Lamps">
      {lamps.map(({ id, name, room, on }) => (
        <ListRow key={id} title={name} note={room} selected={id === open} onPress={() => { setOpen(id) }} trailing={<Switch checked={on} onCheckedChange={() => { onSwitch(id) }} aria-label={name} />} />
      ))}
    </List>
  )
}

function Plan() {
  const [name, setName] = useState('Winter evenings')
  const [days, setDays] = useState(['mon', 'tue', 'wed'])
  const [fade, setFade] = useState('slow')
  const [away, setAway] = useState(true)
  return (
    <div className="flex flex-col gap-3">
      <Input aria-label="Name of the plan" value={name} onChange={({ target }) => { setName(target.value) }} />
      <ChipGroup label="Days" options={DAYS} value={days} onValueChange={setDays} />
      <Select label="Fade" options={FADES} value={fade} onValueChange={setFade} />
      <label className="flex items-center gap-2 text-sm"><Checkbox checked={away} onCheckedChange={(next) => { setAway(next === true) }} />Also when nobody is home</label>
      <Input aria-label="Turn off at" aria-invalid defaultValue="25:00" />
      <Alert variant="warning"><AlertTitle>25:00 is not a time</AlertTitle><AlertDescription>Write a time from 00:00 to 23:59.</AlertDescription></Alert>
    </div>
  )
}

function Body({ lights }: { lights: Lights }): ReactNode {
  const [lamps, setLamps] = useState(lights.kind === 'ready' ? lights.lamps : [])
  if (lights.kind === 'loading') return <Skeleton label="Looking for lamps" />
  if (lights.kind === 'failed') return <Alert variant="destructive"><AlertTitle>The lamps are out of reach</AlertTitle><AlertDescription>{lights.reason}</AlertDescription></Alert>
  return <Lamps lamps={lamps} onSwitch={(id) => { setLamps(lamps.map((one) => one.id === id ? { ...one, on: !one.on } : one)) }} />
}

export function Bench({ lights }: { lights: Lights }) {
  const [scene, setScene] = useState('dinner')
  const [level, setLevel] = useState(64)
  const [night, setNight] = useState(true)
  const lit = lights.kind === 'ready' ? lights.lamps.filter(({ on }) => on).length : 0
  return (
    <Card>
      <CardHeader className="px-6">
        <CardTitle>Evening lights</CardTitle>
        <CardDescription>Sunset was at 17:52</CardDescription>
        <CardAction><Badge variant={lights.kind === 'failed' ? 'destructive' : 'default'}>{lights.kind === 'failed' ? 'Offline' : `${String(lit)} on`}</Badge></CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <Tabs defaultValue="lamps">
          <TabsList><TabsTrigger value="lamps">Lamps</TabsTrigger><TabsTrigger value="plan">Plan</TabsTrigger></TabsList>
          <TabsContent value="lamps" className="flex flex-col gap-3">
            <SegmentedControl label="Scene" hideLabel options={SCENES} value={scene} onValueChange={setScene} />
            <Body lights={lights} />
            <Slider label="Brightness" min={0} max={100} value={level} onValueCommit={setLevel} />
            <div className="flex flex-col gap-1 text-xs text-muted-foreground">Fades out in 18 minutes<Progress value={62} aria-label="Fade" /></div>
          </TabsContent>
          <TabsContent value="plan"><Plan /></TabsContent>
        </Tabs>
      </CardContent>
      <CardFooter className="flex flex-wrap gap-2">
        <Button><Sun />All on</Button>
        <Button variant="outline">All off</Button>
        <Toggle label="Night" icon={<Moon />} pressed={night} onPressedChange={setNight} />
        <Button variant="ghost" size="icon" aria-label="Add a lamp"><Plus /></Button>
      </CardFooter>
    </Card>
  )
}
