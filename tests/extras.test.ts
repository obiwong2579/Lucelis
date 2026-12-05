// 1.1.0 extras: what's new after an update, "last seen" figures, the tight bar, the format guard.

import { expect, mock, test } from 'claude-code/testing'

import { FORMAT_NOTE, emptyAgg, formatSuspect, ingest } from '../hooks/agg'
import type { Part } from '../hooks/bar'
import { barLayout, compactParts } from '../hooks/bar'
import { envelope } from '../hooks/core'
import { GOOD, MUTED, RED } from '../hooks/fmt'
import type { View } from '../hooks/model'
import { view } from '../hooks/model'
import { whatsNew } from '../hooks/update'
import { exportName, field, safeText, toCsv } from '../hooks/csv'
import { makeResolver } from '../hooks/agg'
import { FORMAT_CHANGE } from './fixtures/format-change'

const NOW = Date.parse('2026-11-11T10:00:00Z')
const H5 = (used: number, resetsAt = '2026-11-11T12:30:00Z') => ({ kind: 'five_hour', percentUsed: used, resetsAt })
const D7 = (used: number, resetsAt = '2026-11-14T08:00:00Z') => ({ kind: 'seven_day', percentUsed: used, resetsAt })

const CHANGELOG = '# Changelog\n\n## 1.1.0 — 2026-11-11\n\n- **Low-quota warning.** Text.\n- **Logo states.** Text.\n- **This week** on the Overview tab.\n\n## 1.0.2 — 2026-11-10\n\n- **Old.** Text.\n'

/** `storeFail`: how the next store writes of a key fail ('sync' throws, 'async' rejects), one entry per write. */
type Opts = { fetch?: (url: string) => unknown; store?: Record<string, unknown>; rateLimits?: unknown[]; version?: string; history?: boolean; agg?: ReturnType<typeof emptyAgg>; storeFail?: Record<string, ('sync' | 'async')[]> }

const histAgg = () => {
  const a = emptyAgg()
  a.today = '2026-11-11'; a.tz = 0; a.built = NOW
  a.sess.s1 = { first: NOW - 3600e3, last: NOW, act: 0, lastTs: NOW, resp: 3, side: 0, prompts: 1, in: 1, out: 1, cw: 1, cr: 1, comp: 0, lastComp: 0, model: 'claude-opus-5-5', cur: 0, lu: [0, 0, 0, 0], ring: [], cwd: 'F:\\W\\Atlas', root: 'F:\\W\\Atlas' }
  a.rows['s1\t2026-11-11\tF:\\W\\Atlas\tclaude-opus-5-5'] = [3000, 1000, 1000, 1000, 0, 3, 0]
  return a
}

