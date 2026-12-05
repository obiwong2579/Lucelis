// 1.2.0 polish: exports never overwrite, the export folder must exist, Clear Lucelis data.

import { expect, mock, test } from 'claude-code/testing'

import { emptyAgg } from '../hooks/agg'
import { envelope } from '../hooks/core'
import { exportName, freeExportPath } from '../hooks/csv'
import { compShown, runCompact } from '../hooks/bar'
import { clearScript } from '../hooks/data'

const NOW = Date.parse('2026-11-11T10:00:00Z')
const LU = 'C:\\Users\\Test User\\.claude\\lucelis'

const histAgg = () => {
  const a = emptyAgg()
  a.today = '2026-11-11'; a.tz = 0; a.built = NOW
  a.sess.s1 = { first: NOW - 3600e3, last: NOW, act: 0, lastTs: NOW, resp: 3, side: 0, prompts: 1, in: 1, out: 1, cw: 1, cr: 1, comp: 0, lastComp: 0, model: 'claude-opus-5-5', cur: 0, lu: [0, 0, 0, 0], ring: [], cwd: 'F:\\W\\Atlas', root: 'F:\\W\\Atlas' }
  a.rows['s1\t2026-11-11\tF:\\W\\Atlas\tclaude-opus-5-5'] = [3000, 1000, 1000, 1000, 0, 3, 0]
  return a
}

/** `files`: paths that exist; `dirs`: folders that exist (for fs.stat); `exit`: cmd's exit code. */
type Opts = { files?: string[]; dirs?: string[]; exit?: number; claims?: string[]; ctx?: number; limit?: number; store?: Record<string, unknown>; compact?: (e: any) => unknown }

const boot = async ($: any, on: any, o: Opts = {}) => {
  const calls = { toast: [] as string[], writes: [] as string[], runs: [] as string[], compact: [] as any[], prompts: [] as string[] }
  const clock = mock.clock(on, { now: NOW })
  const hist = envelope(histAgg(), 1)
  const files = new Set(o.files ?? [])
  on('store.get', (_: any, e: any) => ({ value: o.store?.[e.key] }))
  on('store.set', () => ({ value: undefined }))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('session.usage', (_: any, e: any) => ({ value: { startedAt: NOW - 60e3, context: { window: 1_000_000, tokens: (o.ctx ?? 0) * 10_000, percent: o.ctx ?? 0, breakdown: e?.breakdown && o.limit ? { rawMaxTokens: o.limit, isAutoCompactEnabled: true } : undefined }, rateLimits: [{ kind: 'five_hour', percentUsed: 40, resetsAt: '2026-11-11T12:30:00Z' }] } }))
  on('session.id', () => ({ value: 's1' }))
  on('session.model', () => ({ value: 'claude-opus-5-5' }))
  on('session.repo', () => ({ value: null }))
  on('command.register', (_: any, e: any) => ({ value: { command: e.name } }))
  on('env.get', (_: any, e: any) => ({ value: e.name === 'USERPROFILE' ? 'C:\\Users\\Test User' : undefined }))
  on('fs.exists', (_: any, e: any) => ({ value: String(e.path).endsWith('cache-a.json') || files.has(String(e.path)) }))
  on('fs.read', (_: any, e: any) => ({ value: String(e.path).endsWith('plugin.json') ? JSON.stringify({ version: '1.2.0' }) : hist }))
  on('fs.write', (_: any, e: any) => { calls.writes.push(String(e.path)); return { value: undefined } })
  on('fs.stat', (_: any, e: any) => {
    const p = String(e.path)
    if ((o.dirs ?? []).includes(p)) return { value: { kind: 'dir', size: 0, mtimeMs: 1, isLink: false } }
    if (p.endsWith('.json') || p.endsWith('.jsonl')) return { value: { kind: 'file', size: hist.length, mtimeMs: 1, isLink: false } }
    throw new Error('not found')
  })
  on('fs.list', (_: any, e: any) => ({ value: String(e.path).endsWith('claims') ? (o.claims ?? []).map(name => ({ name, kind: 'dir', size: 0 })) : [] }))
  on('process.run', (_: any, e: any) => {
    calls.runs.push(JSON.stringify(e))
    const isCmd = JSON.stringify(e).includes('cmd.exe')
    return { value: { exitCode: isCmd ? (o.exit ?? 0) : 0, stdout: 'N\t2026-11-11\t0\n', stderr: '', isStdoutTruncated: false } }
  })
  on('ui.toast', (_: any, e: any) => { calls.toast.push(e.text); return { value: undefined } })
  on('ui.notify', () => ({ value: { isSent: true, channel: 'client' } }))
  on('ui.copy', () => ({ value: { isCopied: true } }))
  on('session.measure', (_: any, e: any) => ({ changed: e.changed }))
  on('classic.SessionStart', () => ({}))
  on('prompt.submit', (_: any, e: any) => { calls.prompts.push(String(e.text)); return {} })
  on('session.compact', (_: any, e: any) => { calls.compact.push(e); return o.compact ? o.compact(e) : { skip: 'test' } })
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: 'F:\\W\\Atlas' })
  await clock.advance(10)
  return { calls, clock }
}

