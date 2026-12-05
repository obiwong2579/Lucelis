# Lucelis for Claude Code

A lightweight usage bar and local activity dashboard for Claude Code on Windows.

Lucelis shows your 5-hour and 7-day quota, prompt-cache state, context usage, current-session activity, next-message cost estimates, and historical project/model analytics directly inside Claude Code.

Local-first. Your usage history stays on your machine: no telemetry, no analytics server, no model calls. Network access occurs only when you explicitly check for updates.

Lucelis is an independent community plugin and is not affiliated with Anthropic.

**Local-first • No telemetry • No model calls • Network only when you check for updates**

![The Lucelis bar above the prompt](assets/screenshots/bar.svg)

*The pictures on this page are drawn from the plugin's own output using made-up sample data (project "Atlas"). They show the content and layout; the desktop app draws it with its own fonts, buttons and theme.*

## What it does

Lucelis has three levels. Each one opens the next.

### 1. The bar (always visible, above the prompt)

| On the bar | Meaning |
|---|---|
| `5H 59% · 3h40m` | 5-hour quota **left**, and time until it resets. |
| `7D 13% · 4d5h` | 7-day quota **left**, and time until it resets. |
| `WARM 58m` / `COLD` | Prompt-cache state for this conversation and minutes until it goes cold. Inferred, see below. |
| `CTX 44% (400K)` | Context **used** by this conversation, measured against the auto-compact window in brackets (what `/autocompact` sets, the same figure as the desktop app's Context panel and `/context`). With auto-compact off, against the model's full window. A change to `/autocompact` shows at Claude's next reply. Left out right after a compaction until Claude's next reply. |
| `ATLAS` | Current project. |
| `Session 1.95M` | Activity tokens of this session so far. |
| `Today 923K` | Activity tokens of this project since local midnight. |
| `◷ 18h27m` | Time since the session started. |
| `7d 15.2M ↑12%` | All projects, last 7 days, against the 7 days before. |
| `Fable 5.2` | Current model. |

- **Health colours.** The 5H and 7D figures are green with 70% or more left, red at or under your low level (30% by default, set in Settings), and yellow between. Context is green from 70% left, yellow from 30%, red below.
- **The Lucelis mark** leads the bar in the desktop app: a rounded L with three bars and a glint. The bars draw in, top to bottom, while Claude is working on a reply, and it is still otherwise. The bars and the glint turn red while a quota is at or under your warning level.
- **Low-quota warning.** When what is left of the 5-hour or 7-day quota drops to your level (30% by default), its figure on the bar and the logo turn red. If you turn them on, Lucelis also tells you: a short pop-up in the app, a Windows notification, or both, at most once per quota window, from one of your open sessions.
- **One or two lines.** On a wide window everything sits on one row; on a narrow one, items that do not fit move to a second row.
- **Tight on a narrow window.** Before 5H, 7D, cache or context would be left out, the row gets shorter instead: `5H 76 7D 52 WARM CTX 41` (no % signs or separators; the colours keep their meaning), then `5H 76 7D 52 W C 41`. Reset times and cache minutes are then in More. 5H and 7D are never left out.
- **Last seen after a restart.** Until a new session's first reply, the bar shows the last 5H and 7D figures from an earlier session, dimmed and marked *last seen*, while their window has not reset. They are never coloured or warned about, and the live figures replace them on the first reply.
- **Your choice of items.** Every item has its own switch, and Settings tells you why an item is not showing (off, no room, no data yet).

### 2. More ▾ (a summary of the current session)

![More: a snapshot of the current session](assets/screenshots/more.svg)

Six short lines: SESSION, ACTIVITY, CONTEXT, CACHE, NEXT MESSAGE and IF SWITCHED.

- **NEXT MESSAGE** estimates what your next message would cost now, and what it would cost if the cache had gone cold.
- **IF SWITCHED** shows the same prompt on the other models, with **Compare models ›** for the full table.

### Compact (compact the conversation)

A **Compact** button sits next to **Details**. Press it once and it asks **Compact?**; press again within eight seconds to run Claude Code's `/compact`. If you do not, it goes back to **Compact**. It is dimmed while Claude is working, because a conversation cannot be compacted during a reply. Settings → Compact button chooses when it shows: **Always**, **Never**, or **From a level** of context use (40 to 90%; 60% by default).

### Task Progress (desktop app, off by default)

Turn it on in Settings → Task Progress. When Claude keeps a task list (the steps the desktop app shows under its messages), a slim track appears above the bar, separated from it by a hairline. It fills as the steps are done, and a pill at its front names the current kind of work in one word (Exploring, Building, Testing, Shipping…), gold while Claude works; it reads **? Waiting** (amber) when Claude waits for you and **✓ Done** (teal) when all is done. While Claude works, the dots in the filled part twinkle; they stand still otherwise. Press the pill to see what Claude did in that step, newest last. Press the count beside the track (4/5, or 80%: Settings → **Progress as**) to list every step with its time and a dot for each action, coloured by kind (read or search, edit, command, agent); press a step there for its actions. While agents run, each gets a row on top with its name, model, current tool and time; the rows fold away a few seconds after the last one ends. **Step details** in Settings chooses **Names** (files and commands, such as "Edited bar.tsx") or **Kind only** ("Edited a file").

Lucelis only watches: it reads the task list and the tools Claude and its agents use as they pass, and changes, blocks or adds nothing. It starts with the next list Claude writes. What it records stays in Claude Code's memory for the current session only (other plugins in the session can read it, as they can see the tool calls themselves) and is never written to disk. The step clock stops while Claude is not working. Desktop app only for now.

### 3. Details › (the Activity Dashboard)

![Activity Dashboard, Overview tab](assets/screenshots/overview.svg)

![Activity Dashboard, Models tab: next-message cost for each model](assets/screenshots/models.svg)

A pane beside the chat, built from your own local history:

| Tab | Shows |
|---|---|
| Overview | Activity tokens, sessions and messages for the period, trend against the previous period, top project and model, this week against the same days of last week, daily activity, this session, and **About Lucelis** (version, Check for updates, what is new). |
| Session | The current session in full: tokens by kind, context, cache state and reuse, this project today. |
| Projects | Every project with its share, sessions, messages and trend; open one for its own breakdown. |
| Models | Next-message cost comparison across models, then usage per model. |
| Patterns | Activity heatmap, peak hours and weekdays, time-of-day split. |
| Settings | Everything below, grouped: appearance, bar items, low-quota warning, dashboard defaults, project names, history data and CSV export. |

**? Terms** in the pane explains every figure. Periods: today, 7 days, 30 days, 90 days, 1 year, all.

The period choice sits under the heading of the part of the tab it changes. After an update, the first session shows *New in X.Y.Z* under About Lucelis, at the bottom of Overview, with the main changes from the notes that ship with the plugin. **Full notes** copies the link to this changelog; **Dismiss** hides it. A first install shows nothing.

If many replies in your history are in a shape Lucelis does not recognise (a change in Claude Code's transcript format), the pane says so at the bottom: *Some history could not be read; Claude Code's format may have changed. Totals may be low.*

## Compatibility

Supported:
- Windows 10/11
- Claude Code 2.1.317 or newer with mod/plugin support

Tested release environment:
- Claude Desktop 4.23118.1.0
- Claude Code 2.1.321

macOS and Linux are not currently supported because the history extractor uses Windows PowerShell 5.1.

There are no other dependencies: no server, helper app or background service.

## Install

### From GitHub (one step)

Type this in a Claude Code session:

```
/plugin install lucelis --marketplace obiwong2579/Lucelis
```

Then start a new Claude Code / Desktop Code session.

### From a downloaded folder

1. Extract Lucelis somewhere permanent.
2. Run:

   ```bash
   claude plugin marketplace add "C:\path\to\Lucelis"
   ```

3. Run:

   ```bash
   claude plugin install lucelis
   ```

4. Start a new Claude Code / Desktop Code session.

The bar appears after the first reply. The first start reads your whole history once (a few seconds); after that only new lines are read. More detail is in [INSTALL.md](INSTALL.md).

## Commands

| Command | Does |
|---|---|
| `/lucelis` | Open the Activity Dashboard. |
| `/lucelis-settings` | Open Settings. |
| `/lucelis-refresh` | Read new history now. |
| `/lucelis-rebuild` | Rebuild the cache from all transcripts. |

## Turn it on and off

| To | Do |
|---|---|
| Hide the bar but keep the plugin loaded | Settings tab, **Show bar: Off** (or `/lucelis-settings`) |
| Disable the plugin | `claude plugin disable lucelis@lucelis` |
| Enable it again | `claude plugin enable lucelis@lucelis` |
| See its state | `claude plugin list` |

Disabling stops every hook, the once-a-minute redraw and all history reads. It takes effect in sessions started afterwards (or after `/reload-plugins` in a terminal session). Your settings and the history cache are kept.

Only one plugin can draw the row above the prompt. If you also run another one that does, the plugin that comes first in your plugin list wins, which is normally the one installed first, and Lucelis stays loaded but invisible. Disable the other plugin to see Lucelis: `claude plugin disable <plugin>@<marketplace>`.

## Configure

`/lucelis-settings`, or Details then the Settings tab.

- **Show bar.** Turns the whole bar on or off.
- **Display mode.** Minimal: the two quotas. Normal: one row with everything that fits. Detailed: always two rows.
- **Wrap to a second row.** In Normal mode, items that do not fit the first row move to a second one. On a wide window the bar stays one row.
- **Lucelis logo.** The logo at the start of the bar. On by default.
- **Low-quota warning.** One choice per quota, for 5H and 7D: Off, 10, 20, 30 or 40% left (30% by default). At or under it, that figure and the logo are red; Off: never red. Under *How to tell you*, all off by default: a pop-up in the app, a Windows notification, and with notifications on, a "quota is back" notification booked for the reset time.
- **Bar background.** Off by default: the bar uses the app's own background and text colour, in light and dark themes. On puts a navy fill behind the bar items.
- **Compact bar items.** One toggle per item, listed in priority order. Each shows its state: shown, off, hidden by Minimal, no room at this width, or no data yet.
- **Dashboard.** Default period and heatmap metric.
- **Project aliases.** `C:\path\to\folder => Name` maps a folder and everything under it to one project. An alias named like an existing project joins it.
- **Export.** **Export CSV** saves one row per day, project and model (token counts, responses, sessions; no conversation text) for the default period, to your Documents folder or a folder you set (it must already exist). It never replaces an earlier export. It opens in Excel. *Sessions* counts the sessions with at least one reply on that day, in that project, from that model, so a session spanning several days or models appears in each of its rows. A project or model name that starts with `=`, `+`, `-` or `@` is written with a leading apostrophe, so a spreadsheet shows it as text instead of running it as a formula; Excel shows the apostrophe in the cell.
- **Updates.** Under About Lucelis at the bottom of Overview, **Check for updates** asks GitHub for the latest version number, only when you press it. If a newer one is out, the button becomes **Update to X.Y.Z**, with what that version brings underneath. Pressing it puts the two update commands on your clipboard to paste into the prompt; Lucelis never installs anything itself.

A good everyday setup: Normal, Wrap to a second row on, and 5H, 7D, Cache, Context and Reset times on. Add the rest to taste.

## What the numbers mean

- **Activity tokens** = uncached input + cache writes + output. Cache reads are not included.
- **Cache reads** = previously cached context processed again on each request. Shown separately.
- **Processed tokens** = activity tokens + cache reads.
- **Output tokens** on a session are the total for the whole session, not the last reply.
- **Messages** = your prompts + the main thread's responses.
- **5H / 7D and reset times** come from Claude Code itself and are never estimated. None of the token totals is your subscription usage.
- **WARM / COLD is inferred**, not reported by Claude: a model's cache is taken as warm for 60 minutes after that model's last request in this session. Each model has its own clock.
- **Project** = an alias you set, else the enclosing git repository, else the first folder under the directory your sessions start in.

### Cost estimates

Next-message costs are API-price-equivalent estimates, not charges to your Claude subscription. They estimate prompt-side cost and do not represent your actual bill.

They cover the input side only and exclude your new message and all output. Prices are a dated table in `hooks/prices.ts`, matched on exact model ids; a model that is not in the table is shown as unpriced, never guessed.

## Privacy

**Local-first • No telemetry • No model calls • Network only when you check for updates**

Lucelis is local-first: it calls no model, has no telemetry, and makes no network request on its own. The **Compact** button only asks Claude Code to run its own `/compact`, after your second press; that compaction is Claude Code's, exactly as if you typed `/compact`. **Task Progress**, when you turn it on, only reads the task list and tool calls inside Claude Code and keeps them in Claude Code's memory for the session; nothing of it is written to disk or sent anywhere. The one exception is the **Check for updates** button (About Lucelis, at the bottom of Overview): only when you press it, Lucelis downloads the public file `https://raw.githubusercontent.com/obiwong2579/Lucelis/main/.claude-plugin/plugin.json` to read the latest version number, and if that version is newer, the public `CHANGELOG.md` beside it to say what it brings. Nothing about you or your usage is sent.

| It reads | Why |
|---|---|
| `~/.claude/projects/**/*.jsonl` (read-only) | Token counts, timestamps, model ids, working folders and session titles from your transcripts. Message text is never kept. |
| Whether a `.git` folder exists above a working folder | To name projects. |
| Quota, context and model of the live session | From Claude Code's plugin API. |
| Only with Task Progress on: the app's task list; the name and target of each tool Claude and its agents use (file name, search pattern, first line of a command, web host); each agent's description and model | To draw the steps, their actions and the agent rows. Kept in Claude Code's memory for the session only. |

| It writes | What |
|---|---|
| `~/.claude/lucelis/cache-a.json`, `cache-b.json` | Aggregated counts per day, model and folder, plus per-session totals. |
| Its plugin settings (Claude Code's plugin store) | Your bar settings and aliases; the last 5H / 7D figures and their reset times (for *last seen*); the last version you ran (for *Updated to*). |
| `~/.claude/lucelis/claims/` | Only if you turned on a pop-up or notification: three empty folders per quota window you were told about (its reset minute and the minute either side, so sessions whose reset times differ by up to 2 minutes still agree), so your other open sessions do not tell you again. Old ones are removed an hour after their window resets. Making them runs a short `cmd.exe mkdir`. If that cannot run at all, the session tells you anyway, so in that rare case you may be told more than once. |
| `Lucelis-export-<date>.csv`, only when you press Export CSV | In your Documents folder, or the folder you set. A second export on the same day gets `-2`, `-3` and so on; an earlier export is never replaced. |

It never modifies a transcript. To remove what it stored, press **Clear Lucelis data** in Settings (History data): after you confirm, it deletes the two cache files and the warning claims with a short `cmd.exe` run that names each file exactly. Your transcripts and settings stay. Or delete `~/.claude/lucelis/` by hand.

## Resource use

- Idle: one redraw a minute to move the countdowns. It reads no files and starts no process.
- Task Progress (when on, desktop app): a redraw every 5 seconds only while Claude is working on a step or an agent is running, to move its clocks; no timer otherwise.
- History is read only at session start, after a reply (at most once a minute), when the pane opens (at most once a minute) and on the two commands. Each read starts one short-lived `powershell.exe` that reads only the bytes added since the last read (about half a second).
- A full rebuild of roughly 640 MB of transcripts takes about 4.5 seconds and peaks near 190 MB in that short-lived process.

## Update

- **Installed from GitHub:** Overview → About Lucelis → **Check for updates**, or type `/plugin marketplace update lucelis` and then `/plugin update lucelis@lucelis` into the prompt; then start a new session.
- **Installed from a folder:** replace the folder's files with the new version and start a new session (or run `/reload-plugins`). Claude Code reads a folder marketplace in place.

Settings and the cache carry over. A new parser version rebuilds the cache by itself.

## Uninstall

```bash
claude plugin uninstall lucelis@lucelis
```

```bash
claude plugin marketplace remove lucelis
```

Then delete `~/.claude/lucelis/` if you want the cache gone too.

## Troubleshooting

| Symptom | Try |
|---|---|
| No bar | It appears after the first reply. Check `claude plugin list` shows it enabled, and that Show bar is On (`/lucelis-settings`). |
| Another usage bar shows instead | That plugin comes first in the list and holds the row. Disable it; Lucelis then draws. |
| Bar shows quotas but the dashboard says "No history yet" | Run `/lucelis-refresh` and read the result line in Settings, Data. `powershell.exe` must be allowed to run. |
| Figures look wrong after moving or renaming folders | `/lucelis-rebuild`. |
| An item is on but not on the bar | Settings shows why: no room at this width, Minimal mode, or no data yet. Turn on Wrap to a second row, or close the pane (it narrows the bar). |
| Your model shows "no price on record" | Its id is not in `hooks/prices.ts` yet. Nothing is estimated for it. |
| Fewer items right after a restart | Claude has not reported its figures yet. 5H / 7D show as *last seen* while their window lasts; everything returns after the next reply. |
| "Claude Code's format may have changed" at the bottom of the pane | Many replies in your history were in a shape this version does not read, so totals may be low. Check for updates. |

## Known limitations

- Windows only.
- The chat column holds roughly 80 to 90 characters on any monitor, so one row cannot show every item. Use Wrap to a second row or Detailed.
- At most two rows. On a very narrow window the lowest-priority items are left out, and Settings names them.
- The cache state and the cost figures are estimates, as described above.
- Custom titles and history are read from Claude Code's transcript format; a future format change may need an update. The pane says so when it sees one.

## Development

```bash
claude plugin validate .
```

```bash
claude plugin test .
```

The suite has 61 tests and runs on made-up data only. Whole-history checks (totals against a separate count, duplicate copies, corrupt rows, project detection) run on a synthetic history in `tests/fixtures/synthetic-history.ts`.

Two more tests compare against a ground-truth fixture generated from a machine's own transcripts (`tests/fixtures/real-history.ts`). That fixture is private and not included. Without it those two are not run: the output lists them as `(skip)` and they are not counted as passed.

## License

Copyright (c) 2026 obiwong2579. Lucelis is licensed under the [PolyForm Noncommercial License 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0): you may use, copy, change and share it for any noncommercial purpose. Commercial use, including selling it or offering it as part of a paid product or service, is not permitted without the copyright holder's written permission. See `LICENSE`. Changes are listed in [CHANGELOG.md](CHANGELOG.md).

Lucelis is an independent project and is not affiliated with Anthropic.
