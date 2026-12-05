import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Ctx, Live, News, PaneView, Progress, Settings, TurnFacts, UpdateState, Window } from '../types'
import { barLayout, compactRow, runCompact, snapshot } from './bar'
import type { CacheWatch } from './cachewatch'
import { contextMeasured, requestSent, sessionReturned, turnEnded } from './cachewatch'
import { freeExportPath, toCsv } from './csv'
import { aggNow, clearData, ensureLoaded, paths, refresh } from './data'
import { localDay, makeResolver } from './agg'
import { MUTED } from './fmt'
import { view } from './model'
import { TAB_LABEL, paneTree } from './pane'
import { EMPTY_PROGRESS, PLAN_TOOL, WRAP_TOOL, addAct, agentEnd, agentStart, agentTool, applyPlan, foldAgents, isTicking, pause, promptSent, settle, wrapUp } from './progress'
import { progressRows } from './progressbar'
import { NOTES_URL, UPDATE_COMMANDS, compareVersions, installedVersion, latestNotes, latestVersion, whatsNew } from './update'
import { claim, claimIo, due, leftOf, levelFor, message, resetMs, windowId } from './warn'

// Lucelis: a bar above the prompt (5H / 7D quota, prompt cache, context, the current
// session, today's project usage) that opens into a session summary, plus the Lucelis
// pane over the local history.
//
// Quota and context come from the engine (session.usage / session.measure). The cache
// state is inferred by cachewatch.ts from request timing. History comes from the
// transcripts, read on demand by a read-only extractor (data.ts). Nothing is sent
// anywhere, no model is called; it goes online only for Check for updates (update.ts),
// made only when the person presses it.

const PANE = 'lucelis'
/** What a command answers when it could not run. */
const FAILED = (cmd: string) => `Lucelis: ${cmd} could not run this time. Nothing was changed; try it again, or start a new session.`
const TICK_MS = 60_000
const THROTTLE_MS = 60_000

const DEFAULTS: Settings = {
  isOn: true,
  mode: 'normal',
  wrap: true,
  logo: true,
  bg: false,
  period: '30d',
  heat: 'tokens',
  show: { h5: true, d7: true, cache: true, ctx: true, resets: true, today: true, session: true, elapsed: true, trend: true, project: true, model: true },
  aliases: [],
  warn: { h5: 30, d7: 30, toast: false, notify: false, back: false },
  exportDir: '',
  comp: { show: 'threshold', at: 60 },
  task: { on: false, agents: true, names: true, count: 'steps' },
}
const VIEW: PaneView = { period: null, heat: null, modelBy: 'tokens', project: null, tab: 'overview', help: false }

const windows = atom({ plugin: 'lucelis', key: 'windows' } as const, [] as Window[])
const cache = atom({ plugin: 'lucelis', key: 'cachewatch' } as const, null as CacheWatch | null)
const ctx = atom({ plugin: 'lucelis', key: 'ctx' } as const, null as Ctx | null)
/** The auto-compact window CTX is measured against; null: the model's full window. */
const ctxLimit = atom({ plugin: 'lucelis', key: 'ctx-limit' } as const, null as number | null)
const live = atom({ plugin: 'lucelis', key: 'live' } as const, null as Live | null)
const turn = atom({ plugin: 'lucelis', key: 'turn' } as const, null as TurnFacts | null)
const expanded = atom({ plugin: 'lucelis', key: 'expanded' } as const, false)
const settings = atom({ plugin: 'lucelis', key: 'settings' } as const, DEFAULTS, { shape: 'settings-2' })
const rev = atom({ plugin: 'lucelis', key: 'rev' } as const, 0)
/** When Compact was pressed once (ms), waiting for the second press; 0 when not. */
const compArmed = atom({ plugin: 'lucelis', key: 'comp-armed' } as const, 0)
const note = atom({ plugin: 'lucelis', key: 'note' } as const, '')
const paneView = atom({ plugin: 'lucelis', key: 'view' } as const, VIEW, { shape: 'view-2' })
const upd = atom({ plugin: 'lucelis', key: 'update' } as const, { phase: 'idle', installed: '' } as UpdateState)
const news = atom({ plugin: 'lucelis', key: 'news' } as const, null as News | null)
/** Task Progress: this session only, never stored. */
const progress = atom({ plugin: 'lucelis', key: 'progress' } as const, EMPTY_PROGRESS as Progress)