const settle = async (cond: () => boolean) => { for (let i = 0; i < 50 && !cond(); i++) await new Promise(r => setTimeout(r, 10)) }

// ---------------------------------------------------------------- export

test('export names: the first free one of the day, then -2, -3; none after 99', async () => {
  expect(exportName('2026-11-11')).toBe('Lucelis-export-2026-11-11.csv')
  expect(exportName('2026-11-11', 2)).toBe('Lucelis-export-2026-11-11-2.csv')
  const dir = 'C:\\Out'
  const taken = new Set([`${dir}\\Lucelis-export-2026-11-11.csv`, `${dir}\\Lucelis-export-2026-11-11-2.csv`])
  expect(await freeExportPath(dir, '2026-11-11', async p => taken.has(p))).toBe(`${dir}\\Lucelis-export-2026-11-11-3.csv`)
  expect(await freeExportPath(dir, '2026-11-11', async () => false)).toBe(`${dir}\\Lucelis-export-2026-11-11.csv`)
  expect(await freeExportPath(dir, '2026-11-11', async () => true)).toBe(null)
})

test('Export CSV never replaces an earlier export from the same day', async ($, on) => {
  const docs = 'C:\\Users\\Test User\\Documents'
  const b = await boot($, on, { dirs: [docs], files: [`${docs}\\Lucelis-export-2026-11-11.csv`] })
  const pane = await $.ui.mount({ plugin: 'lucelis', surface: 'desktop', component: 'Pane', requestId: 'lucelis', props: { bodyColumns: 100 } })
  await pane.press({ key: 'tab-settings' })
  await pane.press({ key: 'export' })
  await settle(() => b.calls.toast.some(t => t.startsWith('Lucelis export')))
  expect(b.calls.writes).toContain(`${docs}\\Lucelis-export-2026-11-11-2.csv`)
  expect(b.calls.writes).not.toContain(`${docs}\\Lucelis-export-2026-11-11.csv`)
  await pane.unmount()
})

test('Export CSV to a folder that does not exist writes nothing and says why', async ($, on) => {
  const b = await boot($, on, { dirs: [] })
  const pane = await $.ui.mount({ plugin: 'lucelis', surface: 'desktop', component: 'Pane', requestId: 'lucelis', props: { bodyColumns: 100 } })
  await pane.press({ key: 'tab-settings' })
  await pane.press({ key: 'export' })
  await settle(() => b.calls.toast.some(t => t.startsWith('Lucelis export')))
  expect(b.calls.toast.some(t => t.includes('does not exist'))).toBe(true)
  expect(b.calls.writes.some(p => p.endsWith('.csv'))).toBe(false)
  await pane.unmount()
})

// ---------------------------------------------------------------- clear data

