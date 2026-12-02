// Task Progress (1.3.0): drawing the task above the Lucelis bar, in text and colour.
//
// In the desktop app: one rounded track above the bar, filled as far as the task has come, with
// a pill naming the current step in one word (press it for that step's actions, which follow
// the task as it moves on) and the count beside it (press it for every step with its time). A
// hairline separates it from the Lucelis bar; agent rows sit on top while agents run. Elsewhere
// (no SVG), a text strip of step labels over a track. Pure drawing: the state comes from
// progress.ts, the pictures from progresssvg.ts.

import type { Progress, Settings, Step } from '../types'
import { EMPTY, GOOD, MUTED, ORANGE, RED, YELLOW } from './fmt'
import { dur, kindLabel, stepMs, stepWord } from './progress'
import { PX_PER_COL, agentsSvg, bandPx, dividerSvg, trackSvg } from './progresssvg'

/** A non-breaking space: the blank label of the press target over the pill (a figure space drew as a dot in the desktop font). */
const BLANK = String.fromCharCode(0xa0)

type El = { Box: any; Text: any; Button: any }

/** Colour of an action's dot, by kind. */
const KIND_COLOR: Record<string, string> = { read: MUTED, edit: '#9d8cff', run: '#5fc4b0', agent: '#e8975c', other: MUTED }
const STEP_COLOR: Record<Step['status'], string> = { done: GOOD, active: ORANGE, pending: EMPTY }
const AGENT_COLOR = { running: ORANGE, done: GOOD, failed: RED, stopped: MUTED } as const
const AGENT_WORD = { running: '', done: 'done', failed: 'stopped with an error', stopped: 'stopped' } as const
/** Agent rows drawn before "+N more agents". */
const AGENT_ROWS = 3
/** Actions listed when a step is open, newest last. */
const ACT_ROWS = 8
/** Share of the strip each kind of step wants: the step in progress most, finished ones less. */
const WEIGHT: Record<Step['status'], number> = { active: 7, done: 2, pending: 1.6 }
/** The fewest cells a step gets, and the fewest the step in progress needs, before the strip becomes one line. */
const MIN_STEP = 5
const MIN_ACTIVE = 14

const cut = (s: string, n: number) => (n <= 0 ? '' : s.length > n ? (n === 1 ? '…' : s.slice(0, n - 1) + '…') : s)
const clock = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }
const markOf = (s: Step) => (s.status === 'done' ? '✓ ' : s.status === 'active' ? '▸ ' : '')

/**
 * Cells for each step out of `room`: by weight (in progress 7, done 2, not started 1.6), at
 * least `MIN_STEP` each, summing to `room`. Null when even that does not fit.
 */
export function stripWidths(steps: readonly Step[], room: number): number[] | null {
  const n = steps.length
  if (!n || room < n * MIN_STEP) return null
  const w = steps.map(s => WEIGHT[s.status])
  const total = w.reduce((a, b) => a + b, 0)
  const free = room - n * MIN_STEP
  const out = w.map(x => MIN_STEP + Math.floor((free * x) / total))
  let left = room - out.reduce((a, b) => a + b, 0)
  // Spare cells go to the step in progress, else the first steps.
  const first = Math.max(0, steps.findIndex(s => s.status === 'active'))
  for (let i = 0; left > 0; i = (i + 1) % n, left--) out[(first + i) % n]! += 1
  const active = steps.findIndex(s => s.status === 'active')
  if (active >= 0 && (out[active] ?? 0) < MIN_ACTIVE) return null
  return out
}

/** A step's label in `n` cells, one line: mark, as much of the name as fits, then its time. */
export function stepLabel(s: Step, n: number, ms: number | null): string {
  const mark = markOf(s)
  const time = ms === null ? '' : dur(ms)
  const room = n - 1 // one cell of air before the next step
  if (!time) return cut(`${mark}${s.title}`, room)
  const nameRoom = room - mark.length - time.length - 1
  if (nameRoom >= 3) return `${mark}${cut(s.title, nameRoom)} ${time}`
  return cut(`${mark}${time}`, room)
}