/** The usage windows as plain values the state can hold (the engine's list is read-only). */
const plainWindows = (list: readonly Window[]): Window[] => {
  const out: Window[] = []
  for (const { kind, percentUsed, resetsAt } of list) out.push({ kind, percentUsed, resetsAt })
  return out
}
const ctxOf = (c: { tokens?: number; window: number; percent?: number }): Ctx | null =>
  c.tokens && c.tokens > 0 ? { tokens: c.tokens, window: c.window, percent: c.percent ?? null } : null

/**
 * Reads the auto-compact window (what /autocompact sets, and what /context and the desktop
 * panel measure against). The 'summary' breakdown is estimated locally: no request is sent.
 * Read at session start, after a compaction and when a turn ends; never on a timer.
 */
async function refreshLimit($: EngineInterface): Promise<void> {
  try {
    const b = (await $.session.usage({ breakdown: 'summary' })).context.breakdown
    const n = b && b.isAutoCompactEnabled !== false && Number.isFinite(b.rawMaxTokens) && b.rawMaxTokens > 0 ? b.rawMaxTokens : null
    if ((await read($, ctxLimit)) !== n) await update($, ctxLimit, () => n)
  } catch { /* keep the last one */ }
}

/** Settings from $.store, with any field a newer version added filled from the defaults. */
async function loadSettings($: EngineInterface): Promise<Settings> {
  const s = (await $.store.get('settings')) as Partial<Settings> | undefined
  return s && typeof s === 'object'
    ? { ...DEFAULTS, ...s, show: { ...DEFAULTS.show, ...(s.show ?? {}) }, warn: { ...DEFAULTS.warn, ...(s.warn ?? {}) }, comp: { ...DEFAULTS.comp!, ...(s.comp ?? {}) }, task: { ...DEFAULTS.task!, ...(s.task ?? {}) }, aliases: Array.isArray(s.aliases) ? s.aliases : [] }
    : DEFAULTS
}

/**
 * Opens the Lucelis pane on `tab`, or switches an open one to it. The host may refuse
 * to raise a pane (a click in the band keeps the focus there), so an already-open pane
 * also gets a toast naming the tab it now shows: the press always has a visible effect.
 */
async function openPane($: EngineInterface, tab?: PaneView['tab']) {
  let wasOpen = false
  try { wasOpen = (await $.ui.panes()).some(p => p.id === PANE) } catch { wasOpen = false }
  if (tab) await update($, paneView, v => ({ ...v, tab, project: null }))
  if (!version) version = await installedVersion($)
  const r = await $.ui.open({ id: PANE, title: version ? `Lucelis ${version}` : 'Lucelis', rows: 32, columns: 110, focus: true })
  if (wasOpen && tab) { try { await $.ui.toast(`Lucelis pane: ${TAB_LABEL[tab]} tab`) } catch { /* no surface */ } }
  await update($, rev, n => n + 1)
  // Fresh history for the pane, but not a reader process per press: at most one a minute.
  void syncSoon($)
  return r
}

/** Whether the Lucelis pane is up and showing, by the engine's own record (never a remembered flag). */
async function paneShown($: EngineInterface): Promise<boolean> {
  try { return (await $.ui.panes()).some(p => p.id === PANE && p.isPlaced !== false && p.isShown !== false) } catch { return false }
}

/**
 * Details: a true toggle. Showing -> close it (the host's own $.ui.close, so the pane is
 * really gone, not hidden); closed, or open behind another pane's tab -> open it where it
 * was left. Only this plugin's pane is touched.
 */
async function toggleDetails($: EngineInterface) {
  if (await paneShown($)) {
    try { await $.ui.close({ id: PANE }) } catch { /* a hook refused: it stays open */ }
    await update($, rev, n => n + 1)
    return
  }
  await openPane($)
}

/**
 * The folder the session runs in NOW. The desktop app can start a session in a placeholder
 * ("spare-...") folder and point it at the real one afterwards, so the folder seen at
 * session.start is only a fallback.
 */
async function cwdNow($: EngineInterface): Promise<string | null> {
  try { const c = await $.session.cwd(); if (c) cwd = c } catch { /* keep the last known */ }
  return cwd
}

let cwd: string | null = null
/** The running version, for the pane title. */
let version = ''
/** The changelog link was copied this session (About Lucelis says so). */
let notesCopied = false
/** The band's width at its last draw, so Settings can say which items fit (null: not drawn yet). */
let bandColumns: number | null = null
let lastRun = 0
let trailing = false
/** Reads new history, then tells every drawing (note + rev). */
async function sync($: EngineInterface, full = false): Promise<string> {
  try {
    lastRun = await $.clock.now()
    const msg = await refresh($, full)
    await update($, note, () => msg)
    await update($, rev, n => n + 1)
    return msg
  } catch (err) {
    // The session may have ended under a background refresh; nothing to tell then.
    return `Refresh failed: ${String((err as Error)?.message ?? err).slice(0, 200)}`
  }
}