test('clear script: names each file and claim exactly, never a wildcard or a recursive delete', () => {
  const c = 'five_hour-29870000'
  const s = clearScript(LU, [c])!
  expect(s).toBe([
    '@echo off',
    `del /f /q "${LU}\\cache-a.json" 2>nul`,
    `del /f /q "${LU}\\cache-b.json" 2>nul`,
    `rmdir "${LU}\\claims\\${c}" 2>nul`,
    `del /f /q "${LU}\\claims\\README.txt" 2>nul`,
    `rmdir "${LU}\\claims" 2>nul`,
    `if exist "${LU}\\cache-a.json" exit 3`,
    `if exist "${LU}\\cache-b.json" exit 3`,
    'exit 0',
    '',
  ].join('\r\n'))
  expect(s.includes('*')).toBe(false)
  expect(/\/s\b/i.test(s)).toBe(false)
  expect(s.toLowerCase().includes('projects')).toBe(false)
})

test('clear script: refused for any folder but ...\\lucelis, unsafe characters or a bad claim name', () => {
  expect(clearScript('C:\\Users\\Test User\\.claude', [])).toBe(null)
  expect(clearScript('C:\\Users\\Test User\\.claude\\projects', [])).toBe(null)
  expect(clearScript('C:\\', [])).toBe(null)
  for (const bad of ['C:\\a%PATH%\\lucelis', 'C:\\a"b\\lucelis', 'C:\\a&b\\lucelis', 'C:\\a^b\\lucelis', 'C:\\a!b\\lucelis', 'C:\\a|b\\lucelis', 'C:\\a>b\\lucelis', 'C:\\a\r\nb\\lucelis']) expect(clearScript(bad, [])).toBe(null)
  expect(clearScript(LU, ['..\\..\\projects'])).toBe(null)
  expect(clearScript(LU, ['five_hour-1 & del x'])).toBe(null)
})

test('Clear Lucelis data asks first; Cancel deletes nothing; Delete runs the script once and says so', async ($, on) => {
  const b = await boot($, on, { claims: ['seven_day-29870000', 'not-a-claim'] })
  const pane = await $.ui.mount({ plugin: 'lucelis', surface: 'desktop', component: 'Pane', requestId: 'lucelis', props: { bodyColumns: 100 } })
  await pane.press({ key: 'tab-settings' })
  expect(await pane.find({ key: 'clear-yes' })).toBe(undefined)
  const cmdRuns = () => b.calls.runs.filter(r => r.includes('cmd.exe'))
  await pane.press({ key: 'clear' })
  expect(await pane.find({ key: 'clear-yes' })).toBeDefined()
  await pane.press({ key: 'clear-no' })
  expect(await pane.find({ key: 'clear-yes' })).toBe(undefined)
  expect(cmdRuns().length).toBe(0)
  await pane.press({ key: 'clear' })
  await pane.press({ key: 'clear-yes' })
  await settle(() => b.calls.toast.some(t => t.includes('History cache deleted')))
  expect(b.calls.toast.some(t => t.includes('History cache deleted'))).toBe(true)
  const runs = cmdRuns()
  expect(runs.length).toBe(1)
  const script = runs[0]
  expect(script).toContain('seven_day-29870000')
  expect(script).not.toContain('not-a-claim')
  expect(await pane.find({ key: 'clear-yes' })).toBe(undefined)
  await pane.unmount()
})

test('Clear Lucelis data: a file that could not be deleted is reported, not hidden', async ($, on) => {
  const b = await boot($, on, { exit: 3 })
  const pane = await $.ui.mount({ plugin: 'lucelis', surface: 'desktop', component: 'Pane', requestId: 'lucelis', props: { bodyColumns: 100 } })
  await pane.press({ key: 'tab-settings' })
  await pane.press({ key: 'clear' })
  await pane.press({ key: 'clear-yes' })
  await settle(() => b.calls.toast.some(t => t.startsWith('Lucelis: ')))
  expect(b.calls.toast.some(t => t.includes('could not be deleted'))).toBe(true)
  await pane.unmount()
})

// ---------------------------------------------------------------- /comp