/** Whole percentages in proportion to `parts`, summing to 100 (largest remainders get the spare). */
export function wholePercents(parts: readonly number[]): number[] {
  const total = parts.reduce((x, y) => x + y, 0)
  if (total <= 0) return parts.map(() => 0)
  const raw = parts.map(x => (x * 100) / total)
  const out = raw.map(Math.floor)
  let left = 100 - out.reduce((x, y) => x + y, 0)
  const order = raw.map((x, i) => [x - Math.floor(x), i] as const).sort((x, y) => y[0] - x[0])
  for (const [, i] of order) { if (left <= 0) break; out[i] = (out[i] ?? 0) + 1; left-- }
  return out
}

/** `onOpen`: show one step's actions (null closes); `onFollow`: show the current step's, following it as the task moves on. */
export type ProgressActions = { onOpen: (i: number | null) => void; onList: () => void; onFollow: () => void }

/** The agent rows, running ones first. */
function agentRows(ui: El, p: Progress, now: number) {
  const { Box, Text } = ui
  const list = [...p.agents].sort((a, b) => Number(b.state === 'running') - Number(a.state === 'running') || b.startedAt - a.startedAt)
  const shown = list.length > AGENT_ROWS + 1 ? list.slice(0, AGENT_ROWS) : list
  const rows = shown.map(a => (
    <Box key={`ag-${a.id}`} flexDirection="row" paddingX={1}>
      <Text key="dot" color={AGENT_COLOR[a.state]}>● </Text>
      <Text key="name" wrap="truncate">{a.title}</Text>
      <Text key="meta" color={MUTED} wrap="truncate">{[a.model, a.state === 'running' ? a.tool : AGENT_WORD[a.state]].filter(Boolean).map(x => ` · ${x}`).join('')}</Text>
      <Box key="grow" flexGrow={1} />
      <Text key="t" color={MUTED}>{dur((a.endedAt ?? now) - a.startedAt)}</Text>
    </Box>
  ))
  if (shown.length < list.length) {
    const more = list.slice(shown.length)
    const running = more.filter(a => a.state === 'running').length
    rows.push(<Box key="ag-more" paddingX={1}><Text color={MUTED}>+{more.length} more agents{running ? ` · ${running} running` : ''}</Text></Box>)
  }
  return rows
}

/** The step list (Steps ▾): one row per step, name, time and its action dots in columns. */
function stepList(ui: El, steps: readonly Step[], columns: number, at: number, open: number | null, toggle: (i: number) => void) {
  const { Box, Text, Button } = ui
  const timeW = 9
  const dotsW = Math.min(16, Math.max(0, Math.floor(columns / 6)))
  const nameW = Math.max(10, columns - 2 - 2 - timeW - dotsW - 1)
  const rows = steps.map((s, i) => {
    const ms = stepMs(s, at)
    return (
      <Box key={`tp-l-${i}`} flexDirection="row">
        <Box key="m" width={2} flexShrink={0}><Text color={STEP_COLOR[s.status] === EMPTY ? MUTED : STEP_COLOR[s.status]}>{s.status === 'done' ? '✓' : s.status === 'active' ? '▸' : '○'}</Text></Box>
        <Box key="n" width={nameW} flexShrink={0} overflow="hidden">
          <Button key={`tp-li-${i}`} plain dimColor={s.status === 'pending'} label={cut(s.title, nameW - 1)} onPress={() => toggle(i)} />
        </Box>
        <Box key="t" width={timeW} flexShrink={0} justifyContent="flex-end"><Text color={open === i ? ORANGE : MUTED}>{ms === null ? '–' : dur(ms)}</Text></Box>
        <Box key="d" width={dotsW + 1} flexShrink={0} paddingLeft={1} overflow="hidden">
          <Text wrap="truncate">{s.acts.slice(-dotsW).map((a, j) => <Text key={`d${j}`} color={KIND_COLOR[a.kind]}>•</Text>)}</Text>
        </Box>
      </Box>
    )
  })
  return <Box key="tp-list" flexDirection="column" paddingX={1}>{rows}</Box>
}

