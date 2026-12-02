// Task Progress (1.3.0): Claude's current task, rebuilt from what Lucelis watches.
//
// Watch only. The desktop app keeps a task list that Claude updates through the app's own
// tool (mcp__ccd_turn__update_plan); Lucelis reads those calls as they pass, plus the tools
// Claude and its agents use, and keeps the result in the session's state. Nothing here is
// written to history or the store, and nothing here touches the engine: every function is
// pure, so the hooks in register.tsx can call them and pass every call on unchanged.

import type { Act, ActKind, AgentRun, Progress, Step, Task } from '../types'

export const PLAN_TOOL = 'mcp__ccd_turn__update_plan'
export const WRAP_TOOL = 'mcp__ccd_turn__wrap_up'
/** The app's other task-list tools: never an action of a step. */
const OWN_TOOLS = /^mcp__ccd_turn__/

export const EMPTY_PROGRESS: Progress = { task: null, agents: [], open: null }
/** A list longer than this is not one Lucelis knows (the app allows far fewer): the line hides. */
export const MAX_STEPS = 50
/** Actions kept per step; older ones are counted, not kept. */
export const ACTS_KEPT = 60
/** Agents kept; finished ones go first. */
const AGENTS_KEPT = 12
/** Finished agents fold away this long after the last one ends. */
export const AGENT_FOLD_MS = 8_000
/** A running agent with no tool call for this long is taken as stopped. */
export const AGENT_QUIET_MS = 30 * 60_000

type Raw = Record<string, unknown>
const isObj = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v)

/** One line of plain text: no control, zero-width or text-direction characters, single spaces, at most `max` characters. */
export function clean(v: unknown, max = 60): string {
  if (typeof v !== 'string') return ''
  const s = v.replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u2028-\u202E\u2060-\u2069\uFEFF]/g, ' ').replace(/\s+/g, ' ').trim()
  return s.length > max ? s.slice(0, max - 1).replace(/[\uD800-\uDBFF]$/, '') + '…' : s
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
const STATUS: Record<string, Step['status']> = { pending: 'pending', in_progress: 'active', completed: 'done' }

/** The list in an update_plan call, or null when the call has no list or one Lucelis does not know. */
export function planItems(input: Raw): { title: string; status: Step['status'] }[] | null {
  if (!Array.isArray(input.items) || input.items.length > MAX_STEPS) return null
  const out: { title: string; status: Step['status'] }[] = []
  for (const it of input.items) {
    if (!isObj(it) || typeof it.content !== 'string' || typeof it.status !== 'string' || !Object.prototype.hasOwnProperty.call(STATUS, it.status)) return null
    const title = clean(it.content, 80)
    if (!title) return null
    out.push({ title, status: STATUS[it.status]! })
  }
  return out.length ? out : null
}

/** 1-based step numbers in a call, those in range only. */
const nums = (v: unknown, n: number): number[] =>
  (Array.isArray(v) ? v : [v]).filter((x): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 1 && x <= n).map(x => x - 1)

/** Sets start and end times for steps whose status says they have started or finished. */
function stamp(steps: Step[], now: number): Step[] {
  return steps.map(s => {
    if (s.status === 'active' && s.startedAt === null) return { ...s, startedAt: now, endedAt: null }
    if (s.status === 'active') return { ...s, endedAt: null }
    if (s.status === 'done') return { ...s, startedAt: s.startedAt ?? now, endedAt: s.endedAt ?? now }
    return s
  })
}

const finish = (t: Task, now: number): Task =>
  ({ ...t, endedAt: t.steps.length && t.steps.every(s => s.status === 'done') ? (t.endedAt ?? now) : null })

/**
 * The task after one update_plan call. A full list replaces the steps, keeping the times and
 * actions of steps with the same title; a list that shares no title with the current one is a
 * new task. `advance`, `done` and `start` (numbers from 1) move the current list. A call Lucelis
 * does not recognise hides the line (task null) rather than show something wrong.
 */