const BAND = { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 40, bodyColumns: 160, scroll: { offset: 0, bodyRows: 40 }, view: {} }
const ctxView = (percent: number | null) => ({ ctx: percent === null ? null : { percent, tokens: percent * 10_000, window: 1_000_000, left: 0, isNearLimit: false } }) as any
const withComp = (show: 'always' | 'never' | 'threshold', at = 60) => ({ comp: { show, at } }) as any

test('/comp shows always, never, or from its context level (60% by default)', () => {
  expect(compShown(ctxView(10), withComp('always'))).toBe(true)
  expect(compShown(ctxView(null), withComp('always'))).toBe(true)
  expect(compShown(ctxView(99), withComp('never'))).toBe(false)
  expect(compShown(ctxView(59), withComp('threshold'))).toBe(false)
  expect(compShown(ctxView(60), withComp('threshold'))).toBe(true)
  expect(compShown(ctxView(85), withComp('threshold', 90))).toBe(false)
  expect(compShown(ctxView(null), withComp('threshold'))).toBe(false)
  expect(compShown(ctxView(60), {} as any)).toBe(true)
  expect(compShown(ctxView(50), {} as any)).toBe(false)
})

test('/comp: the first press only asks; the second compacts once; the ask lapses on its own', async ($, on) => {
  const b = await boot($, on, { ctx: 70 })
  const band = await $.ui.mount({ plugin: 'lucelis', surface: 'desktop', component: 'AbovePrompt', props: BAND })
  expect((await band.find({ key: 'comp-btn' }))?.props.label).toBe('Compact')
  await band.press({ key: 'comp-btn' })
  expect((await band.find({ key: 'comp-btn' }))?.props.label).toBe('Compact?')
  expect(b.calls.compact.length).toBe(0)
  await b.clock.advance(9_000)
  expect((await band.find({ key: 'comp-btn' }))?.props.label).toBe('Compact')
  await band.press({ key: 'comp-btn' })
  await band.press({ key: 'comp-btn' })
  await settle(() => b.calls.compact.length > 0)
  expect(b.calls.compact.length).toBe(1)
  expect((await band.find({ key: 'comp-btn' }))?.props.label).toBe('Compact')
  await band.unmount()
})

test('/comp is hidden under its level', async ($, on) => {
  const b = await boot($, on, { ctx: 30 })
  const band = await $.ui.mount({ plugin: 'lucelis', surface: 'desktop', component: 'AbovePrompt', props: BAND })
  expect(await band.find({ key: 'comp' })).toBe(undefined)
  await band.unmount()
  expect(b.calls.compact.length).toBe(0)
})

test('/comp while Claude works is drawn dimmed but cannot be pressed', async ($, on) => {
  await boot($, on, { ctx: 70 })
  const band = await $.ui.mount({ plugin: 'lucelis', surface: 'desktop', component: 'AbovePrompt', props: { ...BAND, isWorking: true } })
  expect(await band.find({ key: 'comp-btn' })).toBe(undefined)
  expect(JSON.stringify(await band.find({ key: 'comp' }) ?? await band.find({}))).toContain('Compact')
  await band.unmount()
})

test('/comp set to Never never shows, even with a full context', async ($, on) => {
  await boot($, on, { ctx: 95, store: { settings: { comp: { show: 'never', at: 60 } } } })
  const band = await $.ui.mount({ plugin: 'lucelis', surface: 'desktop', component: 'AbovePrompt', props: BAND })
  expect(await band.find({ key: 'comp' })).toBe(undefined)
  await band.unmount()
})

test('/comp: a refused compact says so in plain words', async ($, on) => {
  const b = await boot($, on, { ctx: 70, compact: () => { throw new Error('a turn is running') } })
  const band = await $.ui.mount({ plugin: 'lucelis', surface: 'desktop', component: 'AbovePrompt', props: BAND })
  await band.press({ key: 'comp-btn' })
  await band.press({ key: 'comp-btn' })
  await settle(() => b.calls.toast.some(t => t.includes('Compact could not run')))
  expect(b.calls.toast.some(t => t.includes('Compact could not run'))).toBe(true)
  await band.unmount()
})