/** The actions of an open step. */
function details(ui: El, s: Step, names: boolean, now: number, close: () => void) {
  const { Box, Text, Button } = ui
  const ms = stepMs(s, now)
  const rows: any[] = [
    <Box key="dt-h" flexDirection="row">
      <Text key="t" bold wrap="truncate">{s.title}</Text>
      <Text key="d" color={MUTED}>{ms === null ? '' : ` · ${dur(ms)}`}</Text>
      <Box key="grow" flexGrow={1} />
      <Button key="dt-close" plain dimColor label="Close" onPress={close} />
    </Box>,
  ]
  if (s.startedAt === null) rows.push(<Text key="dt-none" color={MUTED}>Not started yet.</Text>)
  else if (!s.acts.length) rows.push(<Text key="dt-none" color={MUTED}>No actions yet.</Text>)
  else {
    const earlier = Math.max(0, s.acts.length - ACT_ROWS) + s.more
    if (earlier) rows.push(<Text key="dt-more" color={MUTED}>{earlier} earlier {earlier === 1 ? 'action' : 'actions'}</Text>)
    s.acts.slice(-ACT_ROWS).forEach((a, i) => rows.push(
      <Box key={`dt-${i}`} flexDirection="row">
        <Text key="at" color={MUTED}>{`+${clock(a.at - (s.startedAt ?? a.at))}`.padStart(6, ' ')} </Text>
        <Text key="dot" color={KIND_COLOR[a.kind]}>● </Text>
        <Text key="l" wrap="truncate">{names ? a.label : kindLabel(a)}</Text>
      </Box>,
    ))
  }
  return <Box key="tp-details" flexDirection="column" paddingX={1}>{rows}</Box>
}

/**
 * Task Progress rows for the band, top to bottom: agents, then (when opened) the step list and
 * an open step's actions, then one clean track with the current step riding on it and the
 * count that opens the steps, and a hairline above the Lucelis bar. Where the surface draws SVG
 * (the desktop app) agents, track and hairline are pictures; elsewhere, text. Empty when there
 * is nothing to show.
 */