export function applyPlan(p: Progress, input: Raw, now: number): Progress {
  p = resume(p, now)
  const items = planItems(input)
  const cur = p.task
  if (items) {
    const overlaps = !!cur && items.some(i => cur.steps.some(s => same(s.title, i.title)))
    const base = overlaps && cur ? cur : null
    const steps: Step[] = items.map(i => {
      const old = base?.steps.find(s => same(s.title, i.title))
      return { title: i.title, status: i.status, startedAt: old?.startedAt ?? null, endedAt: old?.endedAt ?? null, acts: old?.acts ?? [], more: old?.more ?? 0 }
    })
    const task: Task = { steps: stamp(steps, now), startedAt: base?.startedAt ?? now, endedAt: null, waiting: false, pausedAt: null }
    return { ...p, task: finish(task, now), open: base ? p.open : null }
  }
  if (!cur) return p
  const n = cur.steps.length
  let steps = cur.steps.map(s => ({ ...s }))
  let known = false
  if (input.advance === true) {
    known = true
    const i = steps.findIndex(s => s.status === 'active')
    if (i >= 0) steps[i] = { ...steps[i]!, status: 'done', endedAt: now }
    const j = steps.findIndex((s, k) => k > i && s.status === 'pending')
    const first = j >= 0 ? j : steps.findIndex(s => s.status === 'pending')
    if (first >= 0) steps[first] = { ...steps[first]!, status: 'active', startedAt: steps[first]!.startedAt ?? now }
  }
  if ('done' in input) {
    known = true
    for (const i of nums(input.done, n)) steps[i] = { ...steps[i]!, status: 'done', endedAt: steps[i]!.endedAt ?? now }
  }
  if ('start' in input) {
    known = true
    const [i] = nums(input.start, n)
    if (i !== undefined) {
      steps = steps.map((s, k) => (k !== i && s.status === 'active' ? { ...s, status: 'done', endedAt: now } : s))
      steps[i] = { ...steps[i]!, status: 'active', startedAt: steps[i]!.startedAt ?? now, endedAt: null }
    }
  }
  if (!known) return { ...p, task: null, open: null }
  return { ...p, task: finish({ ...cur, steps: stamp(steps, now), waiting: false }, now) }
}

/**
 * The end of the turn's work (wrap_up): the step in progress is done. A question left for the
 * person (`ask`) marks the task as waiting for them until their next message.
 */
export function wrapUp(p: Progress, input: Raw, now: number): Progress {
  p = resume(p, now)
  if (!p.task) return p
  const steps = p.task.steps.map(s => (s.status === 'active' ? { ...s, status: 'done' as const, endedAt: now } : s))
  const waiting = typeof input.ask === 'string' && input.ask.trim().length > 0
  return { ...p, task: finish({ ...p.task, steps, waiting }, now) }
}

/** The turn ended (Claude stopped working): the step clock stops until work resumes. */
export function pause(p: Progress, now: number): Progress {
  if (!p.task || p.task.endedAt !== null || p.task.pausedAt) return p
  return { ...p, task: { ...p.task, pausedAt: now } }
}

/**
 * Work resumes after a pause. The time Claude was idle is not counted: the step in progress
 * and the task start that much later.
 */
export function resume(p: Progress, now: number): Progress {
  const t = p.task
  if (!t || !t.pausedAt) return p
  const gap = Math.max(0, now - t.pausedAt)
  const steps = t.steps.map(s => (s.status === 'active' && s.startedAt !== null ? { ...s, startedAt: s.startedAt + gap } : s))
  return { ...p, task: { ...t, steps, startedAt: t.startedAt + gap, pausedAt: null } }
}

/** The person wrote again: no longer waiting, and a finished task makes way for the next. */
export function promptSent(p: Progress, now: number): Progress {
  if (!p.task) return p
  if (p.task.endedAt !== null) return { ...p, task: null, open: null }
  const r = resume(p, now)
  return r.task && r.task.waiting ? { ...r, task: { ...r.task, waiting: false } } : r
}