test('Settings: Compact button choice and its level; the level shows only for From a level', async ($, on) => {
  await boot($, on, { ctx: 70 })
  const pane = await $.ui.mount({ plugin: 'lucelis', surface: 'desktop', component: 'Pane', requestId: 'lucelis', props: { bodyColumns: 100 } })
  await pane.press({ key: 'tab-settings' })
  expect((await pane.find({ key: 'cp-threshold' }))?.props.variant).toBe('primary')
  expect((await pane.find({ key: 'cp-at-60' }))?.props.variant).toBe('primary')
  await pane.press({ key: 'cp-at-80' })
  expect((await pane.find({ key: 'cp-at-80' }))?.props.variant).toBe('primary')
  await pane.press({ key: 'cp-always' })
  expect(await pane.find({ key: 'cp-at-80' })).toBe(undefined)
  await pane.unmount()
})

/** The message Claude Code 2.1.330 gives for $.session.compact in the desktop app (an SDK session). */
const HEADLESS = 'lucelis: $.session.compact: not available in a headless (-p / SDK) session yet: compaction here runs inside a turn (a /compact prompt); catch it and carry on'

test('Compact in the desktop app (headless): runs the /compact command, once', async () => {
  const sent: string[] = []
  await runCompact(async () => { throw new Error(HEADLESS) }, async t => { sent.push(t) })
  expect(sent).toEqual(['compact'])
})

test('Compact in the terminal: the engine call alone, no command; any other failure is passed on', async () => {
  const sent: string[] = []
  expect(await runCompact(async () => ({ skip: undefined }), async t => { sent.push(t) })).toEqual({ skip: undefined })
  expect(sent).toEqual([])
  let thrown = ''
  try { await runCompact(async () => { throw new Error('a turn is running') }, async t => { sent.push(t) }) } catch (e) { thrown = String((e as Error).message) }
  expect(thrown).toBe('a turn is running')
  expect(sent).toEqual([])
})

// ---------------------------------------------------------------- Task Progress (1.3.0) hooks

const TASK_ON = { settings: { task: { on: true, agents: true, names: true } } }
const PLAN = 'mcp__ccd_turn__update_plan'
const plan = (...s: [string, string][]) => ({ tool: PLAN, items: s.map(([content, status]) => ({ content, status })), scope: 'continuation' })
const engineAnswers = (on: any, seen: string[]) => on('tool.call', (_: any, e: any) => { seen.push(String(e.tool)); return { result: `ran ${e.tool}` } })

test('Task Progress: the app\'s task list and the tools used show above the bar; a step opens its actions', async ($, on) => {
  const seen: string[] = []
  engineAnswers(on, seen)
  await boot($, on, { store: TASK_ON })
  const r = await $.tool.call(plan(['Read the code', 'in_progress'], ['Change it', 'pending']) as any)
  expect(JSON.stringify(r)).toContain(`ran ${PLAN}`)
  await $.tool.call({ tool: 'Read', file_path: 'D:/W/bar.tsx' } as any)
  expect(seen).toEqual([PLAN, 'Read'])
  const band = await $.ui.mount({ plugin: 'lucelis', surface: 'desktop', component: 'AbovePrompt', props: BAND })
  expect(await band.find({ key: 'tp-track' })).not.toBe(undefined)
  expect(JSON.stringify(await band.find({ key: 'tp-track' }))).toContain('Read the code')
  await band.press({ key: 'tp-list' })
  await band.press({ key: 'tp-li-0' })
  expect(JSON.stringify(await band.find({ key: 'tp-details' }))).toContain('Read bar.tsx')
  await band.press({ key: 'dt-close' })
  expect(await band.find({ key: 'tp-details' })).toBe(undefined)
  await band.unmount()
})