/** The surface the band last drew on: a reset-time notification is booked only from the desktop app. */
let lastSurface: string | null = null
/** "Quota is back" notifications this session booked: window kind -> the window it was for. */
const booked = new Map<string, string>()

/**
 * Low-quota warning (warn.ts). The red figure and logo need nothing here. When the person chose
 * to be told (pop-up and / or Windows notification, both off by default), one session wins each
 * window that dropped to its level and tells them, at most once (warn.ts says how and what is
 * not guaranteed). Never throws, never awaited; nothing runs while no quota is due.
 */
async function checkWarn($: EngineInterface, list: readonly Window[]): Promise<void> {
  try {
    const w = { ...DEFAULTS.warn, ...((await read($, settings)).warn ?? {}) }
    // A booked "quota is back" that is no longer right (a new window, it recovered early, or turned off) is taken back.
    for (const [kind, id] of [...booked]) {
      const cur = list.find(x => x.kind === kind)
      const lvl = levelFor(kind, w) ?? 0
      if (!cur || windowId(cur) !== id || !lvl || leftOf(cur) > lvl + 10 || !(w.notify && w.back)) {
        booked.delete(kind)
        try { await $.ui.cancelNotify(`lucelis-back-${kind}`) } catch { /* no host */ }
      }
    }
    if (!(w.toast || w.notify) || !due(list, w).length) return
    const now = await $.clock.now()
    const won = await claim(claimIo($, `${(await paths($)).dir}\\claims`), now, list, w)
    for (const x of won) {
      const text = message(x, now)
      if (w.toast) { try { await $.ui.toast(`Lucelis: ${text}`, { timeoutMs: 10_000 }) } catch { /* no surface */ } }
      if (w.notify) {
        try { await $.ui.notify(text, { title: 'Lucelis', key: `lucelis-low-${windowId(x)}` }) } catch { /* turned off */ }
        const at = resetMs(x)
        if (w.back && lastSurface === 'desktop' && at !== null && at > now) {
          try {
            await $.ui.notify(`Your ${x.kind === 'five_hour' ? '5-hour' : '7-day'} quota has reset.`, { title: 'Lucelis', key: `lucelis-back-${x.kind}`, at })
            booked.set(x.kind, windowId(x))
          } catch { /* not booked */ }
        }
      }
    }
  } catch { /* a warning never holds the session up */ }
}

/**
 * After an update: the first session of a new version shows a quiet line on Overview ("Updated
 * to X: ..."), from the CHANGELOG.md that ships with the plugin (no network). The first install
 * records its version and shows nothing; a downgrade is recorded silently.
 */
async function checkNews($: EngineInterface): Promise<void> {
  try {
    const installed = await installedVersion($)
    if (!installed) return
    version = installed
    await update($, upd, u => (u.installed ? u : { ...u, installed }))
    const seen = await $.store.get('seenVersion')
    if (seen === installed) return
    await $.store.set('seenVersion', installed)
    if (typeof seen !== 'string' || compareVersions(installed, seen) <= 0) return
    let summary = ''
    try { summary = whatsNew(await $.fs.read(`${$.plugin.root}\\CHANGELOG.md`), installed) } catch { /* no notes shipped */ }
    await update($, news, () => ({ version: installed, summary, copied: false }))
  } catch { /* never holds the session up */ }
}

/**
 * The last 5H / 7D figures, kept so a new session can show them as "last seen" until it has its
 * own. Written only when a whole-number figure or a window changes. The signature of what is
 * stored moves only after a write succeeded, so a failed write is tried again with the next
 * report (reports come only when the figures change: no retry loop). One write at a time: a
 * report arriving meanwhile is written after it, the newest only.
 */
let seenSig = ''
let seenBusy = false
let seenNext: readonly Window[] | null = null
export async function saveSeen($: EngineInterface, list: readonly Window[]): Promise<void> {
  if (seenBusy) { seenNext = list; return }
  seenBusy = true
  try {
    let cur: readonly Window[] | null = list
    while (cur) {
      seenNext = null
      const keep = cur.filter(w => (w.kind === 'five_hour' || w.kind === 'seven_day') && resetMs(w) !== null && !w.stale)
      const sig = keep.map(w => `${w.kind}:${leftOf(w)}:${windowId(w)}`).join('|')
      if (keep.length && sig !== seenSig) {
        try {
          await $.store.set('lastSeen', keep.map(({ kind, percentUsed, resetsAt }) => ({ kind, percentUsed, resetsAt })))
          seenSig = sig
        } catch { /* not kept: the next report tries again */ }
      }
      cur = seenNext
    }
  } finally { seenBusy = false }
}
/** Tests: start from nothing stored. */
export const forgetSeen = () => { seenSig = ''; seenBusy = false; seenNext = null }

