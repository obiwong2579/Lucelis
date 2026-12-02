// Task Progress (1.3.0): the desktop drawings, as small SVG pictures in Lucelis colours.
//
// Three pictures, all the band's width: the agent rows (one rounded pill per agent), the
// track (one rounded bar with a scatter of dots and a pill naming the current step) and a
// hairline divider above the Lucelis bar. Pure string building; every piece of text from Claude or a
// tool is cleaned (progress.ts) and XML-escaped here before it goes into a picture.

import type { AgentRun, Step } from '../types'
import { dur, stepMs } from './progress'

/** Desktop draws about this many CSS pixels per band column. */
export const PX_PER_COL = 8
/** Average width of a 12 px character, for shortening text to fit. */
const CHAR_PX = 6.6

const TEXT = '#F5EFE4'
const MUTED = '#8695a3'
const TEAL = '#7EC9C3'
const GOLD = '#D9B46A'
const RED = '#ef5d58'
const TRACK = '#243039'
const PENDING = '#3b4854'
const WARM = '#e8975c'
const INK = '#0b1016'
const FONT = 'font-family="Segoe UI, system-ui, sans-serif" font-size="12"'

/** Text safe inside SVG markup. */
export const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

/** Labels sit on the app's own background: ivory on dark, near-black on light. */

/** A fixed pseudo-random number in [0, 1) for a pair of integers (the same pair, the same number). */
const hash = (a: number, b: number): number => {
  let x = (a * 374761393 + b * 668265263) | 0
  x = Math.imul(x ^ (x >>> 13), 1274126177)
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296
}