const boot = async ($: any, on: any, o: Opts = {}) => {
  const db: Record<string, unknown> = { ...(o.store ?? {}) }
  const calls = { toast: [] as string[], notify: [] as any[], copied: [] as string[], db, writes: {} as Record<string, number> }
  const clock = mock.clock(on, { now: NOW })
  on('store.get', (_: any, e: any) => ({ value: db[e.key] }))
  on('store.set', (_: any, e: any) => {
    calls.writes[e.key] = (calls.writes[e.key] ?? 0) + 1
    const f = o.storeFail?.[e.key]?.shift()
    if (f === 'sync') throw new Error('store locked')
    if (f === 'async') return Promise.reject(new Error('store locked'))
    db[e.key] = JSON.parse(JSON.stringify(e.value)); return { value: undefined }
  })
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('session.usage', () => ({ value: { startedAt: NOW - 60e3, context: { window: 1_000_000, tokens: 0, percent: 0 }, rateLimits: o.rateLimits ?? [] } }))
  on('session.id', () => ({ value: 's1' }))
  on('session.model', () => ({ value: 'claude-opus-5-5' }))
  on('session.repo', () => ({ value: null }))
  on('command.register', (_: any, e: any) => ({ value: { command: e.name } }))
  on('env.get', () => ({ value: undefined }))
  const hist = o.history || o.agg ? envelope(o.agg ?? histAgg(), 1) : ''
  on('fs.exists', (_: any, e: any) => ({ value: !!hist && String(e.path).endsWith('cache-a.json') }))
  on('fs.read', (_: any, e: any) => {
    const p = String(e.path)
    return { value: p.endsWith('plugin.json') ? JSON.stringify({ version: o.version ?? '1.1.0' }) : p.endsWith('CHANGELOG.md') ? CHANGELOG : hist }
  })
  on('fs.write', () => ({ value: undefined }))
  on('fs.stat', () => ({ value: { kind: 'file', size: hist.length || 2, mtimeMs: 1, isLink: false } }))
  on('fs.list', () => ({ value: [] }))
  on('process.run', () => ({ value: { exitCode: 0, stdout: 'N\t2026-11-11\t0\n', stderr: '', isStdoutTruncated: false } }))
  on('ui.toast', (_: any, e: any) => { calls.toast.push(e.text); return { value: undefined } })
  on('ui.notify', (_: any, e: any) => { calls.notify.push(e); return { value: { isSent: true, channel: 'client' } } })
  on('ui.copy', (_: any, e: any) => { calls.copied.push(e.text); return { value: { isCopied: true } } })
  if (o.fetch) on('http.fetch', (_: any, e: any) => o.fetch!(String(e.url)))
  on('session.measure', (_: any, e: any) => ({ changed: e.changed }))
  on('classic.SessionStart', () => ({}))
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: 'F:\\W\\Atlas' })
  await clock.advance(10)
  const measure = async (...rateLimits: unknown[]) => {
    await $.session.measure({ context: { window: 1_000_000, tokens: 1000, percent: 0 }, rateLimits, changed: ['rateLimits'] })
    await clock.advance(1500)
  }
  return { calls, clock, measure }
}

const BAND = { hasSurvey: false, isWorking: false, maxRows: 40, bodyColumns: 160, scroll: { offset: 0, bodyRows: 40 }, view: {} }
const bandText = async ($: any) => {
  const band = await $.ui.mount({ plugin: 'lucelis', surface: 'desktop', component: 'AbovePrompt', props: BAND })
  const s = JSON.stringify(await band.find({ key: 'bar' }) ?? await band.find({}))
  await band.unmount()
  return s
}

// ---------------------------------------------------------------- what's new

test("what's new: the summary is the version's bold leads, cut to fit", async () => {
  expect(whatsNew(CHANGELOG, '1.1.0')).toBe('Low-quota warning, Logo states, This week')
  expect(whatsNew(CHANGELOG, '1.0.2')).toBe('Old')
  expect(whatsNew(CHANGELOG, '2.0.0')).toBe('')
  expect(whatsNew(CHANGELOG, '1.1.0', 30).endsWith('…')).toBe(true)
  expect(whatsNew(CHANGELOG, '1.1.0', 30).length <= 30).toBe(true)
})

test("what's new: first install is silent; an update shows one quiet line on Overview, never a pop-up", async ($, on) => {
  // First install: nothing recorded yet -> record the version, show nothing.
  const first = await boot($, on, { history: true })
  expect(first.calls.db.seenVersion).toBe('1.1.0')
  let pane = await $.ui.mount({ plugin: 'lucelis', surface: 'desktop', component: 'Pane', requestId: 'lucelis', props: { bodyColumns: 100 } })
  expect(await pane.find({ key: 'news' })).toBe(undefined)
  await pane.unmount()
  expect(first.calls.toast.length + first.calls.notify.length).toBe(0)
})

test("what's new: after an update, Full notes copies the link and Dismiss hides the line", async ($, on) => {
  const b = await boot($, on, { history: true, store: { seenVersion: '1.0.2' } })
  expect(b.calls.db.seenVersion).toBe('1.1.0') // recorded at once: the next session shows nothing
  const pane = await $.ui.mount({ plugin: 'lucelis', surface: 'desktop', component: 'Pane', requestId: 'lucelis', props: { bodyColumns: 100 } })
  // In About Lucelis at the bottom of Overview, not at the top.
  expect(JSON.stringify(await pane.find({ key: 'news-b' }))).toContain('New in 1.1.0')
  const line = JSON.stringify(await pane.find({ key: 'news' }))
  expect(line).toContain('Low-quota warning, Logo states, This week.')
  await pane.press({ key: 'news-notes' })
  expect(b.calls.copied).toEqual(['https://github.com/obiwong2579/Lucelis/blob/main/CHANGELOG.md'])
  expect(JSON.stringify(await pane.find({ key: 'news' }))).toContain('Link copied')
  await pane.press({ key: 'news-x' })
  expect(await pane.find({ key: 'news' })).toBe(undefined)
  expect(b.calls.toast.length + b.calls.notify.length).toBe(0)
  await pane.unmount()
})

