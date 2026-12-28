# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## [1.2.0] - 2026-12-28

### Added

- **Grouped panels.** While browsing, the Skill and MCP lists are grouped by
  the capsule each row already carries — a skill's `source`
  (`project-dsh` / `project-agents` / `custom` / `user-dsh` / `user-agents` /
  `bundled`, then `runtime` and any other source alphabetically) and a server's
  `origin` (`profile` / `preset` / `未登记`) — and that capsule becomes the
  group's title. Groups come from the rows shown, so an empty one never renders;
  a single group is a flat list; a search query flattens the list again and puts
  the capsule back on every row. Headers stick to the top of the scrolling body,
  collapse on click (remembered per panel kind in `localStorage`), and carry a
  tri-state box that switches the whole group in one request (a disabled server
  row is counted but never flipped).
- `group` config (default `true`): `false` restores the flat lists.
- Unit tests for the grouping rules (`test/client.mjs`, run by `npm test`).

### Changed

- Support for DSH **0.4.x** (verified on `0.4.0-rc.1`). `engines.dsh` and the
  optional `@deepseek-ai/dsh-tools` peer dependency are widened to
  `>=0.2.0-rc.2 <0.5.0-0`; the former `<0.4.0-0` upper bound made the DSH
  0.4.0 loader reject the bundle as `incompatible-version`. Checked against the
  0.4.0 upgrade guides and source: the host APIs used here (`ctx.tools`
  registrations / `restrict` / `guard`, `agent/created`, `agentPresets`,
  `skills`, `systemPrompt`, `webServer`) and the client APIs
  (`conversation.input.left`, `locale.register`, `ModuleLoader`, UI
  primitives and theme tokens) are unchanged, so no host or browser logic
  changes were needed.

## [1.1.1] - 2026-12-22

### Fixed

- Directory preset rules (`rules`) were skipped for blank sessions created
  from the DSH 0.3.0 GUI (fixed and tested against `0.3.0-rc.4`). Since the
  "unrecorded-session-preset" change such a blank carries no
  `header.agentPreset` and a null `agentPreset` projection until its first
  turn; the explicit-request guard read that as "preset picked by hand". Only
  a recorded, non-default preset now counts as an explicit request.

## [1.1.0] - 2026-12-14

### Added

- Support for DSH **0.3.x** (tested on `0.3.0-rc.1`) while keeping backward
  compatibility with DSH 0.2.x (`engines.dsh` and `peerDependencies` widened to
  `>=0.2.0-rc.2 <0.4.0-0`).
- Discovery of MCP servers managed by `@deepseek-ai/dsh-mcp-manager`
  (`ctx.mcpManager.list()`) and `@deepseek-ai/dsh-mcp-manager/server` rows
  (including disabled rows), alongside standalone `@deepseek-ai/dsh-mcp-client`
  rows.
- Hot-attachment to already-running sessions via `ctx.agents.list()` when the
  plugin activates or reloads without a restart (without switching their preset),
  plus clean teardown of restrictions, guards, and shadows on plugin unload.
- Package `./icon` export in `package.json` matching current DSH bundle metadata
  conventions.

### Changed

- Replaced removed `ctx.tools.schemas()` calls (removed in DSH 0.2.3-alpha.2 /
  0.3.0 with root tool registries) with a layered lookup:
  `ctx.tools.registrations.getAll()` (covering both Native and PTC roots), then
  `ctx.tools.getAll()`, then legacy `ctx.tools.schemas()`.
- Prefer `agentPresets.presetForSession()` and `agents.turnBoundaryOf()` over
  the deprecated `sessionProjections.stateOf()` API (with fallback for 0.2.x),
  avoiding deprecation warnings in DSH 0.3.0.
- Declared `auth: 'required'` on `/dsh-capability-scope/*` and enforced owner
  peer access (`peer.principal.kind === 'owner'`, returning `403` to non-owner
  peers such as LiveShare viewers).
- Also read tool definitions from the session preset's standing scope so hidden
  preset tools keep their descriptions in the panel.

## [1.0.3] - 2026-11-22

### Fixed

- The composer triggers disappeared on DSH 0.2.2: the browser half positioned
  its panel with `useAnchoredPosition`, which the platform removed when it moved
  floating panels to CSS anchors, so the slot component threw on its first
  render and its entry retired from the composer row. The panel now positions
  itself with `anchor-name` / `position-anchor` / `anchor()`, plus
  `@position-try` fallbacks that flip it below the trigger near the top of the
  window and pin it to both margins when the window is too narrow. No platform
  JavaScript positioning API is used any more, so the bundle keeps working on
  the versions that still have the old hook.

## [1.0.2] - 2026-10-26

### Fixed

- The directory preset is no longer selected while the host is still creating
  the session, which could switch the preset too early.

## [1.0.1] - 2026-10-23

### Fixed

- A session restored from disk with no running agent no longer shows the `MCP`
  and `Skill` loading placeholders forever. After an 8-second grace the
  placeholders are hidden and the retry slows from every 2 seconds to every 6,
  so the triggers still come back within seconds once a message resumes the
  agent.

## [1.0.0] - 2026-10-23

First public release.

### Added

- Composer buttons `MCP n/m` and `Skill n/m` with per-session panels.
- MCP server switches covering profile and agent-preset servers; hidden tools are
  restricted and guarded, and the server's prompt sections are removed.
- Per-server MCP tool filter, falling back to the row's `toolFilter`.
- Skill switches through session-scoped shadow skills, with the `/` menu refreshed
  on change.
- Per-workspace memory of switches, tool filters, and the last selected preset.
- `rules`, `defaultOff`, `remember`, `locked`, `enforceGuard`, `memoryPath`, and
  `echoToConsole` configuration.
- Bundle patch for `dsh plugin add`, Plugin Manager title, description, and icon.

### Changed

- While a session's agent is still resuming, the composer shows greyed-out
  `MCP` and `Skill` placeholders with a loading spinner instead of nothing, so
  the row no longer jumps when the counts arrive.

[1.2.0]: https://github.com/watertao/dsh-capability-scope/releases/tag/v1.2.0
[1.1.0]: https://github.com/watertao/dsh-capability-scope/releases/tag/v1.1.0
[1.0.3]: https://github.com/watertao/dsh-capability-scope/releases/tag/v1.0.3
[1.0.2]: https://github.com/watertao/dsh-capability-scope/releases/tag/v1.0.2
[1.0.1]: https://github.com/watertao/dsh-capability-scope/releases/tag/v1.0.1
[1.0.0]: https://github.com/watertao/dsh-capability-scope/releases/tag/v1.0.0