const svg = (w: number, h: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`

const fit = (s: string, px: number) => {
  const n = Math.floor(px / CHAR_PX)
  // Never cut an emoji (a pair of UTF-16 units) in half.
  return n <= 0 ? '' : s.length > n ? (n === 1 ? '…' : s.slice(0, n - 1).replace(/[\uD800-\uDBFF]$/, '') + '…') : s
}

/** The band's width in pixels, from its columns. */
export const bandPx = (columns: number) => (Number.isFinite(columns) ? Math.min(MAX_PX, Math.max(240, (columns - 2) * PX_PER_COL)) : 240)
/** No picture wider than this, so its markup stays well under the app's limit however wide the band. */
const MAX_PX = 4000

/**
 * The collapsed view: one rounded bar, filled as far as the task has come (finished steps, plus
 * half the step in progress). The filled part is a loose scatter of small dots, sparse and faint
 * at the start, denser and brighter towards the front, mostly teal with a few ivory sparks near
 * the front. The scatter is fixed per position, so it does not jump between redraws. While
 * Claude works, four groups of dots twinkle at their own pace (still otherwise, as the logo). Where each step begins, a short ivory mark. A pill rides at
 * the front of the fill with one word for the current step: gold while working, amber while
 * waiting for the person, teal when every step is done. `pill`: where the pill is (pixels), so a
 * press target can sit on it.
 */
export function trackSvg(steps: readonly Step[], width: number, state: 'working' | 'waiting' | 'done', word: string, isLive = true): { source: string; width: number; height: number; alt: string; pill: { x: number; w: number } } {
  const height = 24
  const barY = 4
  const barH = 16
  const n = steps.length
  const done = steps.filter(s => s.status === 'done').length
  const activeI = steps.findIndex(s => s.status === 'active')
  const frac = state === 'done' ? 1 : n ? (done + (activeI >= 0 ? 0.5 : 0)) / n : 0
  const fillW = Math.max(0, Math.round(width * frac))
  const label = state === 'done' ? '✓ Done' : state === 'waiting' ? '? Waiting' : word
  const text = fit(label, 120)
  const pillW = Math.round(text.length * CHAR_PX + 24)
  const pillX = Math.max(0, Math.min(width - pillW, fillW - pillW + 12))
  const pillFill = state === 'done' ? TEAL : state === 'waiting' ? WARM : GOLD
  const fw = Math.max(barH, fillW)
  const twinkle = state === 'working' && isLive
  // The scatter: a 3 px lattice, each spot kept or not by a fixed hash of its position, more
  // often towards the front of the fill.
  // Dots are packed into one path per group, colour and brightness level (small markup).
  const LEVELS = [0.3, 0.5, 0.7, 0.9]
  const paths = new Map<string, string[]>()
  const PITCH = 3
  const cols = Math.floor(fw / PITCH)
  const rows = Math.floor((barH - 4) / PITCH)
  for (let c = 0; c < cols; c++) {
    const t = cols > 1 ? c / (cols - 1) : 1
    for (let r = 0; r < rows; r++) {
      const h = hash(c, r)
      if (h > 0.12 + 0.5 * t * t) continue
      const g = Math.floor(hash(r + 7, c + 3) * 4)
      const spark = t > 0.75 && hash(c + 11, r + 5) < 0.18
      const o = 0.25 + 0.65 * t * (0.5 + hash(c + 3, r + 9) / 2)
      const lvl = Math.min(LEVELS.length - 1, Math.floor(((o - 0.25) / 0.65) * LEVELS.length))
      const key = `${g}|${spark ? 1 : 0}|${lvl}`
      const list = paths.get(key) ?? []
      list.push(`M${c * PITCH + 1} ${barY + 2 + r * PITCH}h1.6v1.6h-1.6z`)
      paths.set(key, list)
    }
  }
  const PACE = [['2.3s', '0s'], ['3.1s', '-1.2s'], ['1.9s', '-0.6s'], ['2.7s', '-2s']] as const
  const body: string[] = [
    `<defs><clipPath id="fc"><rect x="0" y="${barY}" width="${fw}" height="${barH}" rx="${barH / 2}"/></clipPath></defs>`,
    `<rect x="0" y="${barY}" width="${width}" height="${barH}" rx="${barH / 2}" fill="${TRACK}"/>`,
  ]
  if (fillW > 0) {
    body.push('<g clip-path="url(#fc)">', `<rect x="0" y="${barY}" width="${fw}" height="${barH}" fill="${TEAL}" fill-opacity="0.08"/>`)
    PACE.forEach(([dur, begin], i) => {
      const parts: string[] = []
      for (const [key, d] of paths) {
        const [g, spark, lvl] = key.split('|')
        if (Number(g) !== i) continue
        parts.push(`<path d="${d.join('')}" fill="${spark === '1' ? TEXT : TEAL}" fill-opacity="${LEVELS[Number(lvl)]}"/>`)
      }
      if (!parts.length) return
      body.push(`<g>${parts.join('')}${twinkle ? `<animate attributeName="opacity" values="1;0.25;1" dur="${dur}" begin="${begin}" repeatCount="indefinite"/>` : ''}</g>`)
    })
    body.push('</g>')
  }
  for (let i = 1; i < n; i++) {
    const x = Math.round((width * i) / n)
    body.push(`<rect x="${x - 1}" y="${barY + 4}" width="2" height="${barH - 8}" rx="1" fill="${TEXT}" fill-opacity="${x <= fillW ? 0.75 : 0.4}"/>`)
  }
  body.push(
    `<rect x="${pillX}" y="1" width="${pillW}" height="22" rx="11" fill="${pillFill}"/>`,
    `<text x="${pillX + pillW / 2}" y="16" text-anchor="middle" ${FONT} font-weight="600" fill="${INK}">${esc(text)}</text>`,
  )
  const cur = steps[activeI >= 0 ? activeI : Math.min(done, n - 1)]
  const alt = state === 'done' ? `All ${n} steps done` : `Step ${Math.min(done + 1, n)} of ${n}${cur ? `: ${cur.title}` : ''}${state === 'waiting' ? ', waiting for you' : ''}`
  return { source: svg(width, height, body.join('')), width, height, alt, pill: { x: pillX, w: pillW } }
}

const AGENT_FILL = { running: '#1c2836', done: '#1d3533', failed: '#3a1f22', stopped: '#262c33' } as const
const AGENT_DOT = { running: GOLD, done: TEAL, failed: RED, stopped: MUTED } as const
const AGENT_WORD = { running: '', done: 'done', failed: 'stopped with an error', stopped: 'stopped' } as const

/** One rounded pill per agent: dot, name and model, current tool, time. `more`: a last "+N more" pill. */
export function agentsSvg(agents: readonly AgentRun[], more: { count: number; running: number } | null, width: number, now: number): { source: string; width: number; height: number; alt: string } {
  const row = 22
  const rows = agents.length + (more ? 1 : 0)
  const height = rows * row
  const body: string[] = []
  agents.forEach((a, i) => {
    const y = i * row
    const time = dur((a.endedAt ?? now) - a.startedAt)
    const timePx = time.length * CHAR_PX + 12
    const name = `${a.title}${a.model ? ` (${a.model})` : ''}`
    const tool = a.state === 'running' ? a.tool : AGENT_WORD[a.state]
    const room = width - 28 - timePx
    const nameTxt = fit(name, Math.min(room * 0.7, room - (tool ? 60 : 0)))
    const toolTxt = tool ? fit(tool, room - nameTxt.length * CHAR_PX - 14) : ''
    body.push(
      `<rect x="0" y="${y + 1}" width="${width}" height="${row - 4}" rx="${(row - 4) / 2}" fill="${AGENT_FILL[a.state]}"/>`,
      `<circle cx="12" cy="${y + row / 2 - 1}" r="3.5" fill="${AGENT_DOT[a.state]}"/>`,
      `<text x="22" y="${y + 15}" ${FONT}><tspan fill="${TEXT}">${esc(nameTxt)}</tspan>${toolTxt ? `<tspan fill="${a.state === 'running' ? TEAL : AGENT_DOT[a.state]}">  ${esc(toolTxt)}</tspan>` : ''}</text>`,
      `<text x="${width - 10}" y="${y + 15}" text-anchor="end" ${FONT} fill="${MUTED}">${esc(time)}</text>`,
    )
  })
  if (more) {
    const y = agents.length * row
    body.push(
      `<rect x="0" y="${y + 1}" width="${width}" height="${row - 4}" rx="${(row - 4) / 2}" fill="${AGENT_FILL.stopped}"/>`,
      `<text x="22" y="${y + 15}" ${FONT} fill="${MUTED}">+${more.count} more agents${more.running ? ` · ${more.running} running` : ''}</text>`,
    )
  }
  const alt = agents.map(a => `${a.title}: ${a.state === 'running' ? `running, ${a.tool}` : AGENT_WORD[a.state]}`).join('; ')
  return { source: svg(width, height, body.join('')), width, height, alt: `Agents. ${alt}${more ? `; ${more.count} more` : ''}` }
}

/** A hairline between Task Progress and the Lucelis bar. */
export const dividerSvg = (width: number): string =>
  svg(width, 7, `<rect x="0" y="3" width="${width}" height="1" fill="#808080" fill-opacity="0.28"/>`)