// ---------------------------------------------------------------- last seen

test('last seen: a new session shows the kept figures dimmed and marked, never warns from them, and drops them for live ones', async ($, on) => {
  const b = await boot($, on, { store: { lastSeen: [H5(80), D7(40)] } })
  let s = await bandText($)
  expect(s).toContain('last seen')
  expect(s).toContain('20%')
  expect(s).not.toContain(RED) // 20% left is under the level, but a kept figure is never coloured
  expect(s).not.toContain('quota low')
  expect(b.calls.toast.length).toBe(0)
  await b.measure(H5(50), D7(40))
  s = await bandText($)
  expect(s).not.toContain('last seen')
  expect(s).toContain('50%')
})

test('last seen: once the kept window has reset, nothing is shown', async ($, on) => {
  await boot($, on, { store: { lastSeen: [H5(80, '2026-11-11T09:00:00Z')] } })
  const s = await bandText($)
  expect(s).not.toContain('last seen')
  expect(s).toContain('waiting for the first reply')
})

test('last seen: kept only when a whole-number figure or a window changes', async ($, on) => {
  const b = await boot($, on)
  const orig = b.calls.db
  await b.measure(H5(50.2), D7(40))
  expect((orig.lastSeen as any[]).map(w => w.kind)).toEqual(['five_hour', 'seven_day'])
  const first = JSON.stringify(orig.lastSeen)
  await b.measure(H5(50.4), D7(40)) // still 50% left: not written again
  expect(JSON.stringify(orig.lastSeen)).toBe(first)
  await b.measure(H5(52), D7(40))
  expect(JSON.stringify(orig.lastSeen)).not.toBe(first)
  // A new window with the same figure is a change too.
  const before = b.calls.writes.lastSeen
  await b.measure(H5(52, '2026-11-11T17:30:00Z'), D7(40))
  expect(b.calls.writes.lastSeen).toBe(before + 1)
})

for (const how of ['sync', 'async'] as const) {
  test(`last seen: a failed write (${how === 'sync' ? 'thrown' : 'rejected'}) is tried again with the next report, then not repeated`, async ($, on) => {
    const b = await boot($, on, { storeFail: { lastSeen: [how] } })
    await b.measure(H5(50), D7(40)) // write fails
    expect(b.calls.db.lastSeen).toBe(undefined)
    await b.measure(H5(50.3), D7(40)) // same whole numbers: retried, now succeeds
    expect((b.calls.db.lastSeen as any[]).length).toBe(2)
    const n = b.calls.writes.lastSeen
    await b.measure(H5(50.4), D7(40)) // stored and unchanged: no write
    expect(b.calls.writes.lastSeen).toBe(n)
  })
}

test('last seen: never written from saved figures; expired and malformed saved figures are ignored', async ($, on) => {
  const b = await boot($, on, { store: { lastSeen: [H5(80), { kind: 'seven_day', percentUsed: 'x', resetsAt: '2026-11-14T08:00:00Z' }, { kind: 'five_hour', percentUsed: 10 }, null] } })
  const s = await bandText($)
  expect(s).toContain('20%') // the one valid saved figure
  expect(s).not.toContain('7D') // malformed ones dropped
  expect(b.calls.writes.lastSeen ?? 0).toBe(0) // showing saved figures writes nothing
})

// ---------------------------------------------------------------- tight bar