/** The kept figures whose window has not reset yet, marked stale; none once the window has passed. */
async function loadSeen($: EngineInterface, now: number): Promise<Window[]> {
  try {
    const v = await $.store.get('lastSeen')
    if (!Array.isArray(v)) return []
    const out: Window[] = []
    for (const w of v as Window[]) {
      // One malformed entry is skipped, never the reason to drop the others.
      if (!w || typeof w !== 'object') continue
      const at = resetMs(w)
      if ((w.kind === 'five_hour' || w.kind === 'seven_day') && typeof w.percentUsed === 'number' && Number.isFinite(w.percentUsed) && at !== null && at > now)
        out.push({ kind: w.kind, percentUsed: w.percentUsed, resetsAt: w.resetsAt, stale: true })
    }
    return out
  } catch { return [] }
}

/**
 * Check for updates: Lucelis goes online only here, and only on the person's press. A press
 * while a check runs is ignored. The host's fetch cannot be cancelled, so each request is
 * bounded by a timeout instead (update.ts), and a result that arrives after a newer check
 * started is dropped rather than shown.
 */
let checkGen = 0
let checking = false
async function checkUpdate($: EngineInterface): Promise<void> {
  if (checking) return
  checking = true
  const gen = ++checkGen
  try {
    const installed = await installedVersion($)
    await update($, upd, () => ({ phase: 'checking', installed }))
    let next: UpdateState
    try {
      const latest = await latestVersion($)
      const newer = !!installed && compareVersions(latest, installed) > 0
      // A newer version: one more request, for its notes, so the Update button can say what it brings.
      const notes = newer ? await latestNotes($, latest) : ''
      next = { phase: newer ? 'newer' : 'latest', installed, latest, notes }
    } catch (err) {
      next = { phase: 'failed', installed, detail: String((err as Error)?.message ?? err).slice(0, 120) }
    }
    if (gen === checkGen) await update($, upd, () => next)
  } finally { checking = false }
}

/** Puts the two update commands on the clipboard; Lucelis never runs them itself. */
async function copyUpdate($: EngineInterface): Promise<void> {
  let ok = false
  try { ok = (await $.ui.copy({ text: UPDATE_COMMANDS })).isCopied } catch { ok = false }
  if (ok) await update($, upd, u => ({ ...u, phase: 'copied' }))
  else { try { await $.ui.toast(`Lucelis: Copying did not work. Type these into the prompt, one after the other: ${UPDATE_COMMANDS.replace('\n', ', then ')}`, { timeoutMs: 15_000 }) } catch { /* no surface */ } }
}

/** How long the first Compact press waits for the second before it lapses. */
const COMP_ARM_MS = 8_000
/** The ask shows, and a second press counts, only while it can still be answered. */
const armedNow = (at: number, now: number) => !!at && now >= at && now - at <= COMP_ARM_MS
let compArmGen = 0

/**
 * Compact on the bar. The first press only asks (the label reads "Compact?"); a second press within a few
 * seconds runs the same compaction as /compact. One timer per first press undoes the ask;
 * nothing runs on its own.
 */
async function pressComp($: EngineInterface): Promise<void> {
  try {
    // The second press counts only within COMP_ARM_MS of the first, by the clock, so an ask
    // left over from a reload (its timer gone) can never turn one press into a compaction.
    const now = await $.clock.now()
    const at = await read($, compArmed)
    if (!armedNow(at, now)) {
      const gen = ++compArmGen
      await update($, compArmed, () => now)
      $.clock.after(COMP_ARM_MS, () => { if (gen === compArmGen) void update($, compArmed, () => 0).catch(() => undefined) })
      return
    }
    compArmGen++
    await update($, compArmed, () => 0)
    const r = await runCompact(() => $.session.compact(), command => $.command.run({ command }))
    if (r && (r as any).skip) { try { await $.ui.toast('Lucelis: Compacting was stopped by another hook. Nothing changed.') } catch { /* no surface */ } }
  } catch (err) {
    try { await $.ui.toast(`Lucelis: Compact could not run now (${String((err as Error)?.message ?? err).slice(0, 120)}). Wait until Claude has finished, or type /compact.`, { timeoutMs: 10_000 }) } catch { /* no surface */ }
  }
}

/** True when `dir` is an existing folder (not a file); false on any error. */
async function folderExists($: EngineInterface, dir: string): Promise<boolean> {
  try { return (await $.fs.stat(dir)).kind === 'dir' } catch { return false }
}