const base = (path: unknown): string => clean(typeof path === 'string' ? path.split(/[\\/]/).filter(Boolean).pop() ?? '' : '', 48)

/** What kind of action a tool is. */
export function kindOf(tool: string): ActKind {
  if (/^(Read|Grep|Glob|LS|WebFetch|WebSearch|NotebookRead)$/.test(tool)) return 'read'
  if (/^(Edit|MultiEdit|Write|NotebookEdit)$/.test(tool)) return 'edit'
  if (/^(Bash|PowerShell|Monitor|BashOutput)$/.test(tool)) return 'run'
  if (/^(Agent|Task)$/.test(tool)) return 'agent'
  return 'other'
}

/** A short description of a tool call, with the file, pattern or command it named. */
export function actLabel(tool: string, input: Raw): string {
  switch (tool) {
    case 'Read': return `Read ${base(input.file_path) || 'a file'}`
    case 'Edit': case 'MultiEdit': return `Edited ${base(input.file_path) || 'a file'}`
    case 'Write': return `Wrote ${base(input.file_path) || 'a file'}`
    case 'NotebookEdit': return `Edited ${base(input.notebook_path) || 'a notebook'}`
    case 'Grep': return input.pattern ? `Searched "${clean(input.pattern, 40)}"` : 'Searched'
    case 'Glob': return input.pattern ? `Listed ${clean(input.pattern, 40)}` : 'Listed files'
    case 'Bash': case 'PowerShell': return input.command ? `Ran: ${clean(String(input.command).split('\n')[0], 52)}` : 'Ran a command'
    case 'WebFetch': {
      try { return `Fetched ${clean(new URL(String(input.url)).hostname, 48)}` } catch { return 'Fetched a page' }
    }
    case 'WebSearch': return 'Searched the web'
    case 'Agent': case 'Task': return `Agent: ${clean(input.description, 48) || 'started'}`
  }
  const m = /^mcp__(.+?)__(.+)$/.exec(tool)
  return m ? `Used ${clean(m[2]!.replace(/_/g, ' '), 40)}` : `Used ${clean(tool, 40)}`
}

/** The same action, saying only its kind (Settings → Step details: Kind only). */
export function kindLabel(a: Act): string {
  if (a.kind === 'read') return a.tool === 'Grep' || a.tool === 'WebSearch' ? 'Searched' : a.tool === 'Glob' ? 'Listed files' : a.tool === 'WebFetch' ? 'Fetched a page' : 'Read a file'
  if (a.kind === 'edit') return 'Edited a file'
  if (a.kind === 'run') return 'Ran a command'
  if (a.kind === 'agent') return 'Started an agent'
  return 'Used a tool'
}

/** One tool call of the main conversation, filed under the step in progress. */
export function addAct(p: Progress, tool: string, input: Raw, at: number): Progress {
  p = resume(p, at)
  const t = p.task
  if (!t || t.endedAt !== null || OWN_TOOLS.test(tool)) return p
  const i = t.steps.findIndex(s => s.status === 'active')
  if (i < 0) return p
  const act: Act = { at, kind: kindOf(tool), tool: clean(tool, 60), label: actLabel(tool, input) }
  const s = t.steps[i]!
  const acts = [...s.acts, act]
  const drop = Math.max(0, acts.length - ACTS_KEPT)
  const steps = t.steps.slice()
  steps[i] = { ...s, acts: drop ? acts.slice(drop) : acts, more: s.more + drop }
  return { ...p, task: { ...t, steps, waiting: false } }
}