const VIEW = {
  quotas: [{ kind: 'five_hour', left: 76, resetIn: 2 * 3600e3 }, { kind: 'seven_day', left: 22, resetIn: 3 * 86400e3 }],
  cache: { mode: 'warm', idleMs: 60_000, minsLeft: 4, resend: 1, cached: 1, reusable: 1, lastTurnHit: 1, sessionHit: 1 },
  ctx: { percent: 41, tokens: 410_000, window: 1_000_000, left: 590_000, isNearLimit: false },
  session: { project: { key: 'p', name: 'Workspace', source: 'root' }, model: 'claude-opus-5-5', elapsedMs: 3600e3, tokens: 100_000 },
} as unknown as View
const ST = { mode: 'normal', wrap: false, logo: true, show: { h5: true, d7: true, cache: true, ctx: true, resets: true, today: false, session: true, elapsed: false, trend: false, project: true, model: false }, warn: { h5: 30, d7: 30, toast: false, notify: false, back: false } } as any
test('context view: the auto-compact window when set, else the model window', () => {
  const base = { now: 0, windows: [], cache: null, turn: null, model: null, sid: null, cwd: null, startedAt: null, aliases: [], agg: null } as any
  const lim = view({ ...base, ctx: { tokens: 370_000, window: 1_000_000, percent: 37 }, ctxLimit: 400_000 }).ctx!
  expect(lim.percent).toBe(93)
  expect(lim.window).toBe(400_000)
  expect(lim.left).toBe(30_000)
  expect(lim.isNearLimit).toBe(true)
  expect(lim.isLimit).toBe(true)
  const full = view({ ...base, ctx: { tokens: 370_000, window: 1_000_000, percent: 37 }, ctxLimit: null }).ctx!
  expect(full.percent).toBe(37)
  expect(full.window).toBe(1_000_000)
  expect(full.isLimit).toBe(false)
  // Past the window (compaction about to run): never over 100%.
  expect(view({ ...base, ctx: { tokens: 420_000, window: 1_000_000, percent: 42 }, ctxLimit: 400_000 }).ctx!.percent).toBe(100)
})

test('bar: "CTX 41% (1M)" in full, "CTX 41%" when shorter', () => {
  const L = barLayout(VIEW, ST, 200)
  expect(text(L)).toContain('CTX 41% (1M)')
  const ctxPart = compactParts(VIEW, ST).find(p => p.key === 'ctx')!
  expect(ctxPart.forms.map(f => f.map(s => s[0]).join(''))).toEqual(['CTX 41% (1M)', 'CTX 41%'])
})

const text = (L: ReturnType<typeof barLayout>) => L.rows[0].map((p, i) => (i && !p.after ? (L.tier ? ' ' : ' │ ') : '') + p.segs.map(s => s[0]).join('')).join('')
const colourOf = (L: ReturnType<typeof barLayout>, key: string) => L.rows[0].find(p => p.key === key)?.segs[1][1]

test('tight bar: shorter forms before anything is dropped; 5H and 7D never drop; colours unchanged', async () => {
  const seen = new Map<number, string>()
  let last = 0
  for (let cols = 140; cols >= 20; cols--) {
    const L = barLayout(VIEW, ST, cols)
    // Only ever tighter as the window narrows, within each button size (below 56 columns the
    // More / Details buttons become glyphs and give room back).
    if (cols === 55) last = 0
    expect(L.tier >= last).toBe(true)
    last = L.tier
    const keys = L.rows[0].map(p => p.key)
    expect(keys.includes('five_hour') && keys.includes('seven_day')).toBe(true)
    // Usage items are kept until the one-letter row: nothing is dropped while a tighter form is left.
    if (L.tier < 2) expect(['cache', 'ctx'].every(k => keys.includes(k))).toBe(true)
    expect(colourOf(L, 'five_hour')).toBe(GOOD)
    expect(colourOf(L, 'seven_day')).toBe(RED) // 22% left, at or under 30
    if (!seen.has(L.tier)) seen.set(L.tier, text(L))
  }
  expect(seen.get(0)).toContain('5H 76% · 2h00m │ 7D 22%')
  expect(seen.get(1)).toContain('5H 76 7D 22 WARM CTX 41')
  expect(seen.get(2)).toContain('5H 76 7D 22 W C 41')
})

test('tight bar: a wide window is unchanged, and reset times stay in More when tight', async () => {
  const wide = barLayout(VIEW, ST, 160)
  expect(wide.tier).toBe(0)
  expect(text(wide)).toContain('│')
  const tight = barLayout(VIEW, ST, 40)
  expect(tight.tier > 0).toBe(true)
  expect(tight.state.resets).toBe('width')
  expect(tight.state.h5).toBe('shown')
})