test('Task Progress: Kind only hides file names', async ($, on) => {
  engineAnswers(on, [])
  await boot($, on, { store: { settings: { task: { on: true, agents: true, names: false } } } })
  await $.tool.call(plan(['Read the code', 'in_progress']) as any)
  await $.tool.call({ tool: 'Edit', file_path: 'D:/W/secret.ts', old_string: 'a', new_string: 'b' } as any)
  const band = await $.ui.mount({ plugin: 'lucelis', surface: 'desktop', component: 'AbovePrompt', props: BAND })
  await band.press({ key: 'tp-list' })
  await band.press({ key: 'tp-li-0' })
  const d = JSON.stringify(await band.find({ key: 'tp-details' }))
  expect(d).toContain('Edited a file')
  expect(d).not.toContain('secret.ts')
  await band.unmount()
})

test('Task Progress is off by default, and desktop-only: nothing is drawn', async ($, on) => {
  engineAnswers(on, [])
  await boot($, on)
  await $.tool.call(plan(['Read the code', 'in_progress']) as any)
  const band = await $.ui.mount({ plugin: 'lucelis', surface: 'desktop', component: 'AbovePrompt', props: BAND })
  expect(await band.find({ key: 'tp-track' })).toBe(undefined)
  await band.unmount()
})

test('Task Progress is not drawn in the terminal', async ($, on) => {
  engineAnswers(on, [])
  await boot($, on, { store: TASK_ON })
  await $.tool.call(plan(['Read the code', 'in_progress']) as any)
  const band = await $.ui.mount({ plugin: 'lucelis', surface: 'terminal', component: 'AbovePrompt', props: BAND })
  expect(await band.find({ key: 'tp-track' })).toBe(undefined)
  await band.unmount()
})

test('Task Progress never changes a call: odd input passes through and the line hides', async ($, on) => {
  const seen: string[] = []
  engineAnswers(on, seen)
  await boot($, on, { store: TASK_ON })
  await $.tool.call(plan(['Read the code', 'in_progress']) as any)
  const r = await $.tool.call({ tool: PLAN, items: 'not a list', advance: 'x' } as any)
  expect(JSON.stringify(r)).toContain(`ran ${PLAN}`)
  expect(seen.length).toBe(2)
  const band = await $.ui.mount({ plugin: 'lucelis', surface: 'desktop', component: 'AbovePrompt', props: BAND })
  expect(await band.find({ key: 'tp-track' })).toBe(undefined)
  await band.unmount()
})

test('Task Progress: Steps opens the step list above the strip; a row opens its actions', async ($, on) => {
  engineAnswers(on, [])
  await boot($, on, { store: TASK_ON })
  await $.tool.call(plan(['Read the code', 'in_progress'], ['Change it', 'pending']) as any)
  await $.tool.call({ tool: 'Grep', pattern: 'compShown' } as any)
  const band = await $.ui.mount({ plugin: 'lucelis', surface: 'desktop', component: 'AbovePrompt', props: BAND })
  expect(await band.find({ key: 'tp-list' })).not.toBe(undefined)
  expect(JSON.stringify(await band.find({ key: 'tp-track' }))).toContain('Read the code')
  await band.press({ key: 'tp-list' })
  expect(JSON.stringify(await band.find({ key: 'tp-li-1' }))).toContain('Change it')
  await band.press({ key: 'tp-li-0' })
  expect(JSON.stringify(await band.find({ key: 'tp-details' }))).toContain('compShown')
  await band.unmount()
})

test('Task Progress: the pill opens the current step; the count can read as a percentage', async ($, on) => {
  engineAnswers(on, [])
  await boot($, on, { store: { settings: { task: { on: true, agents: true, names: true, count: 'percent' } } } })
  await $.tool.call(plan(['Read the code', 'completed'], ['Run the tests', 'in_progress']) as any)
  await $.tool.call({ tool: 'Bash', command: 'bash Tools/cli/t.sh test' } as any)
  const band = await $.ui.mount({ plugin: 'lucelis', surface: 'desktop', component: 'AbovePrompt', props: BAND })
  expect(JSON.stringify(await band.find({ key: 'tp-track' }))).toContain('Testing')
  expect(JSON.stringify(await band.find({ key: 'tp-list' }))).toContain('50%')
  await band.press({ key: 'tp-pill' })
  expect(JSON.stringify(await band.find({ key: 'tp-details' }))).toContain('t.sh test')
  await band.unmount()
})

