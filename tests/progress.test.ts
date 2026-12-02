// Task Progress (1.3.0): the task rebuilt from the app's task-list calls, actions per step, agents.

import { expect, test } from 'claude-code/testing'

import type { Progress } from '../types'
import {
  EMPTY_PROGRESS, ACTS_KEPT, AGENT_FOLD_MS, AGENT_QUIET_MS, MAX_STEPS, actLabel, addAct, agentEnd, agentStart, agentTool, applyPlan, clean, dur,
  IDLE_PAUSE_MS, foldAgents, isTicking, kindLabel, kindOf, modelName, pause, planItems, promptSent, settle, shares, stepMs, stepWord, wrapUp,
} from '../hooks/progress'
import { stepLabel, stripWidths, wholePercents } from '../hooks/progressbar'
import { agentsSvg, bandPx, esc, trackSvg } from '../hooks/progresssvg'

const T0 = Date.parse('2026-12-02T10:00:00Z')
const list = (...s: [string, string][]) => ({ items: s.map(([content, status]) => ({ content, status })), scope: 'continuation' })
const five = () => applyPlan(EMPTY_PROGRESS, list(['Read', 'in_progress'], ['Plan', 'pending'], ['Build', 'pending'], ['Test', 'pending'], ['Ship', 'pending']), T0)
const statuses = (p: Progress) => p.task!.steps.map(s => s.status).join(',')

test('a full list starts a task and stamps the step in progress', () => {
  const p = five()
  expect(statuses(p)).toBe('active,pending,pending,pending,pending')
  expect(p.task!.steps[0]!.startedAt).toBe(T0)
  expect(p.task!.startedAt).toBe(T0)
  expect(p.task!.endedAt).toBe(null)
})

test('advance finishes the step in progress and starts the next pending one', () => {
  const p = applyPlan(five(), { advance: true }, T0 + 60_000)
  expect(statuses(p)).toBe('done,active,pending,pending,pending')
  expect(p.task!.steps[0]!.endedAt).toBe(T0 + 60_000)
  expect(p.task!.steps[1]!.startedAt).toBe(T0 + 60_000)
})

test('done and start (numbers from 1) move the list; numbers out of range are ignored', () => {
  let p = applyPlan(five(), { done: [1, 2], start: 3 }, T0 + 1000)
  expect(statuses(p)).toBe('done,done,active,pending,pending')
  p = applyPlan(p, { done: [0, 9, 'x'], start: 99 }, T0 + 2000)
  expect(statuses(p)).toBe('done,done,active,pending,pending')
  p = applyPlan(p, { start: 5 }, T0 + 3000)
  expect(statuses(p)).toBe('done,done,done,pending,active')
})

test('a resent list keeps the times and actions of steps with the same title', () => {
  let p = addAct(five(), 'Read', { file_path: 'D:\\x\\bar.tsx' }, T0 + 5)
  p = applyPlan(p, list(['read', 'completed'], ['Plan', 'in_progress'], ['Extra step', 'pending']), T0 + 9000)
  expect(p.task!.steps[0]!.startedAt).toBe(T0)
  expect(p.task!.steps[0]!.acts.length).toBe(1)
  expect(p.task!.steps[1]!.startedAt).toBe(T0 + 9000)
  expect(p.task!.startedAt).toBe(T0)
})

test('a list sharing no title with the current one is a new task', () => {
  const p = applyPlan(five(), list(['Other', 'in_progress']), T0 + 5000)
  expect(p.task!.startedAt).toBe(T0 + 5000)
  expect(p.task!.steps.length).toBe(1)
})

test('a call Lucelis does not recognise hides the line', () => {
  expect(applyPlan(five(), { something: 1 }, T0).task).toBe(null)
  expect(applyPlan(five(), { items: [{ content: 'x', status: 'weird' }] }, T0).task).toBe(null)
  expect(planItems({ items: [] })).toBe(null)
  expect(applyPlan(EMPTY_PROGRESS, { advance: true }, T0).task).toBe(null)
})

test('the task ends when every step is done; wrap_up finishes the step in progress', () => {
  let p = applyPlan(five(), { done: [1, 2, 3, 4], start: 5 }, T0 + 1000)
  expect(p.task!.endedAt).toBe(null)
  p = wrapUp(p, { recap: 'x' }, T0 + 2000)
  expect(p.task!.endedAt).toBe(T0 + 2000)
  expect(p.task!.waiting).toBe(false)
})