test('tight bar: a "last seen" figure keeps its mark when tight', async () => {
  const v = { ...VIEW, quotas: VIEW.quotas.map(q => ({ ...q, stale: true })) } as unknown as View
  const parts: Part[] = compactParts(v, ST)
  expect(parts.find(p => p.key === 'five_hour')!.forms[0][1][1]).toBe(MUTED)
  const L = barLayout(v, ST, 40)
  expect(text(L)).toContain('(last)')
})

// ---------------------------------------------------------------- format guard

test('format guard: the real extractor reports changed-format replies; the pane says so plainly', async () => {
  const a = emptyAgg()
  ingest(a, FORMAT_CHANGE.out, FORMAT_CHANGE.files.map(f => ({ ...f })))
  expect(a.sess.S1.resp).toBe(FORMAT_CHANGE.expect.responses)
  expect(a.shape).toBe(FORMAT_CHANGE.expect.shape)
  expect(a.parseErrors).toBe(0)
  expect(formatSuspect(a)).toBe(true)
  // A few odd records among many good ones is not a format change.
  const ok = histAgg(); ok.shape = 9
  expect(formatSuspect(ok)).toBe(false)
  ok.shape = 12; ok.sess.s1.resp = 1000
  expect(formatSuspect(ok)).toBe(false)
})

test('format guard: a note in the pane footer, not a pop-up', async ($, on) => {
  const a = histAgg(); a.shape = 40
  const b = await boot($, on, { agg: a })
  const pane = await $.ui.mount({ plugin: 'lucelis', surface: 'desktop', component: 'Pane', requestId: 'lucelis', props: { bodyColumns: 100 } })
  expect(JSON.stringify(await pane.find({ key: 'format' }))).toContain(FORMAT_NOTE)
  await pane.press({ key: 'tab-models' })
  expect(JSON.stringify(await pane.find({ key: 'format' }))).toContain(FORMAT_NOTE)
  expect(b.calls.toast.length + b.calls.notify.length).toBe(0)
  await pane.unmount()
})

// ---------------------------------------------------------------- pane layout (1.1.0)

test('Settings: groups in order, each warning is one choice per quota, updates live in About Lucelis', async ($, on) => {
  const b = await boot($, on, { history: true })
  const pane = await $.ui.mount({ plugin: 'lucelis', surface: 'desktop', component: 'Pane', requestId: 'lucelis', props: { bodyColumns: 100 } })
  // Overview: the period choice sits under the OVERVIEW heading; About Lucelis comes last.
  const ov = JSON.stringify(await pane.find({ key: 'h-ov' }))
  expect(ov).toContain('p-7d')
  expect(await pane.find({ key: 'h-ab' })).toBeDefined()
  expect(await pane.find({ key: 'check' })).toBeDefined()
  expect(JSON.stringify(await pane.find({ key: 'ab-p' }))).not.toContain('obiwong2579')
  await pane.press({ key: 'tab-settings' })
  const all = JSON.stringify(await pane.find({}))
  const order = ['APPEARANCE', 'COMPACT BAR ITEMS', 'LOW-QUOTA WARNING', 'DASHBOARD', 'PROJECT NAMES', 'HISTORY DATA'].map(t => all.indexOf(t))
  expect(order.every(i => i >= 0)).toBe(true)
  expect([...order].sort((x, y) => x - y)).toEqual(order)
  expect(await pane.find({ key: 'check' })).toBe(undefined) // not in Settings any more
  // How to be told: pop-up and Windows notification, both off by default; Quota is back only with notifications on.
  expect((await pane.find({ key: 'wt-off' }))?.props.variant).toBe('primary')
  expect((await pane.find({ key: 'wf-off' }))?.props.variant).toBe('primary')
  expect(await pane.find({ key: 'wb-on' })).toBe(undefined)
  expect(all.indexOf('How to tell you') > all.indexOf('LOW-QUOTA WARNING') && all.indexOf('How to tell you') < all.indexOf('DASHBOARD')).toBe(true)
  expect(all.includes('obiwong2579')).toBe(false)
  // 5H off: the choice is saved as 0, and the other quota keeps its level.
  await pane.press({ key: 'wn-h5-0' })
  for (let i = 0; i < 30 && (b.calls.db.settings as any)?.warn?.h5 !== 0; i++) await new Promise(r => setTimeout(r, 10))
  expect((b.calls.db.settings as any).warn).toEqual({ h5: 0, d7: 30, toast: false, notify: false, back: false })
  await pane.press({ key: 'wf-on' })
  expect(await pane.find({ key: 'wb-on' })).toBeDefined()
  expect((await pane.find({ key: 'wn-h5-0' }))?.props.variant).toBe('primary')
  // Detected projects are folded away until asked for.
  expect(await pane.find({ key: 'dp-F:\\W\\Atlas' })).toBe(undefined)
  await pane.press({ key: 'dp-toggle' })
  expect(JSON.stringify(await pane.find({}))).toContain('named from ')
  await pane.unmount()
})