export function progressRows(ui: El, p: Progress, st: Settings, columns: number, now: number, act: ProgressActions): any[] {
  const { Box, Text, Button } = ui
  const Svg = (ui as any).Svg
  const opt = st.task ?? { on: false, agents: true, names: true }
  const out: any[] = []
  const W = bandPx(columns)
  const hasAgents = opt.agents && p.agents.length > 0
  if (hasAgents) {
    if (Svg) {
      const list = [...p.agents].sort((a, b) => Number(b.state === 'running') - Number(a.state === 'running') || b.startedAt - a.startedAt)
      const shown = list.length > AGENT_ROWS + 1 ? list.slice(0, AGENT_ROWS) : list
      const rest = list.slice(shown.length)
      const pic = agentsSvg(shown, rest.length ? { count: rest.length, running: rest.filter(a => a.state === 'running').length } : null, W, now)
      out.push(<Box key="tp-agents" paddingX={1}><Svg source={pic.source} alt={pic.alt} width={pic.width} height={pic.height} /></Box>)
    } else out.push(...agentRows(ui, p, now))
  }
  const t = p.task
  if (!t || !t.steps.length) {
    if (hasAgents && Svg) out.push(<Box key="tp-div" paddingX={1}><Svg source={dividerSvg(W)} alt="" width={W} height={7} /></Box>)
    return out
  }
  // While Claude is not working the task's clocks stand still at the pause.
  const at = t.pausedAt ?? now
  const done = t.steps.filter(s => s.status === 'done').length
  const activeNow = t.steps.findIndex(s => s.status === 'active')
  const current = activeNow >= 0 ? activeNow : Math.min(done, t.steps.length - 1)
  // Opened from the pill, the actions follow the current step; opened from the list, they stay.
  const open = p.follow ? current : p.open !== null && p.open < t.steps.length ? p.open : null
  const toggle = (i: number) => act.onOpen(open === i && !p.follow ? null : i)
  const isList = !!p.list
  const tail = t.endedAt !== null ? { text: 'done', color: GOOD } : t.waiting ? { text: 'waiting for you', color: YELLOW } : null

  if (isList) out.push(stepList(ui, t.steps, columns, at, open, toggle))
  if (open !== null) out.push(details(ui, t.steps[open]!, opt.names, at, () => (p.follow ? act.onFollow() : act.onOpen(null))))

  const shown = opt.count === 'percent' ? `${Math.round((done / t.steps.length) * 100)}%` : `${done}/${t.steps.length}`
  const count = `${shown} · ${dur((t.endedAt ?? at) - t.startedAt)} ${isList ? '▴' : '▾'}`
  if (Svg) {
    // Collapsed: one clean track with the current step riding on it; the count beside it is the
    // control that opens the steps on top, drawn like More on the bar.
    const btnCols = count.length + 3
    const trackW = Math.max(160, bandPx(columns - btnCols))
    const state = t.endedAt !== null ? 'done' : t.waiting ? 'waiting' : 'working'
    const curI = current
    const pic = trackSvg(t.steps, trackW, state, stepWord(t.steps[curI]!), !t.pausedAt)
    // The pill is pressable: a blank Button laid over it opens the current step's actions on top.
    // It is placed by shares of the track's own drawn width (before / pill / after), not by an
    // estimate of character width, so it stays on the pill whatever the app's font size.
    const pillCols = Math.max(2, Math.round(pic.pill.w / PX_PER_COL) - 2)
    const before = Math.max(0, Math.round(pic.pill.x))
    const after = Math.max(0, Math.round(pic.width - pic.pill.x - pic.pill.w))
    out.push(
      <Box key="tp-row" flexDirection="row" alignItems="center" paddingX={1}>
        <Box key="tp-track" flexShrink={0} position="relative">
          <Svg source={pic.source} alt={pic.alt} width={pic.width} height={pic.height} />
          <Box key="tp-pill-hit" position="absolute" left={0} right={0} top={0} flexDirection="row">
            <Box key="a" width={0} flexGrow={before} />
            <Box key="p" width={0} flexGrow={Math.round(pic.pill.w)} justifyContent="center">
              <Button key="tp-pill" plain label={BLANK.repeat(pillCols)} onPress={act.onFollow} />
            </Box>
            <Box key="z" width={0} flexGrow={after} />
          </Box>
        </Box>
        <Box key="grow" flexGrow={1} />
        <Button key="tp-list" plain label={count} onPress={act.onList} />
      </Box>,
      <Box key="tp-div" paddingX={1}><Svg source={dividerSvg(W)} alt="" width={W} height={7} /></Box>,
    )
    return out
  }
  // The task line is the control that opens the step list, drawn like More on the bar.
  out.push(
    <Box key="tp-head" flexDirection="row" paddingX={1}>
      <Button key="tp-list" plain label={`Task ${count}`} onPress={act.onList} />
      {tail ? <Text key="st" color={tail.color}>{`  ${tail.text}`}</Text> : null}
    </Box>,
  )
  const room = columns - 2
  const widths = stripWidths(t.steps, room)
  if (!widths) {
    // Too narrow for a label per step: one line naming the step in progress.
    const active = t.steps.findIndex(s => s.status === 'active')
    const i = active >= 0 ? active : t.steps.length - 1
    const s = t.steps[i]!
    out.push(
      <Box key="tp-line" flexDirection="row" paddingX={1}>
        <Button key={`tp-s-${i}`} plain label={stepLabel(s, room, stepMs(s, at))} onPress={() => toggle(i)} />
      </Box>,
    )
  } else {
    // Widths as whole-percent shares of the row (the app takes no fractions), summing to 100.
    const shares = wholePercents(widths)
    const pct = (i: number) => `${shares[i] ?? 0}%`
    const labels = t.steps.map((s, i) => (
      <Box key={`tp-sec-${i}`} width={pct(i)} flexShrink={0} overflow="hidden">
        <Button key={`tp-s-${i}`} plain dimColor={s.status === 'pending'} label={stepLabel(s, widths[i]!, stepMs(s, at))} onPress={() => toggle(i)} />
      </Box>
    ))
    const track = t.steps.map((s, i) => (
      <Box key={`tp-tr-${i}`} width={pct(i)} flexShrink={0} overflow="hidden" paddingRight={1}>
        <Text wrap="truncate" color={open === i ? ORANGE : STEP_COLOR[s.status]}>{'━'.repeat(widths[i]! * 2)}</Text>
      </Box>
    ))
    out.push(
      <Box key="tp-strip" flexDirection="column" paddingX={1}>
        <Box key="tp-labels" flexDirection="row">{labels}</Box>
        <Box key="tp-track" flexDirection="row">{track}</Box>
      </Box>,
    )
  }
  out.push(<Box key="tp-div" paddingX={1}><Text color={EMPTY} wrap="truncate">{'─'.repeat(Math.max(0, columns - 2))}</Text></Box>)
  return out
}