/** First words of a step title, and the word for that kind of work. */
const VERB: [RegExp, string][] = [
  [/^(read|search|find|look|explore|investigate|inspect|scan|map|study|research|catch|understand|trace|locate)\b/i, 'Exploring'],
  [/^(plan|design|outline|decide|propose|sketch|draft a plan)\b/i, 'Planning'],
  [/^(test|verify|validate|check|confirm|try)\b/i, 'Testing'],
  [/^(review|audit|assess)\b/i, 'Reviewing'],
  [/^(fix|debug|repair|resolve|patch)\b/i, 'Fixing'],
  [/^(write|document|draft|describe|summari[sz]e|note|update (the )?(readme|docs|changelog))\b/i, 'Writing'],
  [/^(build|implement|add|create|make|wire|edit|change|update|refactor|rename|move|remove|delete|port|extend|code)\b/i, 'Building'],
  [/^(commit|push|release|publish|deploy|ship|tag|merge)\b/i, 'Shipping'],
  [/^(install|set ?up|configure|prepare|enable)\b/i, 'Setting up'],
  [/^(measure|benchmark|profile|time|count)\b/i, 'Measuring'],
  [/^(run|execute|launch|start|spawn|delegate)\b/i, 'Running'],
  [/^(report|show|present|tell|explain|reply|answer)\b/i, 'Reporting'],
]
const WORD_BY_KIND: Record<string, string> = { read: 'Exploring', edit: 'Building', run: 'Running', agent: 'Delegating' }

/**
 * One plain word for a step, for the pill: from the verb its title starts with, else from what
 * Claude mostly did in it, else the title's first word.
 */
export function stepWord(s: Step): string {
  const title = s.title.trim()
  if (/\btests?\b/i.test(title) && /^run\b/i.test(title)) return 'Testing'
  if (/\bagents?\b/i.test(title) && /^(run|start|spawn)\b/i.test(title)) return 'Delegating'
  for (const [re, word] of VERB) if (re.test(title)) return word
  const counts = new Map<string, number>()
  for (const a of s.acts) counts.set(a.kind, (counts.get(a.kind) ?? 0) + 1)
  const top = [...counts].filter(([k]) => k in WORD_BY_KIND).sort((x, y) => y[1] - x[1])[0]
  if (top) return WORD_BY_KIND[top[0]]!
  const first = (title.split(/\s+/)[0] ?? '').replace(/[^\p{L}\p{N}-]/gu, '')
  return first ? clean(first.charAt(0).toUpperCase() + first.slice(1), 12) : 'Working'
}

/** "claude-haiku-5-5" -> "Haiku 5.5"; anything else as it is, shortened. */
export function modelName(id: string): string {
  const m = /claude-([a-z]+)-(\d+)(?:-(\d+))?/i.exec(id)
  if (!m) return clean(id, 24)
  const w = m[1]!
  return clean(`${w.charAt(0).toUpperCase()}${w.slice(1).toLowerCase()} ${m[2]}${m[3] && m[3].length <= 2 ? `.${m[3]}` : ''}`, 24)
}

const keep = (list: AgentRun[]): AgentRun[] => {
  if (list.length <= AGENTS_KEPT) return list
  const over = list.length - AGENTS_KEPT
  let gone = 0
  const out = list.filter(a => (a.state !== 'running' && gone < over ? (gone++, false) : true))
  return out.slice(-AGENTS_KEPT)
}

export function agentStart(p: Progress, id: string, title: string, model: string, now: number): Progress {
  if (!id || p.agents.some(a => a.id === id)) return p
  const run: AgentRun = { id, title: clean(title, 48) || 'Agent', model: modelName(model), tool: 'Starting', state: 'running', startedAt: now, endedAt: null, lastAt: now }
  return { ...p, agents: keep([...p.agents, run]) }
}

/**
 * An agent's tool call: its row shows the tool. Only agents whose start Lucelis saw have a row:
 * the engine's own helpers (compaction, memory) carry ids no start names, and may never report.
 */
export function agentTool(p: Progress, id: string, tool: string, now: number): Progress {
  if (!id || tool === 'SubagentHandback' || !p.agents.some(a => a.id === id)) return p
  const name = clean(tool.replace(/^mcp__.+?__/, ''), 32)
  return { ...p, agents: p.agents.map(a => (a.id === id && a.state === 'running' ? { ...a, tool: name, lastAt: now } : a)) }
}