test('Task Progress: details opened from the pill follow the current step as the task moves on', async ($, on) => {
  engineAnswers(on, [])
  await boot($, on, { store: TASK_ON })
  await $.tool.call(plan(['Read the code', 'in_progress'], ['Run the tests', 'pending']) as any)
  const band = await $.ui.mount({ plugin: 'lucelis', surface: 'desktop', component: 'AbovePrompt', props: BAND })
  await band.press({ key: 'tp-pill' })
  expect(JSON.stringify(await band.find({ key: 'tp-details' }))).toContain('Read the code')
  await $.tool.call({ tool: PLAN, advance: true } as any)
  const d = JSON.stringify(await band.find({ key: 'tp-details' }))
  expect(d).toContain('Run the tests')
  expect(d).not.toContain('Read the code')
  await band.press({ key: 'tp-pill' })
  expect(await band.find({ key: 'tp-details' })).toBe(undefined)
  await band.press({ key: 'tp-list' })
  await band.press({ key: 'tp-li-0' })
  await $.tool.call({ tool: PLAN, advance: true } as any)
  expect(JSON.stringify(await band.find({ key: 'tp-details' }))).toContain('Read the code')
  await band.unmount()
})

// ---------------------------------------------------------------- context against the auto-compact window

test('CTX is measured against the auto-compact window and names it: "CTX 75% (400K)"', async ($, on) => {
  await boot($, on, { ctx: 30, limit: 400_000 }) // 300K used of a 1M model window, auto-compact at 400K
  const band = await $.ui.mount({ plugin: 'lucelis', surface: 'desktop', component: 'AbovePrompt', props: BAND })
  const s = JSON.stringify(await band.find({}))
  expect(s).toContain('75%')
  expect(s).toContain('(400K)')
  expect(s).not.toContain('30%')
  // 75% is past the Compact button's default level (60%), measured the same way.
  expect(await band.find({ key: 'comp-btn' })).not.toBe(undefined)
  await band.unmount()
})

test('CTX with auto-compact off or unknown: the model window, named too', async ($, on) => {
  await boot($, on, { ctx: 30 })
  const band = await $.ui.mount({ plugin: 'lucelis', surface: 'desktop', component: 'AbovePrompt', props: BAND })
  const s = JSON.stringify(await band.find({}))
  expect(s).toContain('30%')
  expect(s).toContain('(1M)')
  await band.unmount()
})

test('after a compaction CTX is left out until the next reply; one by a subagent or a precompute changes nothing', async ($, on) => {
  const b = await boot($, on, { ctx: 70, limit: 1_000_000, compact: () => ({ messages: [{ role: 'user', text: 'Summary of the conversation so far.', toolUses: [] }] }) })
  const band = await $.ui.mount({ plugin: 'lucelis', surface: 'desktop', component: 'AbovePrompt', props: BAND })
  expect(JSON.stringify(await band.find({}))).toContain('CTX ')
  const messages = [{ role: 'user', text: 'Hello', toolUses: [] }]
  // A subagent's own compaction and a precompute leave the main figure alone.
  await $.session.compact({ trigger: 'auto', agentId: 'a1', messages } as any).catch(() => undefined)
  await $.session.compact({ trigger: 'precompute', messages } as any).catch(() => undefined)
  expect(JSON.stringify(await band.find({}))).toContain('CTX ')
  // The person's /compact (or auto-compact) of the main conversation: left out until the next reply.
  await $.session.compact({ trigger: 'manual', messages } as any)
  await settle(() => false) // let the redraw land
  expect(b.calls.compact.length).toBeGreaterThan(0)
  expect(JSON.stringify(await band.find({}))).not.toContain('CTX ')
  await band.unmount()
})