test('a question in wrap_up marks the task waiting until the next message', () => {
  let p = wrapUp(five(), { recap: 'x', ask: 'Ship it?' }, T0 + 1000)
  expect(p.task!.waiting).toBe(true)
  p = promptSent(p, T0 + 2000)
  expect(p.task!.waiting).toBe(false)
  expect(p.task).not.toBe(null)
})

test('a finished task makes way at the next message', () => {
  const p = applyPlan(EMPTY_PROGRESS, list(['Only', 'completed']), T0)
  expect(p.task!.endedAt).toBe(T0)
  expect(promptSent(p, T0 + 1).task).toBe(null)
})

test('actions go to the step in progress, never the app\'s own task tools', () => {
  let p = addAct(five(), 'Edit', { file_path: 'C:/a/b/register.tsx' }, T0 + 1)
  p = addAct(p, 'mcp__ccd_turn__update_plan', {}, T0 + 2)
  p = addAct(p, 'Bash', { command: 'bash Tools/cli/t.sh test\nsecond line' }, T0 + 3)
  const acts = p.task!.steps[0]!.acts
  expect(acts.map(a => a.label)).toEqual(['Edited register.tsx', 'Ran: bash Tools/cli/t.sh test'])
  expect(acts.map(a => a.kind)).toEqual(['edit', 'run'])
})

test('old actions are counted, not kept', () => {
  let p = five()
  for (let i = 0; i < ACTS_KEPT + 5; i++) p = addAct(p, 'Read', { file_path: `f${i}.ts` }, T0 + i)
  expect(p.task!.steps[0]!.acts.length).toBe(ACTS_KEPT)
  expect(p.task!.steps[0]!.more).toBe(5)
  expect(p.task!.steps[0]!.acts[0]!.label).toBe('Read f5.ts')
})

test('labels name files, patterns and commands, cleaned of control characters', () => {
  expect(actLabel('Grep', { pattern: 'comp\u001b[31mShown' })).toBe('Searched "comp [31mShown"')
  expect(actLabel('Agent', { description: 'Scan tests' })).toBe('Agent: Scan tests')
  expect(actLabel('WebFetch', { url: 'https://example.com/a?b' })).toBe('Fetched example.com')
  expect(actLabel('mcp__srv__do_thing', {})).toBe('Used do thing')
  expect(kindOf('Glob')).toBe('read')
  expect(kindLabel({ at: 0, kind: 'edit', tool: 'Edit', label: 'Edited secret.ts' })).toBe('Edited a file')
  expect(clean('x'.repeat(100), 10).length).toBe(10)
})

test('agents: start, tool, end, then fold away', () => {
  let p = agentStart(EMPTY_PROGRESS, 'a1', 'Probe test agent', 'claude-haiku-5-5', T0)
  expect(p.agents[0]!.model).toBe('Haiku 5.5')
  p = agentTool(p, 'a1', 'Glob', T0 + 1)
  expect(p.agents[0]!.tool).toBe('Glob')
  p = agentTool(p, 'a1', 'SubagentHandback', T0 + 2)
  expect(p.agents[0]!.tool).toBe('Glob')
  p = agentEnd(p, 'a1', 'failed', T0 + 3)
  expect(p.agents[0]!.state).toBe('failed')
  expect(foldAgents(p, T0 + 3 + AGENT_FOLD_MS - 1).agents.length).toBe(1)
  expect(foldAgents(p, T0 + 3 + AGENT_FOLD_MS).agents.length).toBe(0)
})

test('an agent whose start was not seen gets no row (engine helpers may never report)', () => {
  expect(agentTool(EMPTY_PROGRESS, 'b2', 'mcp__srv__lookup', T0).agents.length).toBe(0)
})

test('a running agent with no news for half an hour is shown as stopped, then folds', () => {
  let p = agentStart(EMPTY_PROGRESS, 'a', 'A', 'm', T0)
  p = foldAgents(p, T0 + AGENT_QUIET_MS)
  expect(p.agents[0]!.state).toBe('stopped')
  expect(foldAgents(p, T0 + AGENT_QUIET_MS + AGENT_FOLD_MS).agents.length).toBe(0)
})