export function agentEnd(p: Progress, id: string, status: string, now: number): Progress {
  const state: AgentRun['state'] = status === 'completed' ? 'done' : status === 'failed' ? 'failed' : status === 'stopped' ? 'stopped' : 'done'
  if (!p.agents.some(a => a.id === id)) return p
  return { ...p, agents: p.agents.map(a => (a.id === id ? { ...a, state, endedAt: a.endedAt ?? now } : a)) }
}

/**
 * A running agent with no news for AGENT_QUIET_MS is shown as stopped (its report may never come).
 * Once every agent has ended, their rows fold away a few seconds after the last one.
 */
export function foldAgents(p: Progress, now: number): Progress {
  const quiet = (a: AgentRun) => a.state === 'running' && now - (a.lastAt ?? a.startedAt) >= AGENT_QUIET_MS
  if (p.agents.some(quiet)) p = { ...p, agents: p.agents.map(a => (quiet(a) ? { ...a, state: 'stopped' as const, endedAt: now } : a)) }
  if (!p.agents.length || p.agents.some(a => a.state === 'running')) return p
  const last = Math.max(...p.agents.map(a => a.endedAt ?? 0))
  return now - last >= AGENT_FOLD_MS ? { ...p, agents: [] } : p
}

/** A step in progress with no activity for this long is taken as paused (a turn that ended without its end signal). */
export const IDLE_PAUSE_MS = 2 * 60_000

/** Pauses the task when nothing has happened in the step in progress for IDLE_PAUSE_MS. */
export function settle(p: Progress, now: number): Progress {
  const t = p.task
  if (!t || t.endedAt !== null || t.pausedAt) return p
  let last = t.startedAt
  for (const s of t.steps) {
    if (s.startedAt !== null) last = Math.max(last, s.startedAt)
    const a = s.acts[s.acts.length - 1]
    if (a) last = Math.max(last, a.at)
  }
  return now - last >= IDLE_PAUSE_MS ? pause(p, last) : p
}

/** Whether a clock on the line is running, so a redraw every few seconds is worth it. */
export const isTicking = (p: Progress): boolean =>
  (!!p.task && p.task.endedAt === null && !p.task.pausedAt && p.task.steps.some(s => s.status === 'active')) || p.agents.length > 0

/** "42s", "3m 05s", "1h 05m". */
export function dur(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m ${String(s % 60).padStart(2, '0')}s`
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`
}

/** How long a step has taken so far (null: not started). */
export const stepMs = (s: Step, now: number): number | null =>
  s.startedAt === null ? null : Math.max(0, (s.endedAt ?? (now)) - s.startedAt)

/**
 * Each step's share of the bar's width, in whole percent summing to 100. Started steps by
 * time taken; steps not started share like an average started step. No step under `min`%.
 */
export function shares(t: Task, now: number, min = 8): number[] {
  const n = t.steps.length
  if (!n) return []
  const ms = t.steps.map(s => stepMs(s, now))
  const known = ms.filter((x): x is number => x !== null).map(x => Math.max(x, 1000))
  const avg = known.length ? known.reduce((a, b) => a + b, 0) / known.length : 1
  const w = ms.map(x => (x === null ? avg : Math.max(x, 1000)))
  const floor = Math.min(min, Math.floor(100 / n))
  const free = 100 - floor * n
  const total = w.reduce((a, b) => a + b, 0)
  const raw = w.map(x => floor + (free * x) / total)
  const out = raw.map(Math.floor)
  let left = 100 - out.reduce((a, b) => a + b, 0)
  const order = raw.map((x, i) => [x - Math.floor(x), i] as const).sort((a, b) => b[0] - a[0])
  for (const [, i] of order) { if (left <= 0) break; out[i] = (out[i] ?? 0) + 1; left-- }
  return out
}