test('Settings descriptions: a hover card behind an ⓘ in the desktop app, a plain line in the terminal', async ($, on) => {
  await boot($, on, { history: true })
  const WHAT = 'Turns the whole Lucelis bar above the prompt on or off.'
  const desk = await $.ui.mount({ plugin: 'lucelis', surface: 'desktop', component: 'Pane', requestId: 'lucelis', props: { bodyColumns: 100 } })
  await desk.press({ key: 'tab-settings' })
  const title = JSON.stringify(await desk.find({ key: 'i-st1' }))
  // The ⓘ alone is the hover area (the title is not); inside it an unkeyed card, hidden until the pointer is on the ⓘ.
  expect(await desk.find({ key: 'st1-t' })).toBe(undefined)
  expect(title).toContain('ⓘ')
  expect(title).toContain(WHAT)
  expect(title).toContain('"display":"none"')
  expect(title).toContain('"hover":{"display":"flex"}')
  expect(title).toContain('"position":"absolute"')
  expect(await desk.find({ text: WHAT })).toBeDefined()
  // The other tabs: unclear figures carry an ⓘ, and their long notes move behind it.
  await desk.press({ key: 'tab-overview' })
  expect(JSON.stringify(await desk.find({ key: 'i-ov-t' }))).toContain('Uncached input + cache writes + output')
  await desk.press({ key: 'tab-models' })
  expect(JSON.stringify(await desk.find({ key: 'h-mc' }))).toContain('"key":"i-h-mc"')
  expect(await desk.find({ text: /^From cache = cache reads/ })).toBe(undefined)
  await desk.unmount()
  const term = await $.ui.mount({ plugin: 'lucelis', surface: 'terminal', component: 'Pane', requestId: 'lucelis', props: { bodyColumns: 100 } })
  await term.press({ key: 'tab-settings' })
  expect(JSON.stringify(await term.find({ key: 'st1-r' }))).not.toContain('ⓘ')
  expect(await term.find({ text: WHAT })).toBeDefined()
  await term.press({ key: 'tab-models' })
  expect(JSON.stringify(await term.find({ key: 'h-mc' }))).not.toContain('i-h-mc')
  expect(await term.find({ text: /^From cache = cache reads/ })).toBeDefined()
  await term.unmount()
})

// ---------------------------------------------------------------- CSV safety (1.1.0 hardening)

test('CSV: text that a spreadsheet would run as a formula opens as text; names and numbers otherwise untouched', async () => {
  for (const bad of ['=SUM(A1:A9)', '+1+2', '-2+3', '@SUM(1)', ' =x', '  +x', '\t=x', '\r=x', '\n=x', '\u00a0=x', '\u3000=x', '＝x', '＋x', '－x', '＠x', '\t', '\u0000=x'])
    expect(safeText(bad)).toBe(`'${bad}`)
  for (const ok of ['Atlas', 'Café 東京 🚀', '', 'a=b', 'x-1', 'claude-opus-5-5', "'quoted"]) expect(safeText(ok)).toBe(ok)
  expect(field(-5)).toBe('-5') // numbers are never prefixed
  expect(field('=1,2')).toBe(`"'=1,2"`) // made safe first, then quoted
  expect(field('-a"b')).toBe(`"'-a""b"`)
  expect(field('=x\r\ny')).toBe(`"'=x\r\ny"`)
})