/** Sets the export folder only if it exists; empty goes back to Documents. Says what happened. */
async function setExportDir($: EngineInterface, text: string): Promise<void> {
  const dir = text.trim().replace(/[\\/]+$/, '')
  if (dir && !(await folderExists($, dir))) {
    try { await $.ui.toast(`Lucelis: The folder ${dir} does not exist, so the export folder was not changed.`, { timeoutMs: 10_000 }) } catch { /* no surface */ }
    return
  }
  await update($, settings, s => ({ ...s, exportDir: dir }))
  await $.store.set('settings', await read($, settings))
}

/** Writes the CSV for [from, to] to the export folder and says where. */
async function exportCsv($: EngineInterface, from: string, to: string): Promise<void> {
  try {
    const a = aggNow()
    if (!a) { await $.ui.toast('Lucelis export: No history has been read yet. Press Refresh first.'); return }
    const st = await read($, settings)
    const home = (await $.env.get('USERPROFILE')) || (await $.env.get('HOME')) || ''
    const dir = (st.exportDir || `${home}\\Documents`).replace(/[\\/]+$/, '')
    if (!(await folderExists($, dir))) {
      await $.ui.toast(`Lucelis export: The folder ${dir} does not exist. Set an existing folder under Export folder in Settings.`, { timeoutMs: 10_000 })
      return
    }
    const { text, rows } = toCsv(a, makeResolver(a, st.aliases ?? []), from, to)
    const path = await freeExportPath(dir, localDay(await $.clock.now(), a.tz), p => $.fs.exists(p))
    if (!path) { await $.ui.toast(`Lucelis export: There are already 99 exports from today in ${dir}. Move some, then export again.`, { timeoutMs: 10_000 }); return }
    await $.fs.write(path, text)
    await $.ui.toast(`Lucelis export: ${rows} row${rows === 1 ? '' : 's'} saved to ${path}`, { timeoutMs: 10_000 })
  } catch (err) {
    try { await $.ui.toast(`Lucelis export failed: ${String((err as Error)?.message ?? err).slice(0, 160)}`, { timeoutMs: 10_000 }) } catch { /* no surface */ }
  }
}

/** After a turn: sync at most once a minute; a skipped one runs once when the minute is up. */
async function syncSoon($: EngineInterface): Promise<void> {
  const wait = lastRun + THROTTLE_MS - (await $.clock.now())
  if (wait <= 0) { void sync($); return }
  if (trailing) return
  trailing = true
  $.clock.after(wait, () => { trailing = false; void sync($) })
}

/** Task Progress is on (Settings), so Lucelis watches the task list, tools and agents. */
/** Desktop app only for now: in any other session nothing is recorded, drawn or timed. */
const taskOn = async ($: EngineInterface): Promise<boolean> => (sessionSurface ?? lastSurface) === 'desktop' && !!((await read($, settings)) as Settings).task?.on
/** How often a running step or agent clock is redrawn (only while one is running). */
const PROGRESS_TICK_MS = 5_000
/** The surface this session runs on, from session.start (after a hot reload, the band's last draw stands in). */
let sessionSurface: string | null = null
let progressTimer: { cancel: () => void } | null = null
/**
 * Records a change to Task Progress, then starts the clock redraw if a clock now runs. Not a
 * poll: at most one timer, existing only while a step or agent clock runs; each tick cancels its
 * own timer once nothing runs, the feature is off, or another timer has taken its place.
 */