test('the clock stops while Claude is not working, and idle time is not counted', () => {
  let p = five()
  p = pause(p, T0 + 60_000)
  expect(isTicking(p)).toBe(false)
  p = addAct(p, 'Read', { file_path: 'a.ts' }, T0 + 600_000)
  expect(isTicking(p)).toBe(true)
  expect(stepMs(p.task!.steps[0]!, T0 + 600_000)).toBe(60_000)
  p = pause(p, T0 + 610_000)
  p = promptSent(p, T0 + 700_000)
  expect(p.task!.pausedAt).toBe(null)
  expect(stepMs(p.task!.steps[0]!, T0 + 700_000)).toBe(70_000)
})

test('odd statuses, overlong lists and hidden characters are refused or cleaned', () => {
  expect(planItems({ items: [{ content: 'x', status: '__proto__' }] })).toBe(null)
  expect(planItems({ items: [{ content: 'x', status: 'toString' }] })).toBe(null)
  expect(planItems({ items: Array.from({ length: MAX_STEPS + 1 }, () => ({ content: 'x', status: 'pending' })) })).toBe(null)
  const rlo = String.fromCharCode(0x202e), zw = String.fromCharCode(0x200b)
  expect(clean(`evil${rlo}gpj.exe${zw}`)).toBe('evil gpj.exe')
})

test('a running agent keeps the rows of its finished peers', () => {
  let p = agentStart(EMPTY_PROGRESS, 'a', 'A', 'm', T0)
  p = agentStart(p, 'b', 'B', 'm', T0)
  p = agentEnd(p, 'a', 'completed', T0 + 1)
  expect(foldAgents(p, T0 + 60_000).agents.length).toBe(2)
})

test('the clock ticks only while a step is in progress or agents are shown', () => {
  expect(isTicking(EMPTY_PROGRESS)).toBe(false)
  expect(isTicking(five())).toBe(true)
  expect(isTicking(applyPlan(EMPTY_PROGRESS, list(['x', 'completed']), T0))).toBe(false)
})

test('times and widths', () => {
  expect(dur(42_000)).toBe('42s')
  expect(dur(235_000)).toBe('3m 55s')
  expect(dur(3_900_000)).toBe('1h 05m')
  expect(modelName('claude-opus-5-5')).toBe('Opus 5.5')
  let p = applyPlan(five(), { advance: true }, T0 + 120_000)
  const w = shares(p.task!, T0 + 180_000)
  expect(w.reduce((a, b) => a + b, 0)).toBe(100)
  expect(w.every(x => x >= 8)).toBe(true)
  expect(w[0]!).toBeGreaterThan(w[1]!)
  p = applyPlan(EMPTY_PROGRESS, list(...Array.from({ length: 20 }, (_, i) => [`s${i}`, 'pending'] as [string, string])), T0)
  expect(shares(p.task!, T0).reduce((a, b) => a + b, 0)).toBe(100)
})

test('wrap_up after a pause does not count the idle time', () => {
  let p = pause(five(), T0 + 30_000)
  p = wrapUp(p, { recap: 'x' }, T0 + 900_000)
  expect(stepMs(p.task!.steps[0]!, T0 + 900_000)).toBe(30_000)
})

test('strip: the step in progress is widest, finished steps shrink, widths fill the room exactly', () => {
  const p = applyPlan(five(), { done: [1, 2, 3], start: 4 }, T0 + 1000)
  const w = stripWidths(p.task!.steps, 100)!
  expect(w.reduce((a, b) => a + b, 0)).toBe(100)
  expect(Math.max(...w)).toBe(w[3]!)
  expect(w[0]!).toBeGreaterThan(w[4]! - 1)
  expect(stripWidths(p.task!.steps, 20)).toBe(null)
})

test('strip labels: one line, the time kept, the name shortened to fit', () => {
  const p = applyPlan(five(), { advance: true }, T0 + 56_000)
  const s0 = p.task!.steps[0]!
  expect(stepLabel(s0, 30, 56_000)).toBe('✓ Read 56s')
  const long = { ...s0, title: 'Read the Task Progress code' }
  const l = stepLabel(long, 14, 56_000)
  expect(l.length).toBeLessThan(14)
  expect(l.endsWith(' 56s')).toBe(true)
  expect(stepLabel(long, 7, 56_000)).toBe('✓ 56s')
  expect(stepLabel({ ...long, status: 'pending', startedAt: null }, 10, null)).toBe('Read the…')
})