test('CSV: grouping, totals, sessions, date bounds, quoting, Unicode and column order', async () => {
  const a = emptyAgg()
  const t = { p: 'X\\s.jsonl', o: 0, owner: 's1' }
  const at = (d: string) => Date.parse(`${d}T09:00:00Z`)
  const A = (sid: string, id: string, day: string, model: string, cwd: string, i: number, o: number, w: number, r: number) =>
    ['A', sid, id, at(day), day, 9, model, i, o, w, r, cwd, 0].join('\t')
  ingest(a, [
    'N\t2026-11-11\t0',
    A('s1', 'm1', '2026-11-09', 'claude-opus-5-5', 'F:\\W\\Atlas', 10, 20, 30, 40),
    A('s1', 'm2', '2026-11-09', 'claude-opus-5-5', 'F:\\W\\Atlas', 1, 2, 3, 4),
    A('s1', 'm3', '2026-11-10', 'claude-opus-5-5', 'F:\\W\\Atlas', 5, 5, 5, 5), // same session, next day
    A('s1', 'm4', '2026-11-10', 'claude-haiku-5-5', 'F:\\W\\Atlas', 1, 1, 1, 1), // same session, other model
    A('s2', 'm5', '2026-11-10', 'claude-opus-5-5', 'F:\\W\\Atlas', 2, 2, 2, 2), // another session
    A('s3', 'm6', '2026-11-10', 'claude-opus-5-5', 'F:\\W\\=evil', 1, 1, 1, 1),
    A('s4', 'm7', '2026-11-12', 'claude-opus-5-5', 'F:\\W\\Atlas', 9, 9, 9, 9), // after the range
    `F\t${t.p}\t999\t1`,
  ].join('\n'), [t])
  const aliases = [{ path: 'F:\\W\\=evil', name: '=HYPERLINK("http://x","click")' }, { path: 'F:\\W\\Atlas', name: 'Atlas, "Nord" 東京\nlab' }]
  const { text, rows } = toCsv(a, makeResolver(a, aliases), '2026-11-09', '2026-11-11')
  expect(text.startsWith('\uFEFF')).toBe(true)
  expect(text.endsWith('\r\n')).toBe(true)
  const lines = text.slice(1).split('\r\n')
  expect(lines[0]).toBe('Date,Project,Model,Activity tokens,Input,Output,Cache writes,Cache reads,Responses,Sessions')
  expect(rows).toBe(4)
  const proj = '"Atlas, ""Nord"" 東京\nlab"'
  // 2026-11-09: two replies of s1 summed; activity = input + cache writes + output.
  expect(lines[1]).toBe(`2026-11-09,${proj},claude-opus-5-5,${11 + 33 + 22},11,22,33,44,2,1`)
  // 2026-11-10: the formula-like project, made safe and quoted (it holds a comma and quotes).
  expect(lines[2]).toBe(`2026-11-10,"'=HYPERLINK(""http://x"",""click"")",claude-opus-5-5,3,1,1,1,1,1,1`)
  expect(lines[3]).toBe(`2026-11-10,${proj},claude-haiku-5-5,3,1,1,1,1,1,1`)
  // s1 and s2 both replied from Opus in Atlas that day: 2 sessions; s1 is also counted on the Haiku row.
  expect(lines[4]).toBe(`2026-11-10,${proj},claude-opus-5-5,${7 + 7 + 7},7,7,7,7,2,2`)
  expect(text).not.toContain('2026-11-12')
  expect(exportName('2026-11-11')).toBe('Lucelis-export-2026-11-11.csv')
})

// ---------------------------------------------------------------- update check (1.1.0 hardening)

test('update check: presses while a check runs are ignored; a missing changelog still offers the update', async ($, on) => {
  let fetches = 0
  let release: (() => void) | null = null
  const b = await boot($, on, {
    history: true,
    fetch: async url => {
      fetches++
      if (url.endsWith('CHANGELOG.md')) return { value: { headers: {}, status: 404, ok: false, text: 'missing' } }
      await new Promise<void>(r => { release = r })
      return { value: { headers: {}, status: 200, ok: true, text: '{"version":"9.9.9"}' } }
    },
  })
  const pane = await $.ui.mount({ plugin: 'lucelis', surface: 'desktop', component: 'Pane', requestId: 'lucelis', props: { bodyColumns: 100 } })
  await pane.press({ key: 'check' })
  await pane.press({ key: 'check' }) // ignored while the first is out
  await pane.press({ key: 'check' })
  for (let i = 0; i < 40 && !release; i++) await new Promise(r => setTimeout(r, 5))
  ;(release as unknown as () => void)()
  await b.clock.settle()
  for (let i = 0; i < 40 && (await pane.find({ key: 'check' }))?.props.label !== 'Update to 9.9.9'; i++) await new Promise(r => setTimeout(r, 5))
  expect(fetches).toBe(2) // one version request + one changelog request; the repeats sent nothing
  expect((await pane.find({ key: 'check' }))?.props.label).toBe('Update to 9.9.9')
  expect(await pane.find({ text: 'What 9.9.9 brings: see the full notes.' })).toBeDefined()
  await pane.unmount()
})

