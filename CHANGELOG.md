# Changelog

## 1.3.2 — 2026-12-06

- **Context matches the app.** CTX is now measured against the auto-compact window (what `/autocompact` sets, and what the desktop app's Context panel and `/context` use), and the bar names it: `CTX 90% (400K)`. Before, it was measured against the model's full window, so it could read 36% while the session was about to auto-compact. With auto-compact off, the model's full window. Details says which: "40K remaining of 400K (auto-compact)". The Compact button's level is read the same way. After you change `/autocompact`, the bar follows at Claude's next reply.
- **No stale figure after a compaction.** CTX is left out right after a compaction until Claude's next reply brings a new figure, instead of showing the size from before.

## 1.3.1 — 2026-12-03

- **Task Progress:** a row of faint dots no longer shows over the pill (the pressable area on the pill used a blank character that the desktop font drew as dots).

## 1.3.0 — 2026-12-03

- **Task Progress** (desktop app, off by default; Settings → Task Progress). When Claude keeps a task list, a slim track above the bar fills as the steps are done, with a pill naming the current kind of work in one word (Exploring, Building, Testing…). Press the pill to see what Claude did in that step; press the count beside it (4/5, or 80% if you prefer) for every step with its time. While agents run, a row for each: name, model, current tool and time. Lucelis only watches the app's task list and the tools used; it changes nothing, adds nothing to Claude's instructions, and keeps all of it for the session only. Step details name files and commands, or (Settings) only the kind of action.

## 1.2.0 — 2026-12-02

- **Compact button.** Next to Details on the bar: press once, then again to run `/compact`. Dimmed while Claude is working. Settings → Compact button: Always, Never, or From a level of context use (60% by default).
- **Clear Lucelis data.** A button in Settings, under History data, deletes Lucelis' history cache and any low-quota warning claims, after you confirm. Your transcripts and settings are not touched, and history is read again at the next refresh.
- **Exports never overwrite.** A second Export CSV on the same day is saved as `Lucelis-export-<date>-2.csv` and so on, instead of replacing the first file.
- **Export folder check.** Setting an export folder that does not exist is refused with a plain message, and the folder you had stays. Export also says so if the folder has gone missing since.

## 1.1.0 — 2026-11-11

- **Low-quota warning.** One choice per quota, 5H and 7D: Off, 10, 20, 30 or 40% left (30% by default). At or under it, that figure and the logo turn red. Optional, all off by default: a pop-up in the app, a Windows notification, and a "quota is back" notification at the reset time; at most once per quota window, from one of your open sessions (they agree through atomically created folders, even when their reset times differ by up to 2 minutes).
- **Logo.** The mark now has three bars, shortest at the top, and a slightly larger glint set a little higher, so it reads at 16 px. While Claude works, the bars draw in one after the other (replacing the breathing glint). While a quota is at or under its warning level, the bars and the glint are red. Still otherwise.
- **One low level.** The 5H and 7D figures on the bar now turn red at the same level as the logo and the warning (was: under 30%), so they never disagree. Green from 70%, yellow between.
- **This week** on the Overview tab: this week so far against the same days of last week, with busiest day, top project and top model.
- **Export CSV** in Settings: one row per day, project and model with token counts. Names that a spreadsheet could run as a formula are written as text (leading apostrophe).
- **Check for updates** under About Lucelis, at the bottom of Overview: Lucelis' only network access, and only when you press it. When a newer version is out, the button becomes Update to X.Y.Z, says what that version brings, and copies the two update commands for you to paste; nothing is installed automatically.
- **What's new.** After an update, About Lucelis names the main changes, from the notes shipped with the plugin. Full notes copies the link; Dismiss hides it. Never a pop-up.
- **Last seen.** After a restart, the last 5H and 7D figures show dimmed and marked "last seen" until the first reply, while their window lasts. Never coloured or warned about.
- **Tight bar.** On a narrow window the bar shortens its items (no % signs, then one-letter labels) before it leaves out 5H, 7D, cache or context.
- **Format guard.** If many replies in your history are in a shape Lucelis does not recognise, the pane says totals may be low, instead of showing them as if complete.
- **Pane layout.** The pane title shows the version. The period choice sits under the heading it changes. Overview ends with This session and About Lucelis (version, updates, what is new, licence). Settings is grouped (appearance, bar items, low-quota warning, dashboard, project names, history data) with a line on what each group and control does; the detected project folders are folded away until asked for.
- README and plugin description updated for the update check.

## 1.0.2 — 2026-11-10

- Maintenance release: documentation and packaging details tidied. No change to the plugin's behaviour.

## 1.0.1 — 2026-11-10

- README: pictures of the bar, More and the dashboard, drawn from the plugin's own output with sample data. No change to the plugin's behaviour.

## 1.0.0 — 2026-11-10

Initial public/shareable release.

### Features
- 5-hour and 7-day Claude usage windows, with reset countdowns
- Health colours on the percentages: green with 70% or more left, yellow from 30%, red below
- Prompt-cache warm/cold state and countdown
- Context usage
- Configurable one- or two-line compact bar, with a toggle per item
- Lucelis mark at the start of the bar, with a slow glint while Claude is working (can be switched off)
- Optional filled bar background
- Current-session summary
- Next-message API-price-equivalent estimates
- Cross-model cost comparison
- Local Activity Dashboard
- Project, model and usage history analytics
- Heatmaps and usage patterns
- Persistent settings
- Project aliases
- Commands: `/lucelis`, `/lucelis-settings`, `/lucelis-refresh`, `/lucelis-rebuild`

### Reliability
- The session-start and pane-close hooks pass the event on exactly once. A failure in Lucelis' own work never holds up a session or a pane; a failure in another plugin or in Claude Code is passed on as it is and never retried.
- A command that cannot run answers with a plain message instead of an engine error.

### Privacy
- Local transcript processing only
- No telemetry
- No network analytics
- No model calls
- No external database or server

### Platform
- Windows 10/11
- Claude Code 2.1.317+

### License
- PolyForm Noncommercial 1.0.0: free for noncommercial use; commercial use is not permitted

### Tests
- 61 tests, all on made-up data. Whole-history checks (totals against a separate count, duplicates, corrupt rows, project detection) run on a synthetic history.
- Two further tests need a private fixture built from a machine's own transcripts. Without it they are reported as skipped, not as passed.

### Notes
- Next-message costs are API-price-equivalent estimates, not charges to your Claude subscription.