test('strip shares are whole percentages summing to 100', () => {
  const w = wholePercents([5, 13, 7, 40, 9])
  expect(w.every(x => Number.isInteger(x))).toBe(true)
  expect(w.reduce((a, b) => a + b, 0)).toBe(100)
})

test('pictures: names are escaped, the pill follows the progress, widths are kept', () => {
  let p = applyPlan(EMPTY_PROGRESS, list(['<script>x</script> & "q"', 'in_progress'], ['Two', 'pending']), T0)
  const pic = trackSvg(p.task!.steps, 400, 'working', '<script>x</script>')
  expect(pic.source).not.toContain('<script>')
  expect(pic.source).toContain('&lt;script&gt;')
  expect(pic.width).toBe(400)
  p = applyPlan(p, { advance: true }, T0 + 1)
  expect(trackSvg(p.task!.steps, 400, 'working', 'Two').alt).toContain('Step 2 of 2: Two')
  expect(trackSvg(p.task!.steps, 400, 'done', '').alt).toContain('All 2 steps done')
  const a = agentStart(EMPTY_PROGRESS, 'a', '<b>bold</b>', 'claude-haiku-5-5', T0)
  const ag = agentsSvg(a.agents, null, 400, T0 + 5000)
  expect(ag.source).not.toContain('<b>')
  expect(esc(`a<b>&'"`)).toBe('a&lt;b&gt;&amp;&#39;&quot;')
})

test('one word per step for the pill', () => {
  const step = (title: string, acts: string[] = []) => ({ title, status: 'active' as const, startedAt: T0, endedAt: null, more: 0, acts: acts.map(tool => ({ at: T0, kind: kindOf(tool), tool, label: '' })) })
  expect(stepWord(step('Read the Task Progress code'))).toBe('Exploring')
  expect(stepWord(step('Run the tests'))).toBe('Testing')
  expect(stepWord(step('Run an agent'))).toBe('Delegating')
  expect(stepWord(step('Change the code'))).toBe('Building')
  expect(stepWord(step('Commit and push'))).toBe('Shipping')
  expect(stepWord(step('Idle CPU check', ['Bash', 'Bash']))).toBe('Running')
  expect(stepWord(step('Quokka thing'))).toBe('Quokka')
})

test('the bar twinkles only while Claude works', () => {
  const p = five()
  expect(trackSvg(p.task!.steps, 400, 'working', 'Exploring').source).toContain('<animate')
  expect(trackSvg(p.task!.steps, 400, 'working', 'Exploring', false).source).not.toContain('<animate')
  expect(trackSvg(p.task!.steps, 400, 'waiting', 'Exploring').source).not.toContain('<animate')
})

test('the bar picture stays well under the app limit, even very wide and full', () => {
  const p = applyPlan(EMPTY_PROGRESS, list(['a', 'completed'], ['b', 'completed']), T0)
  const src = trackSvg(p.task!.steps, 2400, 'done', 'Done').source
  expect(src.length).toBeLessThan(131072 / 4)
  expect(trackSvg(p.task!.steps, 2400, 'done', 'Done').source).toBe(src)
})

test('review fixes: width cap, emoji-safe cut, idle steps pause on their own', () => {
  expect(bandPx(100000)).toBe(4000)
  expect(bandPx(Number.NaN)).toBe(240)
  const emoji = String.fromCodePoint(0x1f680)
  const a = agentStart(EMPTY_PROGRESS, 'a', 'x'.repeat(10) + emoji.repeat(40), 'm', T0)
  const src = agentsSvg(a.agents, null, 240, T0).source
  expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(src)).toBe(false)
  let p = five()
  expect(settle(p, T0 + IDLE_PAUSE_MS - 1).task!.pausedAt).toBe(null)
  p = settle(p, T0 + IDLE_PAUSE_MS)
  expect(p.task!.pausedAt).toBe(T0)
  expect(isTicking(p)).toBe(false)
})