test('update check: oversized, malformed, non-JSON or failed answers never offer an update', async ($, on) => {
  const answers = [
    { status: 200, ok: true, text: '{"version":"1.2"}' },
    { status: 200, ok: true, text: '{"version":"<script>"}' },
    { status: 200, ok: true, text: 'not json' },
    { status: 200, ok: true, text: '{"other":1}' },
    { status: 200, ok: true, text: `{"version":"9.9.9","pad":"${'x'.repeat(70_000)}"}` },
    { status: 500, ok: false, text: '' },
  ]
  const b = await boot($, on, { history: true, fetch: () => ({ value: { headers: {}, ...answers[0] } }) })
  const pane = await $.ui.mount({ plugin: 'lucelis', surface: 'desktop', component: 'Pane', requestId: 'lucelis', props: { bodyColumns: 100 } })
  for (let i = 0; i < answers.length; i++) {
    await pane.press({ key: 'check' })
    await b.clock.settle()
    for (let j = 0; j < 40 && !(await pane.find({ text: /^Could not check:/ })); j++) await new Promise(r => setTimeout(r, 5))
    expect((await pane.find({ key: 'check' }))?.props.label).toBe('Check for updates')
    expect(await pane.find({ text: /^Could not check:/ })).toBeDefined()
    answers.shift()
  }
  await pane.unmount()
})

test('update check: a request that never answers ends in a clear failure after the timeout', async ($, on) => {
  const b = await boot($, on, { history: true, fetch: () => new Promise(() => {}) })
  const pane = await $.ui.mount({ plugin: 'lucelis', surface: 'desktop', component: 'Pane', requestId: 'lucelis', props: { bodyColumns: 100 } })
  await pane.press({ key: 'check' })
  await b.clock.advance(10_500)
  await b.clock.settle()
  for (let j = 0; j < 40 && !(await pane.find({ text: /^Could not check:/ })); j++) await new Promise(r => setTimeout(r, 5))
  expect(await pane.find({ text: 'Could not check: no answer within 10 seconds. Nothing was changed.' })).toBeDefined()
  expect((await pane.find({ key: 'check' }))?.props.label).toBe('Check for updates')
  await pane.unmount()
})

// ---------------------------------------------------------------- format guard counting (1.1.0 hardening)

test('format guard: an unknown-shape reply in a read that was cut is counted once, when the file is read again', async () => {
  const a = emptyAgg()
  const t = { p: 'P\\S1.jsonl', o: 0, owner: 'S1' }
  // First call: the output was cut before the file's F row: nothing of it counts.
  ingest(a, 'N\t2026-11-10\t480\nX\tP\\S1.jsonl\tshape\nX\tP\\S1.jsonl\tshape\n', [t])
  expect(a.shape ?? 0).toBe(0)
  // The re-read completes: counted now, once.
  ingest(a, 'N\t2026-11-10\t480\nX\tP\\S1.jsonl\tshape\nX\tP\\S1.jsonl\tshape\nF\tP\\S1.jsonl\t100\t1\n', [t])
  expect(a.shape).toBe(2)
  // An unreadable line is still a parse error, apart from the format count.
  ingest(a, 'N\t2026-11-10\t480\nX\tP\\S1.jsonl\tparse\nF\tP\\S1.jsonl\t120\t1\n', [{ ...t, o: 100 }])
  expect(a.shape).toBe(2)
  expect(a.parseErrors).toBe(1)
  // A rebuild starts the count again from nothing.
  expect(emptyAgg().shape ?? 0).toBe(0)
})