async function track($: EngineInterface, fn: (p: Progress) => Progress): Promise<void> {
  await update($, progress, fn)
  if (progressTimer || !isTicking(await read($, progress))) return
  // Checked again: another call may have started one while this one waited.
  if (progressTimer) return
  const t: { cancel: () => void } = $.clock.every(PROGRESS_TICK_MS, () => { void (async () => {
    const p = await read($, progress)
    if (progressTimer !== t || !(await taskOn($)) || !isTicking(p)) {
      t.cancel()
      if (progressTimer === t) progressTimer = null
      return
    }
    const folded = foldAgents(settle(p, await $.clock.now()), await $.clock.now())
    if (folded !== p) await update($, progress, () => folded)
    else $.ui.invalidate('ui.render')
  })().catch(() => undefined) })
  progressTimer = t
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const r = await next(e)
    cwd = e.cwd ?? null
    sessionSurface = (e as unknown as { surface?: string }).surface ?? null
    const st = await loadSettings($)
    await update($, settings, () => st)
    const u = await $.session.usage()
    // No figures yet in a new session: show the last ones seen, marked so, while their window lasts.
    const own = plainWindows(u.rateLimits)
    const shown = own.length ? own : await loadSeen($, await $.clock.now())
    await update($, windows, () => shown)
    await update($, ctx, () => ctxOf(u.context))
    await refreshLimit($)
    const sid = await $.session.id()
    await update($, live, () => ({ sid, startedAt: u.startedAt || null }))
    for (const [name, description] of [
      ['lucelis', 'Open the Lucelis Activity dashboard'],
      ['lucelis-refresh', 'Read new history into the Lucelis cache'],
      ['lucelis-rebuild', 'Rebuild the Lucelis cache from all transcripts'],
      ['lucelis-settings', 'Open the Lucelis settings'],
    ] as const) await $.command.register({ name, description })
    await ensureLoaded($)
    void sync($)
    void checkNews($)
    // A redraw a minute keeps countdowns current; it reads no history.
    $.clock.every(TICK_MS, () => $.ui.invalidate('ui.render'))
    return r
  })

  // ---- Task Progress (1.3.0): watch only. Every hook passes the event on first and returns the
  // engine's own result untouched; Lucelis' recording comes after, guarded, so a failure in it
  // never changes or holds up a call. Nothing is denied, added to a prompt or stored.
  on('tool.call', async ($, e, next) => {
    let at = 0
    try { at = await $.clock.now() } catch { /* recorded with time 0 at worst */ }
    // An agent's tool is shown as it starts (a long build keeps the row current); recording only.
    try { if (e.agentId && (await taskOn($))) { const id = e.agentId; const tool = String(e.tool); await track($, p => agentTool(p, id, tool, at)) } } catch { /* the call goes on */ }
    const r = await next(e)
    try {
      if (r.deny === undefined && (await taskOn($))) {
        const input = e as unknown as Record<string, unknown>
        const tool = String(e.tool)
        const agentId = e.agentId
        if (!agentId) await track($, p => (tool === PLAN_TOOL ? applyPlan(p, input, at)
          : tool === WRAP_TOOL ? wrapUp(p, input, at)
          : addAct(p, tool, input, at)))
      }
    } catch { /* the call already ran; only the line misses it */ }
    return r
  })

  on('agent.spawn', async ($, e, next) => {
    const r = await next(e)
    try {
      if ('agentId' in r && r.agentId && (await taskOn($))) {
        const id = r.agentId
        const now = await $.clock.now()
        await track($, p => agentStart(p, id, e.description || String((e as unknown as Record<string, unknown>).subagentType ?? ''), r.model ?? '', now))
      }
    } catch { /* the agent runs; only its row is missing */ }
    return r
  })

  on('agent.report', async ($, e, next) => {
    const r = await next(e)
    try {
      if (await taskOn($)) {
        const now = await $.clock.now()
        await track($, p => agentEnd(p, e.agentId, e.status, now))
      }
    } catch { /* the report is delivered; only the row keeps running */ }
    return r
  })

  on('prompt.submit', async ($, e, next) => {
    const r = await next(e)
    try { if (await taskOn($)) { const now = await $.clock.now(); await track($, p => promptSent(p, now)) } } catch { /* keep the line as it was */ }
    return r
  })

  on('session.measure', async ($, e, next) => {
    if (e.changed.includes('rateLimits')) {
      const list = plainWindows(e.rateLimits)
      await update($, windows, () => list)
      void checkWarn($, list)
      void saveSeen($, list)
    }
    if (e.changed.includes('context')) {
      const c = ctxOf(e.context)
      if (c) {
        await update($, ctx, () => c)
        await update($, cache, w => contextMeasured(w, c.tokens, e.context.window))
      }
    }
    return next(e)
  })

  // How the session came to be decides what is known about its cache: a cleared or
  // compacted one starts with nothing; a resumed or forked one reports its age and size.
  //
  // next(e) is called exactly once, outside any error handling: a failure beneath goes to the
  // caller as it is and is never retried. Only the bar's own work is guarded.
  on('classic.SessionStart', async ($, e, next) => {
    const result = await next(e)
    try {
      const fresh = e.source === 'clear' || e.source === 'compact'
      const back = e.source === 'resume' || e.source === 'fork'
      if (fresh) {
        await update($, cache, () => null)
        await update($, turn, () => null)
        // /clear starts a new transcript under a new session id: the session's figures start over.
        if (e.source === 'clear') {
          await update($, progress, () => EMPTY_PROGRESS)
          const started = await $.clock.now()
          await update($, live, l => (l ? { ...l, sid: e.session_id, startedAt: started } : l))
        }
      } else if (back && typeof e.seconds_since_last_response === 'number') {
        const away = e.seconds_since_last_response
        const size = typeof e.context_tokens === 'number' ? e.context_tokens : 0
        const model = typeof e.model === 'string' ? e.model : await $.session.model()
        const usage = await $.session.usage()
        const now = await $.clock.now()
        await update($, cache, () => sessionReturned(now, away, size, usage.context.window, model || null))
      }
    } catch { /* the bar never holds a session up: it just starts without a cache reading */ }
    return result
  })

  // Sub-agents have caches of their own; only the main thread's requests move this clock.
  on('turn.step', async function* ($, e, next) {
    if (!e.agentId) {
      const now = await $.clock.now()
      await update($, cache, w => requestSent(w, now, e.model))
    }
    yield* next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const r = await next(e)
    if (e.agentId) return r
    // Task Progress: Claude stopped working, so the step clock stops (no timer while idle).
    try { if (await taskOn($)) { const now = await $.clock.now(); await update($, progress, p => pause(p, now)) } } catch { /* the clock keeps running */ }
    try { const sid = await $.session.id(); await update($, live, l => (l && sid && l.sid !== sid ? { ...l, sid } : l)) } catch { /* keep */ }
    const usage = await $.session.usage()
    const model = e.usage?.model ?? (await $.session.model())
    const now = await $.clock.now()
    await update($, ctx, c => ctxOf(usage.context) ?? c)
    void refreshLimit($)
    // The first reply: "last seen" figures give way to this session's own (or to none).
    if ((await read($, windows)).some(w => w.stale)) await update($, windows, () => plainWindows(usage.rateLimits))
    await update($, cache, w => turnEnded(w, now, e.durationMs, { context: usage.context.tokens, window: usage.context.window, model }))
    const u = e.usage
    if (u) {
      await update($, turn, () => ({
        input: u.input_tokens, output: u.output_tokens, cacheRead: u.cache_read_input_tokens,
        cacheWrite: u.cache_creation_input_tokens, model: u.model ?? null,
      }))
    }
    void syncSoon($)
    return r
  })

  // A setting changed (perhaps the auto-compact window): read the window again. Observe only.
  on('config.set', async ($, e, next) => {
    const r = await next(e)
    void refreshLimit($)
    return r
  })

  // A compaction: the old context figure describes the conversation before it, and the engine has
  // no new one until the next reply, so CTX is left out until then. Observe only: one next(e).
  on('session.compact', async ($, e, next) => {
    const r = await next(e)
    try {
      if (e.trigger !== 'precompute' && !e.agentId && !(r as { skip?: string }).skip) {
        await update($, ctx, () => null)
        void refreshLimit($)
      }
    } catch { /* keep the figure */ }
    return r
  })

  // The person's own close (the pane's X) or any other: redraw the band so Details shows the truth.
  // As above: one next(e), unguarded; only the redraw is guarded, so it never blocks a close.
  on('ui.close', async ($, e, next) => {
    const r = await next(e)
    if (e.id === PANE) { try { await update($, rev, n => n + 1) } catch { /* session ending */ } }
    return r
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    lastSurface = e.surface ?? lastSurface
    const st = await read($, settings)
    if (!st.isOn) return next(e)
    const ui = $.ui.resolve(e)
    await read($, rev)
    const lv = await read($, live)
    const now = await $.clock.now()
    const v = view({
      now,
      windows: await read($, windows),
      cache: await read($, cache),
      ctx: await read($, ctx),
      ctxLimit: await read($, ctxLimit),
      turn: await read($, turn),
      model: await $.session.model(),
      sid: lv?.sid ?? null,
      cwd: await cwdNow($),
      startedAt: lv?.startedAt ?? null,
      aliases: st.aliases ?? [],
      agg: aggNow(),
    })
    const { Box, Text } = ui
    const columns = e.props.bodyColumns ?? e.viewport?.columns ?? 100
    // Task Progress above the bar: desktop app only for now, and only when turned on.
    const task = (st as Settings).task?.on && e.surface === 'desktop'
      ? progressRows(ui, await read($, progress), st as Settings, columns, now, { onOpen: i => { void update($, progress, p => ({ ...p, open: i, follow: false })) }, onList: () => { void update($, progress, p => ({ ...p, list: !p.list })) }, onFollow: () => { void update($, progress, p => ({ ...p, follow: !p.follow, open: null })) } })
      : []
    if (v.quotas.length === 0 && !v.cache && !v.session?.tokens) {
      return (
        <Box flexDirection="column">
          {task}
          <Box key="wait" paddingX={1}>
            <Text color={MUTED}>Lucelis · waiting for the first reply</Text>
          </Box>
        </Box>
      )
    }
    if (bandColumns !== columns) {
      // Settings reports each item against this width: tell an open pane when it changes.
      const first = bandColumns === null
      bandColumns = columns
      if (!first) void update($, rev, n => n + 1).catch(() => undefined)
    }
    const isOpen = await read($, expanded)
    const paneOpen = await paneShown($)
    const toggle = () => update($, expanded, x => !x)
    const details = () => { void toggleDetails($) }
    const dashboard = () => { void openPane($, 'overview') }
    const sessionTab = () => { void openPane($, 'session') }
    const compare = () => { void openPane($, 'models') }
    const layout = barLayout(v, st, columns, !!(ui as any).Svg)
    const hasSecondRow = layout.rows.length > 1
    const a = aggNow()
    return (
      <Box flexDirection="column">
        {task}
        {compactRow(ui, v, st, columns, isOpen, paneOpen, toggle, details, !!e.props.isWorking, layout, { armed: armedNow(await read($, compArmed), now), onPress: () => { void pressComp($) } })}
        {isOpen ? snapshot(ui, v, columns, a?.tz ?? 0, now, hasSecondRow, sessionTab, compare, dashboard, true) : null}
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const ui = $.ui.resolve(e)
    await read($, rev)
    const lv = await read($, live)
    const st = await read($, settings)
    const pv = await read($, paneView)
    const now = await $.clock.now()
    const a = aggNow()
    const v = view({
      now, windows: await read($, windows), cache: await read($, cache), ctx: await read($, ctx), ctxLimit: await read($, ctxLimit), turn: await read($, turn),
      model: await $.session.model(), sid: lv?.sid ?? null, cwd: await cwdNow($), startedAt: lv?.startedAt ?? null, aliases: st.aliases ?? [], agg: a,
    })
    const setSettings = (fn: (s: Settings) => Settings) => {
      void update($, settings, s => fn(s)).then(async () => { await $.store.set('settings', await read($, settings)) })
    }
    return paneTree(ui, a, v, pv, st, await read($, note), e.props.bodyColumns, now, bandColumns, {
      setView: fn => { void update($, paneView, x => fn(x)) },
      setSettings,
      refresh: () => { void sync($).then(m => $.ui.toast(`Lucelis refresh: ${m}`)).catch(() => undefined) },
      rebuild: () => { void sync($, true).then(m => $.ui.toast(`Lucelis rebuild: ${m}`)).catch(() => undefined) },
      checkUpdate: () => { void checkUpdate($) },
      copyUpdate: () => { void copyUpdate($) },
      update: await read($, upd),
      exportCsv: (from, to) => { void exportCsv($, from, to) },
      setExportDir: text => { void setExportDir($, text).catch(() => undefined) },
      clearData: () => { void (async () => {
        const msg = await clearData($)
        await update($, note, () => msg)
        await update($, paneView, x => ({ ...x, confirmClear: false }))
        await update($, rev, r => r + 1)
        await $.ui.toast(`Lucelis: ${msg}`, { timeoutMs: 10_000 })
      })().catch(() => undefined) },
      news: await read($, news),
      dismissNews: () => { void update($, news, () => null) },
      copyNotes: () => { void (async () => {
        let ok = false
        try { ok = (await $.ui.copy({ text: NOTES_URL })).isCopied } catch { ok = false }
        notesCopied = ok
        await update($, news, n => (n ? { ...n, copied: ok } : n))
        await update($, rev, r => r + 1)
      })() },
      notesCopied,
      hover: e.surface === 'desktop',
    })
  })

  on('command.run', { command: 'lucelis' }, async $ => {
    const r = await openPane($)
    return { text: r.isPlaced ? 'Activity dashboard opened.' : `Activity dashboard is open but not shown here: ${r.reason}` }
  }).catch(() => ({ text: FAILED('/lucelis') }))
  on('command.run', { command: 'lucelis-settings' }, async $ => {
    await openPane($, 'settings')
    return { text: 'Lucelis settings opened (Settings tab of the Lucelis pane). They are kept across sessions.' }
  }).catch(() => ({ text: FAILED('/lucelis-settings') }))
  on('command.run', { command: 'lucelis-refresh' }, async $ => {
    return { text: `Lucelis refresh: ${await sync($)}` }
  }).catch(() => ({ text: FAILED('/lucelis-refresh') }))
  on('command.run', { command: 'lucelis-rebuild' }, async $ => {
    return { text: `Lucelis rebuild: ${await sync($, true)}` }
  }).catch(() => ({ text: FAILED('/lucelis-rebuild') }))
}
