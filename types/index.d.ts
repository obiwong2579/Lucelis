/** One usage window as the engine reports it: which, how much used (0-100), when it resets. */
/** `stale`: a figure from an earlier session ("last seen"), shown until this session has its own; never warned about. */
export type Window = { kind: string; percentUsed: number; resetsAt?: string; stale?: boolean }

/** One model's last main-thread request: when (epoch ms) and the context it held. */
export type ModelMark = { at: number; ctx: number }

/**
 * What Lucelis has noted about the prompt cache (hooks/cachewatch.ts). INFERRED from
 * request timing; the engine reports no cache state.
 */
export type CacheWatch = {
  /** A mark per model id seen in this session. */
  models: Record<string, ModelMark>
  /** The model of the most recent request, when known. */
  current: string | null
  /** When the main thread last sent a request, whichever model served it. 0: not yet. */
  at: number
  /** Context tokens the next request carries, and the size of the window. */
  context: number
  window: number
}

/** The last main-thread turn's summed usage, from turn.complete. */
export type TurnFacts = { input: number; output: number; cacheRead: number; cacheWrite: number; model: string | null }

/** Settings the person changes in the pane; kept in $.store across sessions. */
export type Settings = {
  isOn: boolean
  mode: 'minimal' | 'normal' | 'detailed'
  /** Normal density: items that do not fit the first row go to a second one (v0.2.3). */
  wrap: boolean
  /** The Lucelis glyph at the start of the bar, where the surface can draw it and room is spare. */
  logo: boolean
  /** A filled (navy) background behind the bar. Off: the bar sits on the app's own background. */
  bg: boolean
  period: 'today' | '7d' | '30d' | '90d' | '1y' | 'all'
  heat: 'tokens' | 'sessions' | 'messages'
  /** One toggle per compact-bar item (bar.tsx ITEMS). `resets` and `elapsed` are new in v0.2.3. */
  show: { h5: boolean; d7: boolean; cache: boolean; ctx: boolean; resets: boolean; today: boolean; session: boolean; elapsed: boolean; trend: boolean; project: boolean; model: boolean }
  /** Project root -> display name, for when automatic detection is ambiguous. */
  aliases: { path: string; name: string }[]
  /**
   * Low-quota level per quota, % left (1.1.0); 0 = off. At or under it the figure and the
   * logo turn red. How you are told, once per quota window (all off by default): `toast`, a
   * pop-up in the app; `notify`, a Windows notification; `back`, with `notify`, a
   * notification booked for the moment the quota resets.
   */
  warn: { h5: number; d7: number; toast: boolean; notify: boolean; back: boolean }
  /** Where CSV exports go; empty: the Documents folder. */
  exportDir: string
  /**
   * The /comp button under Details (1.2.0), which runs Claude Code's /compact after a second
   * press. `show`: always, never, or once the context is at least `at`% full.
   */
  comp?: { show: 'always' | 'never' | 'threshold'; at: number }
  /**
   * Task Progress (1.3.0), desktop app only, off by default: Claude's current task above the
   * bar. `agents`: a row per running agent; `names`: step details name files and commands
   * (false: only the kind of action); `count`: progress as steps done (4/5) or a percentage (80%).
   */
  task?: { on: boolean; agents: boolean; names: boolean; count?: 'steps' | 'percent' }
}

/** Task Progress: what kind of action a tool call was. */
export type ActKind = 'read' | 'edit' | 'run' | 'agent' | 'other'
/** One action Claude took during a step: when, its kind, the tool and a short description. */
export type Act = { at: number; kind: ActKind; tool: string; label: string }
/** One step of the app's task list, with its times and the actions taken in it (`more`: older actions not kept). */
export type Step = { title: string; status: 'pending' | 'active' | 'done'; startedAt: number | null; endedAt: number | null; acts: Act[]; more: number }
/** The task list as Lucelis rebuilt it. `waiting`: the turn ended with a question for the person; `pausedAt`: Claude stopped working (the clock stops). */
export type Task = { steps: Step[]; startedAt: number; endedAt: number | null; waiting: boolean; pausedAt: number | null }
/** One agent's row. */
export type AgentRun = { id: string; title: string; model: string; tool: string; state: 'running' | 'done' | 'failed' | 'stopped'; startedAt: number; endedAt: number | null; lastAt?: number }
/** Task Progress for this session only (never stored). `open`: the step whose actions are shown; `list`: the step list is open; `follow`: the actions shown follow the current step (opened from the pill). */
export type Progress = { task: Task | null; agents: AgentRun[]; open: number | null; list?: boolean; follow?: boolean }

/** What the Activity pane is showing. */
export type PaneView = {
  period: Settings['period'] | null
  heat: Settings['heat'] | null
  modelBy: 'tokens' | 'sessions' | 'messages'
  project: string | null
  tab: 'overview' | 'session' | 'projects' | 'models' | 'patterns' | 'settings'
  /** Show the help text on token terms and the cache clock. */
  help: boolean
  /** Settings: the list of detected project folders is open. */
  folders?: boolean
  /** Settings: Clear Lucelis data was pressed once and waits for Delete or Cancel. */
  confirmClear?: boolean
}

/** Where a Check for updates stands (About Lucelis, on Overview). */
/** `notes`: what a newer version brings, from its published changelog. */
export type UpdateState = { phase: 'idle' | 'checking' | 'latest' | 'newer' | 'failed' | 'copied'; installed: string; latest?: string; detail?: string; notes?: string }

/** The quiet "Updated to X" line on Overview after an update: one session, until dismissed. */
export type News = { version: string; summary: string; copied: boolean }

/** The live context window, from session.measure: the engine's own figures. */
export type Ctx = { tokens: number; window: number; percent: number | null }

/** Facts about this session read once at its start. */
export type Live = { sid: string; startedAt: number | null }

declare module 'claude-code' {
  interface PluginState {
    lucelis: {
      windows: Window[]
      cachewatch: CacheWatch | null
      ctx: Ctx | null
      /** The auto-compact window in tokens (as /context and the desktop panel measure against), or null when auto-compact is off or unknown. */
      'ctx-limit': number | null
      live: Live | null
      turn: TurnFacts | null
      expanded: boolean
      /** Bumped after the history aggregate changes, so drawings that read it redraw. */
      rev: number
      'comp-armed': number
      /** A short line about the last refresh (or an error), shown in the pane. */
      note: string
      settings: Shaped<Settings>
      view: Shaped<PaneView>
      update: UpdateState
      news: News | null
      /** Task Progress: the task, its agents and the open step, for this session only. */
      progress: Progress
    }
  }
}
