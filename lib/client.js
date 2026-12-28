// dsh-capability-scope — BROWSER half.
//
// One seat, `conversation.input.left`, which the composer renders right after
// the permission and plan controls. It holds two triggers, `MCP 3/12` and
// `Skill 4/5`, each opening its own panel:
//
//   MCP     — one switch per server (profile rows and the session preset's
//             rows); a server row expands into its tools, each a checkbox of
//             the per-workspace tool filter.
//   Skill   — one switch per skill (name, the source its provider reported,
//             description, and folder).
//
// A list longer than 13 rows gets a filter box under the title divider, using
// the same Input search as the tool pane.
//
// Every change posts to the host and re-renders from the response, so the
// panel always shows what the host installed. The host also records the change
// as the workspace's memory, which the next session there starts from.
//
// While browsing (no query), rows are grouped by the capsule each already
// carries — a skill's `source`, a server's `origin` — and that capsule becomes
// the group's title. Groups come from the rows shown, so an empty one never
// renders; one group alone is a flat list. A query flattens the list again and
// puts the capsule back on every row, as the composer's "/" menu does. The
// header's tri-state box switches the whole group in one post.
//
// Visual language follows the native composer controls: a trigger copies the
// permission-mode trigger (28px capsule, 13px/500, hover fill) and shows its
// count in the caption tone of the model trigger's effort text; the panel
// copies the Menu card (16px radius, no border, menu surface + backdrop blur,
// prominent elevation). Controls are the shared primitives (Switch, Checkbox,
// Input, Tag, StateDot, Button, Tooltip), reached through the platform
// module table. Hover text uses the Tooltip bubble the composer's "+" uses,
// not the browser's native title box.
//
window.__ModuleLoader__.load({
  id: 'dsh-capability-scope',
  factory: (require) => {
    const React = require('react')
    const { createPortal } = require('react-dom')
    const {
      Button, Checkbox, IconChevronDownOutlineRegular, IconChevronLeftOutlineRegular, IconChevronRightOutlineRegular,
      IconSearchOutlineRegular,
      Input, StateDot, Switch, Tag, Tooltip, useDismissOnOutsidePointer,
    } = require('@deepseek-ai/dsh-client-ui-primitives')
    const { useState, useEffect, useCallback, useRef } = React
    const h = React.createElement

    const NS = 'capability-scope'
    const API = '/dsh-capability-scope'
    const POLL_MS = 30000
    // A freshly started GUI restores the default session on the client before
    // the host resumes its agent, so the first read answers live:false. Retry
    // at this pace until the agent appears, then fall back to the slow poll.
    const PENDING_RETRY_MS = 2000
    // How long live:false may be read as "the agent is still coming up". A
    // session restored from disk with no running agent stays live:false until
    // its next message, so the loading placeholders must not spin forever.
    const PENDING_GRACE_MS = 8000
    // Past the grace, keep retrying at this slower pace, so a message that
    // resumes the agent still brings the triggers back within seconds.
    const IDLE_RETRY_MS = 6000
    // A list longer than this gets a filter box under the title divider.
    const LIST_FILTER_AT = 13
    // Grouping: known values keep the panel's own order (the skill registry's
    // precedence; the MCP origins as the Tag shows them today). Anything else
    // — a source another provider invents, or null for a hidden skill whose
    // source could not be read back — follows alphabetically, null last.
    const SOURCE_RANK = ['project-dsh', 'project-agents', 'custom', 'user-dsh', 'user-agents', 'bundled', 'runtime']
    const ORIGIN_RANK = ['profile', 'preset', 'inferred']
    // Collapsed groups are a view preference, kept per panel kind.
    const COLLAPSED_KEY = 'dsh:collapsed:'

    // ---------------------------------------------------------------- i18n

    const zh = {
      mcp: 'MCP',
      skill: 'Skill',
      mcpTitle: '选择注入本会话的 MCP 服务器与工具',
      skillTitle: '选择注入本会话的 Skill',
      noServers: '当前 profile 与 preset 都没有配置 MCP 服务器。',
      noSkills: '没有可用的 Skill。',
      skillsUnavailable: '当前会话没有 Skill 服务。',
      originProfile: 'profile',
      originPreset: 'preset',
      originInferred: '未登记',
      stateConnected: '已连接',
      stateStarting: '启动中',
      stateNoTools: '已启动，未连接',
      stateFailed: '挂载失败',
      stateDisabled: '已停用',
      stateUnmounted: '未挂载',
      toolsKept: '{kept}/{total} 个工具',
      filterConfig: '使用配置中的 toolFilter',
      filterWorkspace: '使用本工作区的过滤规则',
      expand: '查看工具',
      back: '返回',
      search: '搜索工具',
      filterMcp: '过滤 MCP 服务器',
      filterSkill: '过滤 Skill',
      noMatches: '没有匹配的条目。',
      selectAll: '全选',
      selectNone: '全不选',
      resetFilter: '恢复默认',
      allOn: '全部开启',
      allOff: '全部关闭',
      resetDefault: '恢复默认',
      switchServer: '为本会话开启或关闭 {name}',
      switchSkill: '为本会话开启或关闭 Skill {name}',
      toggleGroup: '整组开启或关闭 {name}',
      disabledRow: '该服务器的配置行已停用，无法开启',
      notLive: '会话尚未运行。',
      lockedMcp: '已锁定：只显示，不能改。MCP 工具由配置的 toolFilter 决定。',
      lockedSkill: '已锁定：只显示，不能改。有哪些 Skill 由配置的 skill 目录决定。',
    }
    const en = {
      mcp: 'MCP',
      skill: 'Skill',
      mcpTitle: 'Choose the MCP servers and tools injected into this session',
      skillTitle: 'Choose the skills injected into this session',
      noServers: 'Neither the profile nor the preset configures an MCP server.',
      noSkills: 'No skills available.',
      skillsUnavailable: 'This session has no skill service.',
      originProfile: 'profile',
      originPreset: 'preset',
      originInferred: 'unlisted',
      stateConnected: 'connected',
      stateStarting: 'starting',
      stateNoTools: 'up, not connected',
      stateFailed: 'mount failed',
      stateDisabled: 'disabled',
      stateUnmounted: 'not mounted',
      toolsKept: '{kept}/{total} tools',
      filterConfig: 'Using the toolFilter from configuration',
      filterWorkspace: "Using this workspace's filter",
      expand: 'Show tools',
      back: 'Back',
      search: 'Search tools',
      filterMcp: 'Filter MCP servers',
      filterSkill: 'Filter skills',
      noMatches: 'No matches.',
      selectAll: 'Select all',
      selectNone: 'Select none',
      resetFilter: 'Reset',
      allOn: 'All on',
      allOff: 'All off',
      resetDefault: 'Back to default',
      switchServer: 'Switch {name} on or off for this session',
      switchSkill: 'Switch skill {name} on or off for this session',
      toggleGroup: 'Switch every {name} entry on or off',
      disabledRow: "This server's configuration row is disabled",
      notLive: 'The session is not running yet.',
      lockedMcp: 'Locked: shown read-only. MCP tools come from the configured toolFilter.',
      lockedSkill: 'Locked: shown read-only. Skills come from the configured skill directories.',
    }

    const STATE_KEY = {
      connected: 'stateConnected', starting: 'stateStarting', 'no-tools': 'stateNoTools',
      failed: 'stateFailed', disabled: 'stateDisabled', unmounted: 'stateUnmounted',
    }
    const STATE_DOT = {
      connected: 'done', starting: 'idle', 'no-tools': 'warning', failed: 'error', disabled: 'idle', unmounted: 'idle',
    }
    const ORIGIN_KEY = { profile: 'originProfile', preset: 'originPreset', inferred: 'originInferred' }

    // ----------------------------------------------------------------- api

    async function request(url, init) {
      const res = await fetch(url, Object.assign({ cache: 'no-store' }, init))
      const data = await res.json().catch(() => null)
      if (!res.ok) throw new Error((data && data.error) || 'HTTP ' + res.status)
      return data
    }

    // ------------------------------------------------------------ grouping

    /**
     * Group rows by a key in `rank` order. A key outside `rank` follows the
     * known ones alphabetically, and a null key (a hidden skill whose source
     * could not be read back) goes last. Rows keep their incoming order inside
     * a group. Only keys with rows appear, so an empty group cannot exist: a
     * group the filter empties is simply not rendered.
     * @template T
     * @param {T[]} rows - the rows shown.
     * @param {(row: T) => string | null} keyOf - the row's capsule value.
     * @param {string[]} rank - known keys in display order.
     * @returns {{ key: string | null, items: T[], total: number }[]}
     */
    function groupRows(rows, keyOf, rank) {
      const by = new Map()
      for (const row of rows) {
        const key = keyOf(row)
        if (!by.has(key)) by.set(key, [])
        by.get(key).push(row)
      }
      const position = (key) => { const at = rank.indexOf(key); return at === -1 ? rank.length : at }
      return [...by.entries()]
        .map(([key, items]) => ({ key, items, total: items.length }))
        .sort((left, right) => position(left.key) - position(right.key)
          || (left.key === null) - (right.key === null)
          || String(left.key ?? '').localeCompare(String(right.key ?? '')))
    }

    /**
     * `groupRows`, or no groups at all when fewer than two would show: one
     * group is a flat list with the capsule on each row.
     * @template T
     * @param {T[]} rows - the rows shown.
     * @param {(row: T) => string | null} keyOf - the row's capsule value.
     * @param {string[]} rank - known keys in display order.
     * @returns {{ grouped: boolean, groups: { key: string | null, items: T[], total: number }[] }}
     */
    function partition(rows, keyOf, rank) {
      const groups = groupRows(rows, keyOf, rank)
      return groups.length >= 2 ? { grouped: true, groups } : { grouped: false, groups: [] }
    }

    /** Which groups the person collapsed in this panel kind; `{}` when storage is unavailable. */
    function loadCollapsed(kind) {
      try {
        const raw = localStorage.getItem(COLLAPSED_KEY + kind)
        const parsed = raw === null ? {} : JSON.parse(raw)
        return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
      } catch {
        return {}
      }
    }

    function saveCollapsed(kind, value) {
      try { localStorage.setItem(COLLAPSED_KEY + kind, JSON.stringify(value)) } catch { /* no storage: a view preference may be lost */ }
    }

    // -------------------------------------------------------------- styles

    const STYLE_ID = 'dsh-capability-scope-style'
    const CSS = `
.dcs-trigger {
  display: inline-flex; align-items: center; gap: 4px; min-width: 0; max-width: 260px;
  height: 28px; padding: 0 4px 0 8px; border: none; border-radius: 24px; outline: none;
  background: transparent; color: var(--dsw-alias-label-secondary);
  font: inherit; font-size: 13px; line-height: 20px; font-weight: 500; cursor: pointer; white-space: nowrap;
}
.dcs-trigger:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
/* The panel follows its trigger through CSS anchor positioning (the platform
   removed the JavaScript measurement hook in DSH 0.2.2): one anchor name per
   kind, so the open panel picks the trigger it belongs to. */
.dcs-trigger[data-kind='mcp'] { anchor-name: --dcs-mcp-anchor; }
.dcs-trigger[data-kind='skills'] { anchor-name: --dcs-skill-anchor; }
/* Placeholder while the session's view loads: same footprint, greyed out. */
.dcs-trigger:disabled, .dcs-trigger:disabled .dcs-chevron {
  color: var(--dsw-alias-label-tertiary); cursor: default;
}
.dcs-trigger:focus-visible { box-shadow: 0 0 0 2px var(--dsw-alias-border-l3); }
.dcs-triggers { display: inline-flex; align-items: center; gap: 2px; }
/* The count takes the caption tone of the model trigger's effort text. */
.dcs-trigger-num { color: var(--dsw-alias-label-caption); font-variant-numeric: tabular-nums; }
.dcs-chevron { display: inline-flex; flex: 0 0 auto; color: var(--dsw-alias-label-caption); transition: transform 120ms ease; }
.dcs-chevron-open { transform: rotate(180deg); }

.dcs-panel {
  position: fixed; z-index: 1100; box-sizing: border-box; width: 400px; max-width: calc(100vw - 16px);
  /* Above its trigger, start-aligned, kept inside the layout viewport — the CSS
     anchor equivalent of the old measured placement, including the 8px margin. */
  position-anchor: var(--dcs-panel-anchor, --dcs-mcp-anchor);
  left: max(8px, anchor(left));
  bottom: calc(anchor(top) + 6px);
  /* A trigger near the top of the window flips the panel below itself; a
     window too narrow for 400px pins the panel to both margins instead. */
  position-try-fallbacks: --dcs-panel-below, --dcs-panel-window;
  display: flex; flex-direction: column; padding: 6px; border: 0; border-radius: 16px;
  /* Never taller than the window; the body scrolls instead (it already caps
     itself at 52vh, this is the outer bound when the window is short). */
  max-height: calc(100dvh - 24px);
  background: var(--dsw-specific-menu); backdrop-filter: var(--dsw-menu-backdrop-filter);
  --dsw-elevation-stroke-color: var(--dsw-alias-border-l1); box-shadow: var(--dsw-elevation-prominent);
  --dsh-scrollbar-thumb: var(--dsw-alias-scrollbar-bg-l2); --dsh-scrollbar-thumb-hover: var(--dsw-alias-scrollbar-hover-l2);
  color: var(--dsw-alias-label-primary); font-size: 13px; line-height: 20px;
}
@position-try --dcs-panel-below {
  top: calc(anchor(bottom) + 6px);
  bottom: auto;
}
@position-try --dcs-panel-window {
  left: 8px;
  right: 8px;
  width: auto;
}
.dcs-head { display: flex; align-items: baseline; gap: 6px; padding: 4px 8px 2px; font-weight: 500; }
/* Same rule as the footer's top border. */
.dcs-divider { height: 0; margin: 4px 0; border-top: 1px solid var(--dsw-alias-border-l1); }
.dcs-body { overflow-y: auto; max-height: min(52vh, 440px); }
.dcs-row {
  display: flex; align-items: center; gap: 8px; min-height: 34px; padding: 6px 8px; border-radius: 8px;
  box-sizing: border-box;
}
.dcs-row:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dcs-row-main { display: flex; flex-direction: column; flex: 1 1 auto; min-width: 0; }
.dcs-row-title { display: flex; align-items: center; gap: 6px; min-width: 0; }
.dcs-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dcs-name-off { color: var(--dsw-alias-label-tertiary); }
.dcs-sub { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dcs-count { flex: 0 0 auto; font-size: 12px; color: var(--dsw-alias-label-caption); font-variant-numeric: tabular-nums; white-space: nowrap; }
.dcs-sub-warn { color: var(--dsw-alias-state-warn-primary, var(--dsw-alias-label-tertiary)); }
.dcs-expander {
  display: inline-flex; align-items: center; justify-content: center; flex: 0 0 auto;
  width: 22px; height: 22px; padding: 0; border: none; border-radius: 6px; background: transparent;
  color: var(--dsw-alias-label-caption); cursor: pointer;
}
.dcs-expander:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-secondary); }
.dcs-back {
  display: inline-flex; align-items: center; justify-content: center; flex: 0 0 auto; align-self: center;
  width: 22px; height: 22px; margin-left: -4px; padding: 0; border: none; border-radius: 6px; background: transparent;
  color: var(--dsw-alias-label-secondary); cursor: pointer;
}
.dcs-back:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dcs-search { padding: 2px 4px 4px; }
.dcs-search > * { width: 100%; box-sizing: border-box; }
.dcs-search-note { padding: 0 8px 4px; }
.dcs-tools-list { display: flex; flex-direction: column; gap: 2px; padding: 0 8px; }
.dcs-tool { display: flex; align-items: center; min-height: 26px; font-size: 12px; }
.dcs-foot {
  display: flex; flex-direction: column; gap: 6px; margin-top: 4px; padding: 8px 8px 4px;
  border-top: 1px solid var(--dsw-alias-border-l1);
}
.dcs-foot-actions { display: flex; gap: 4px; flex-wrap: wrap; align-items: center; }
.dcs-note { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); }
/* The locked notice sits under the footer buttons and must not outweigh them:
   one size down and one tone down (tertiary → caption). */
.dcs-note-locked { font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-caption); }
/* The skill's folder, under its description. */
.dcs-path { color: var(--dsw-alias-label-caption); }
/* A disabled control gets no hover events, so its bubble anchors on this
   wrapper and the control lets the pointer through. */
.dcs-tip-anchor { display: inline-flex; flex: 0 0 auto; }
.dcs-tip-anchor > :disabled { pointer-events: none; }
.dcs-note-error { color: var(--dsw-alias-state-error-primary, var(--dsw-alias-label-secondary)); }
.dcs-empty { padding: 10px 8px; font-size: 12px; color: var(--dsw-alias-label-tertiary); }
.dcs-busy { opacity: .6; pointer-events: none; }
/* ── Groups: the row's own capsule promoted to a section title ─────────── */
.dcs-group { display: flex; flex-direction: column; }
.dcs-group + .dcs-group { margin-top: 2px; }
/* The header sticks to the top of the scrolling body. The panel itself is the
   menu surface at 94% over a blur, so rows would show through a header that
   used it alone: the same colour layered on an opaque base hides them. */
.dcs-gh {
  position: sticky; top: 0; z-index: 2; display: flex; align-items: center; gap: 4px;
  min-height: 28px; padding: 0 6px 0 2px; box-sizing: border-box; border-radius: 6px 6px 0 0;
  background: linear-gradient(var(--dsw-specific-menu), var(--dsw-specific-menu)), var(--dsw-alias-bg-layer-1, #fff);
  border-bottom: 1px solid var(--dsw-alias-border-l1);
}
.dcs-gh-btn {
  display: flex; align-items: center; gap: 6px; flex: 1 1 auto; min-width: 0; height: 28px; padding: 0 4px 0 0;
  border: 0; border-radius: 6px; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer;
}
.dcs-gh-btn:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dcs-gh-btn:focus-visible { box-shadow: 0 0 0 2px var(--dsw-alias-border-l3); outline: none; }
.dcs-gh-chev { display: inline-flex; flex: 0 0 auto; color: var(--dsw-alias-label-caption); transition: transform 120ms ease; }
.dcs-gh-chev-open { transform: rotate(90deg); }
.dcs-gh-count { flex: 0 0 auto; font-size: 12px; color: var(--dsw-alias-label-caption); font-variant-numeric: tabular-nums; }
/* The box stays quiet until the header is hovered or focused, or the group is
   not all off. Checkbox renders <label><span.control>…</span><span>{label}</span>
   </label>: its label text names the box for assistive tech and is hidden from
   sight here, so the header reads as title + count + box. */
.dcs-gh-check { position: relative; display: inline-flex; flex: 0 0 auto; opacity: .55; transition: opacity 120ms ease; }
.dcs-gh:hover .dcs-gh-check, .dcs-gh-check:focus-within, .dcs-gh-check[data-state='all'], .dcs-gh-check[data-state='mixed'] { opacity: 1; }
.dcs-gh-check > label > span:last-child { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
/* Rows under a header sit past the chevron. */
.dcs-row-grouped { padding-left: 10px; }
`

    function installStyle() {
      if (document.getElementById(STYLE_ID)) return () => {}
      const el = document.createElement('style')
      el.id = STYLE_ID
      el.textContent = CSS
      document.head.appendChild(el)
      return () => el.remove()
    }

    // ------------------------------------------------------------- tooltip

    /**
     * Put DSH's hover bubble on an element. Inside the panel the bubble must
     * portal: the panel's backdrop-filter makes it the containing block of
     * fixed-position children, so an in-place bubble would land offset by the
     * panel's own position.
     * @param {string | undefined} label - bubble text; none leaves the element bare.
     * @param child - one element that takes a ref and mouse handlers.
     * @param options - Tooltip props overriding the defaults (above, 500ms, portal).
     */
    function tip(label, child, options) {
      if (!label) return child
      // An older platform without the primitive keeps the native box.
      if (Tooltip === undefined) return React.cloneElement(child, { title: label })
      return h(Tooltip, Object.assign({ label, side: 'top', delayMs: 500, portal: true }, options), child)
    }

    /** `tip` for a Switch or button that may be disabled (see .dcs-tip-anchor). */
    const tipControl = (label, control) => tip(label, h('span', { className: 'dcs-tip-anchor' }, control))

    // --------------------------------------------------------------- parts

    /**
     * The drilled pane of one server: its tools as filter checkboxes. It
     * replaces the server list inside the same card, like the model menu's
     * second level, and `<` returns to the list.
     */
    function ToolPane({ server, t, apply, busy, locked, error, onBack }) {
      const [query, setQuery] = useState('')
      const needle = query.trim().toLowerCase()
      const shown = needle === ''
        ? server.tools
        : server.tools.filter((tool) => tool.short.toLowerCase().includes(needle) || tool.description.toLowerCase().includes(needle))
      const kept = server.tools.filter((tool) => tool.kept).map((tool) => tool.name)
      const post = (allow) => apply({ filter: { server: server.serverName, allow } })
      const setMany = (names, on) => {
        const next = new Set(kept)
        for (const toolName of names) {
          if (on) next.add(toolName)
          else next.delete(toolName)
        }
        post([...next].sort())
      }
      return h(React.Fragment, null,
        h('div', { className: 'dcs-head' },
          tip(t('back'), h('button', { type: 'button', className: 'dcs-back', 'aria-label': t('back'), onClick: onBack },
            h(IconChevronLeftOutlineRegular, null))),
          h('span', { className: 'dcs-name' }, server.serverName),
          tip(t('toolsKept', { kept: kept.length, total: server.tools.length }), h('span', { className: 'dcs-trigger-num' },
            '(' + kept.length + '/' + server.tools.length + ')')),
        ),
        h('div', { className: 'dcs-divider', role: 'separator' }),
        h('div', { className: 'dcs-search' },
          h(Input, {
            icon: h(IconSearchOutlineRegular, null),
            placeholder: t('search'),
            value: query,
            onChange: (event) => setQuery(event.target.value),
          }),
        ),
        server.filterSource !== null
          ? h('div', { className: 'dcs-note dcs-search-note' }, t(server.filterSource === 'workspace' ? 'filterWorkspace' : 'filterConfig'))
          : null,
        h('div', { className: 'dcs-body dcs-tools-list' + (busy ? ' dcs-busy' : '') },
          shown.map((tool) => h(React.Fragment, { key: tool.name }, tip(tool.description || tool.short, h('div', { className: 'dcs-tool' },
            h(Checkbox, {
              checked: tool.kept,
              disabled: locked,
              label: tool.short,
              onChange: (next) => setMany([tool.name], next),
            }),
          ), { maxWidth: 320 }))),
        ),
        h('div', { className: 'dcs-foot' },
          h('div', { className: 'dcs-foot-actions' },
            h(Button, { size: 'sm', disabled: busy || locked, onClick: () => setMany(shown.map((tool) => tool.name), true) }, t('selectAll')),
            h(Button, { size: 'sm', disabled: busy || locked, onClick: () => setMany(shown.map((tool) => tool.name), false) }, t('selectNone')),
            h(Button, { size: 'sm', disabled: busy || locked || server.filterSource !== 'workspace', onClick: () => post(null) }, t('resetFilter')),
          ),
          locked ? h('div', { className: 'dcs-note dcs-note-locked' }, t('lockedMcp')) : null,
          error ? h('div', { className: 'dcs-note dcs-note-error' }, error) : null,
        ),
      )
    }

    // `grouped`: the row sits under a header that already carries its origin,
    // so the Tag is left out and the row indents past the header's chevron.
    function ServerRow({ server, t, apply, locked, onDrill, grouped = false }) {
      const keptCount = server.tools.filter((tool) => tool.kept).length
      const total = server.tools.length
      const usable = server.state === 'connected'
      // One line per server: the kept/total count, or the state when the
      // server cannot serve tools, follows the origin tag in parentheses.
      const detail = usable ? keptCount + '/' + total : t(STATE_KEY[server.state] || 'stateUnmounted')
      const canSwitch = !locked && (server.enabled || server.on)
      return h('div', { className: 'dcs-row' + (grouped ? ' dcs-row-grouped' : '') },
        total > 0
          ? tip(t('expand'), h('button', {
              type: 'button', className: 'dcs-expander',
              'aria-label': t('expand'),
              onClick: onDrill,
            }, h(IconChevronRightOutlineRegular, null)))
          : h('span', { className: 'dcs-expander', 'aria-hidden': 'true' }),
        h('div', { className: 'dcs-row-main' },
          h('div', { className: 'dcs-row-title' },
            h(StateDot, { state: STATE_DOT[server.state] || 'idle', size: 8 }),
            h('span', { className: 'dcs-name' + (server.on ? '' : ' dcs-name-off') }, server.serverName),
            grouped ? null : h(Tag, { tone: server.origin === 'preset' ? 'info' : 'neutral' }, t(ORIGIN_KEY[server.origin] || 'originInferred')),
            tip(usable ? t('toolsKept', { kept: keptCount, total }) : undefined, h('span', {
              className: 'dcs-count' + (usable || !server.enabled ? '' : ' dcs-sub-warn'),
            }, '(' + detail + ')')),
          ),
        ),
        tipControl(locked ? t('lockedMcp') : canSwitch ? t('switchServer', { name: server.serverName }) : t('disabledRow'), h(Switch, {
          checked: server.on && server.enabled,
          disabled: !canSwitch,
          label: t('switchServer', { name: server.serverName }),
          onChange: (next) => apply({ toggleServer: { name: server.serverName, on: next } }),
        })),
      )
    }

    // Three lines: name, description, and the folder it was loaded from (none
    // for a runtime skill). Both lower lines truncate; the bubble has them whole.
    function SkillRow({ skill, t, apply, locked, grouped = false }) {
      const whole = [skill.description, skill.path].filter(Boolean).join('\n')
      return tip(whole, h('div', { className: 'dcs-row' + (grouped ? ' dcs-row-grouped' : '') },
        h('div', { className: 'dcs-row-main' },
          h('div', { className: 'dcs-row-title' },
            h('span', { className: 'dcs-name' + (skill.on ? '' : ' dcs-name-off') }, skill.name),
            !grouped && skill.source ? h(Tag, { tone: 'neutral' }, skill.source) : null,
          ),
          skill.description ? h('span', { className: 'dcs-sub' }, skill.description) : null,
          skill.path ? h('span', { className: 'dcs-sub dcs-path' }, skill.path) : null,
        ),
        tipControl(locked ? t('lockedSkill') : t('switchSkill', { name: skill.name }), h(Switch, {
          checked: skill.on,
          disabled: locked,
          label: t('switchSkill', { name: skill.name }),
          onChange: (next) => apply({ toggleSkill: { name: skill.name, on: next } }),
        })),
      ), { maxWidth: 360 })
    }

    /**
     * One group's title row: the rows' capsule as a Tag, the group's on/total,
     * and a tri-state box that switches every row the box can reach in one
     * post. `state` is 'all', 'none' or 'mixed' over those rows. The title
     * button collapses the group; `id` names the surrounding role="group".
     */
    function GroupHeader({ id, label, tone, count, state, collapsed, disabled, onToggle, onCheck, t }) {
      return h('div', { className: 'dcs-gh' },
        h('button', { type: 'button', className: 'dcs-gh-btn', id, 'aria-expanded': !collapsed, onClick: onToggle },
          h('span', { className: 'dcs-gh-chev' + (collapsed ? '' : ' dcs-gh-chev-open'), 'aria-hidden': 'true' },
            h(IconChevronRightOutlineRegular, null)),
          h(Tag, { tone }, label)),
        h('span', { className: 'dcs-gh-count' }, count),
        h('span', { className: 'dcs-gh-check', 'data-state': state },
          h(Checkbox, {
            checked: state === 'all',
            indeterminate: state === 'mixed',
            disabled,
            label: t('toggleGroup', { name: label }),
            onChange: onCheck,
          })),
      )
    }

    function Panel({ view, t, kind, apply, busy, error, panelRef, style }) {
      // The server whose tools are drilled into; null shows the list.
      const [drilled, setDrilled] = useState(null)
      const [query, setQuery] = useState('')
      const mcp = view.mcp
      const drilledServer = drilled === null ? undefined : mcp.servers.find((server) => server.serverName === drilled)
      // Escape backs out of the drilled pane first; the trigger's own Escape
      // handler closes the panel from the list.
      useEffect(() => {
        if (drilledServer === undefined) return undefined
        const onKey = (event) => {
          if (event.key !== 'Escape') return
          event.stopImmediatePropagation()
          setDrilled(null)
        }
        document.addEventListener('keydown', onKey, true)
        return () => document.removeEventListener('keydown', onKey, true)
      }, [drilledServer])
      // Collapsed groups outlive the panel: read on mount, keep on change.
      const [collapsed, setCollapsed] = useState(() => loadCollapsed(kind))
      useEffect(() => saveCollapsed(kind, collapsed), [kind, collapsed])
      const skills = view.skills
      const locked = view.locked === true
      const counts = kind === 'mcp' ? mcp.counts : skills.counts
      // 13 rows fit without a filter; longer lists get one under the divider.
      const filterable = (kind === 'mcp' ? mcp.servers.length : skills.items.length) > LIST_FILTER_AT
      const needle = filterable ? query.trim().toLowerCase() : ''
      const match = (...values) => needle === ''
        || values.some((value) => typeof value === 'string' && value.toLowerCase().includes(needle))
      const shownServers = mcp.servers.filter((server) => match(server.serverName))
      const shownSkills = skills.items.filter((skill) => match(skill.name, skill.description, skill.path, skill.source))
      // Groups only while browsing: a query flattens the list and the capsule
      // returns to each row. `view.group === false` turns grouping off.
      const grouping = view.group !== false && needle === ''
      const mcpGroups = grouping ? partition(shownServers, (server) => server.origin, ORIGIN_RANK) : { grouped: false, groups: [] }
      const skillGroups = grouping ? partition(shownSkills, (skill) => skill.source, SOURCE_RANK) : { grouped: false, groups: [] }
      const toggleCollapsed = (key) => setCollapsed((current) => ({ ...current, [String(key)]: !current[String(key)] }))
      /** The off list after switching `rows` to `on`, starting from the rows off now. */
      const offList = (all, isOff, nameOf, rows, on) => {
        const off = new Set(all.filter(isOff).map(nameOf))
        for (const row of rows) {
          if (on) off.delete(nameOf(row))
          else off.add(nameOf(row))
        }
        return [...off].sort()
      }
      // The group box reaches only rows a switch can flip: a disabled
      // configuration row counts in the total but never enters the post.
      const switchGroup = (rows, on) => kind === 'mcp'
        ? apply({ mcpOff: offList(mcp.servers, (server) => !server.on, (server) => server.serverName, rows.filter((server) => server.enabled), on) })
        : apply({ skillsOff: offList(skills.items, (skill) => !skill.on, (skill) => skill.name, rows, on) })
      const groupState = (rows, isOn, canSwitch) => {
        const switchable = rows.filter(canSwitch)
        const on = switchable.filter(isOn).length
        return {
          on: rows.filter(isOn).length,
          switchable: switchable.length,
          state: on === switchable.length ? 'all' : on === 0 ? 'none' : 'mixed',
        }
      }
      /** One group: its header, then its rows unless collapsed. */
      const groupBlock = (key, label, tone, rows, renderRows, summary, onCheck) => {
        const id = 'dcs-gh-' + kind + '-' + String(key ?? 'unlisted')
        const isCollapsed = collapsed[String(key)] === true
        return h('div', { key: id, className: 'dcs-group', role: 'group', 'aria-labelledby': id },
          h(GroupHeader, {
            id, label, tone, count: summary.on + '/' + rows.length, state: summary.state,
            collapsed: isCollapsed, disabled: locked || summary.switchable === 0,
            onToggle: () => toggleCollapsed(key), onCheck, t,
          }),
          isCollapsed ? null : renderRows(rows, true))
      }
      const serverRows = (rows, grouped) => rows.map((server) => h(ServerRow, {
        key: server.serverName, server, t, apply, locked, grouped, onDrill: () => setDrilled(server.serverName),
      }))
      const skillRows = (rows, grouped) => rows.map((skill) => h(SkillRow, { key: skill.name, skill, t, apply, locked, grouped }))
      // The footer acts on what the filter shows, like the tool pane's buttons.
      const shownServerNames = new Set(shownServers.map((server) => server.serverName))
      const enabledShownServers = shownServers.filter((server) => server.enabled).map((server) => server.serverName)
      const shownSkillNames = new Set(shownSkills.map((skill) => skill.name))
      const offServers = mcp.servers.filter((server) => !server.on).map((server) => server.serverName)
      const offSkills = skills.items.filter((skill) => !skill.on).map((skill) => skill.name)
      const turnOn = (off, shown) => off.filter((name) => !shown.has(name)).sort()
      const turnOff = (off, add) => [...new Set([...off, ...add])].sort()
      const actions = kind === 'mcp'
        ? [
            [t('allOn'), { mcpOff: turnOn(offServers, shownServerNames) }],
            [t('allOff'), { mcpOff: turnOff(offServers, enabledShownServers) }],
            [t('resetDefault'), { mcpOff: null }],
          ]
        : [
            [t('allOn'), { skillsOff: turnOn(offSkills, shownSkillNames) }],
            [t('allOff'), { skillsOff: turnOff(offSkills, shownSkillNames) }],
            [t('resetDefault'), { skillsOff: null }],
          ]

      const card = (children) => h('div', {
        ref: panelRef, className: 'dcs-panel', role: 'dialog', 'aria-label': t(kind === 'mcp' ? 'mcpTitle' : 'skillTitle'), style,
      }, children)

      if (kind === 'mcp' && drilledServer !== undefined) {
        return card(h(ToolPane, { server: drilledServer, t, apply, busy, locked, error, onBack: () => setDrilled(null) }))
      }

      return card(h(React.Fragment, null,
        h('div', { className: 'dcs-head' },
          h('span', null, t(kind === 'mcp' ? 'mcp' : 'skill')),
          h('span', { className: 'dcs-trigger-num' }, counts.on + '/' + counts.total),
        ),
        h('div', { className: 'dcs-divider', role: 'separator' }),
        filterable
          ? h('div', { className: 'dcs-search' },
              h(Input, {
                icon: h(IconSearchOutlineRegular, null),
                placeholder: t(kind === 'mcp' ? 'filterMcp' : 'filterSkill'),
                value: query,
                onChange: (event) => setQuery(event.target.value),
              }))
          : null,
        h('div', { className: 'dcs-body' + (busy ? ' dcs-busy' : '') },
          kind === 'mcp'
            ? (mcp.servers.length === 0
                ? h('div', { className: 'dcs-empty' }, t('noServers'))
                : shownServers.length === 0
                  ? h('div', { className: 'dcs-empty' }, t('noMatches'))
                  : !mcpGroups.grouped
                    ? serverRows(shownServers, false)
                    : mcpGroups.groups.map((group) => groupBlock(group.key, t(ORIGIN_KEY[group.key] || 'originInferred'), group.key === 'preset' ? 'info' : 'neutral',
                      group.items, serverRows, groupState(group.items, (server) => server.on, (server) => server.enabled), (on) => switchGroup(group.items, on))))
            : (!skills.available
                ? h('div', { className: 'dcs-empty' }, t('skillsUnavailable'))
                : skills.items.length === 0
                  ? h('div', { className: 'dcs-empty' }, t('noSkills'))
                  : shownSkills.length === 0
                    ? h('div', { className: 'dcs-empty' }, t('noMatches'))
                    : !skillGroups.grouped
                      ? skillRows(shownSkills, false)
                      : skillGroups.groups.map((group) => groupBlock(group.key, group.key ?? t('originInferred'), 'neutral',
                        group.items, skillRows, groupState(group.items, (skill) => skill.on, () => true), (on) => switchGroup(group.items, on)))),
        ),
        h('div', { className: 'dcs-foot' },
          h('div', { className: 'dcs-foot-actions' },
            actions.map(([label, body]) => h(Button, { key: label, size: 'sm', disabled: busy || locked, onClick: () => apply(body) }, label)),
          ),
          locked ? h('div', { className: 'dcs-note dcs-note-locked' }, t(kind === 'mcp' ? 'lockedMcp' : 'lockedSkill')) : null,
          // Shown only when the host refuses a change, so a failed switch is not silent.
          error ? h('div', { className: 'dcs-note dcs-note-error' }, error) : null,
        ),
      ))
    }

    let warnedMissingSessionId = false

    function CapabilityScope(props) {
      const t = props.t || ((key) => key)
      const sessionId = props.sessionId || (props.session && props.session.id) || null
      if (!sessionId && !warnedMissingSessionId) {
        warnedMissingSessionId = true
        console.warn('[dsh-capability-scope] no sessionId in slot props', Object.keys(props))
      }
      const [view, setView] = useState(null)
      // The last read failed: the host half is missing, so render nothing.
      const [absent, setAbsent] = useState(false)
      // Set once live:false has lasted long enough to mean "no agent here",
      // not "the agent is still resuming".
      const [graceOver, setGraceOver] = useState(false)
      // Which panel is open: null, 'mcp', or 'skills'.
      const [open, setOpen] = useState(null)
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState(null)
      const rootRef = useRef(null)
      const panelRef = useRef(null)
      const latest = useRef(0)

      const refresh = useCallback(async () => {
        if (!sessionId) return
        const at = ++latest.current
        try {
          const next = await request(API + '/session?id=' + encodeURIComponent(sessionId))
          if (at === latest.current) {
            setView(next)
            setAbsent(false)
          }
        } catch {
          // The host half may not be installed; render nothing.
          if (at === latest.current) {
            setView(null)
            setAbsent(true)
          }
        }
      }, [sessionId])

      const post = useCallback(async (body) => {
        if (!sessionId) return
        const at = ++latest.current
        setBusy(true)
        setError(null)
        try {
          const next = await request(API + '/session', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(Object.assign({ id: sessionId }, body)),
          })
          if (at === latest.current) setView(next)
        } catch (e) {
          if (at === latest.current) setError(String(e.message || e))
        } finally {
          if (at === latest.current) setBusy(false)
        }
      }, [sessionId])

      // Row switches post the whole resulting off list, computed from the view.
      const apply = useCallback((body) => {
        if (view === null || !view.live || view.locked === true) return
        if (body.toggleServer) {
          const off = new Set(view.mcp.servers.filter((server) => !server.on).map((server) => server.serverName))
          if (body.toggleServer.on) off.delete(body.toggleServer.name)
          else off.add(body.toggleServer.name)
          return post({ mcpOff: [...off].sort() })
        }
        if (body.toggleSkill) {
          const off = new Set(view.skills.items.filter((skill) => !skill.on).map((skill) => skill.name))
          if (body.toggleSkill.on) off.delete(body.toggleSkill.name)
          else off.add(body.toggleSkill.name)
          return post({ skillsOff: [...off].sort() })
        }
        return post(body)
      }, [view, post])

      useEffect(() => {
        refresh()
        const onVisible = () => { if (document.visibilityState === 'visible') refresh() }
        const timer = setInterval(onVisible, POLL_MS)
        document.addEventListener('visibilitychange', onVisible)
        return () => {
          clearInterval(timer)
          document.removeEventListener('visibilitychange', onVisible)
        }
      }, [refresh])

      // live:false is only transient while an agent resumes. Once an answered
      // live:false outlasts a short grace, the placeholders are dropped, so a
      // session restored from disk does not spin forever. A slow first read
      // does not count against the grace, and a new session starts it afresh.
      const pending = view === null || !view.live
      const waiting = view !== null && !view.live
      useEffect(() => {
        setGraceOver(false)
        if (!waiting) return undefined
        const timer = setTimeout(() => setGraceOver(true), PENDING_GRACE_MS)
        return () => clearTimeout(timer)
      }, [waiting, sessionId])

      // While the session's agent is not live yet — a restored default session
      // at startup, or a host half still mounting — every answered read swaps
      // `view` for a fresh object, re-arming this effect; once live, the slow
      // poll above carries on alone. Past the grace the pace slows but never
      // stops, since only a read can tell that a message resumed the agent.
      useEffect(() => {
        if (!pending) return undefined
        const timer = setTimeout(refresh, graceOver ? IDLE_RETRY_MS : PENDING_RETRY_MS)
        return () => clearTimeout(timer)
      }, [view, refresh, graceOver])

      // A preset switch recomposes the agent, so its servers and skills change,
      // and the new preset's MCP servers take seconds to connect. The session
      // projection announces the switch; re-read then and while they come up.
      const agentPreset = typeof props.useProjection === 'function' ? props.useProjection('agentPreset') : undefined
      const seenPreset = useRef(agentPreset)
      useEffect(() => {
        if (seenPreset.current === agentPreset) return undefined
        seenPreset.current = agentPreset
        refresh()
        const timers = [1500, 4000, 10000].map((ms) => setTimeout(refresh, ms))
        return () => timers.forEach(clearTimeout)
      }, [agentPreset, refresh])

      const close = useCallback(() => setOpen(null), [])
      const dismiss = useCallback((next) => { if (!next) setOpen(null) }, [])
      useDismissOnOutsidePointer(rootRef, open !== null, dismiss, panelRef)
      useEffect(() => {
        if (open === null) return undefined
        const onKey = (event) => { if (event.key === 'Escape') close() }
        document.addEventListener('keydown', onKey)
        return () => document.removeEventListener('keydown', onKey)
      }, [open, close])

      // Until the host answers live — a session opened for the first time waits
      // for its agent to resume — hold the place with disabled triggers, so the
      // row does not jump when the counts arrive. A session with no agent (one
      // restored after a restart and not messaged since) never answers live, so
      // it is given no placeholders rather than a spinner that never stops.
      if (pending) {
        if (!sessionId || absent || graceOver) return null
        const placeholder = (label) => h('button', { type: 'button', className: 'dcs-trigger', disabled: true },
          h('span', null, label),
          // The sidebar's running-session spinner.
          h(StateDot, { state: 'ongoing' }),
          h('span', { className: 'dcs-chevron', 'aria-hidden': 'true' }, h(IconChevronDownOutlineRegular, null)))
        return h('div', { className: 'dcs-triggers', 'aria-busy': 'true' }, placeholder(t('mcp')), placeholder(t('skill')))
      }

      const toggle = (kind) => {
        if (open === kind) {
          setOpen(null)
          return
        }
        refresh()
        setError(null)
        setOpen(kind)
      }

      // Same bubble as the composer's "+": above, after 500ms, in place (the
      // composer row is not inside the panel), and quiet while a panel is open.
      const trigger = (kind, label, counts, title) => tip(title,
        h('button', {
          type: 'button',
          className: 'dcs-trigger',
          'data-kind': kind,
          'aria-haspopup': 'dialog',
          'aria-expanded': open === kind ? 'true' : 'false',
          onClick: () => toggle(kind),
        },
          h('span', null, label),
          h('span', { className: 'dcs-trigger-num' }, counts.on + '/' + counts.total),
          h('span', { className: 'dcs-chevron' + (open === kind ? ' dcs-chevron-open' : ''), 'aria-hidden': 'true' },
            h(IconChevronDownOutlineRegular, null)),
        ), { portal: false, disabled: open !== null })

      return h('div', { ref: rootRef, className: 'dcs-triggers' },
        trigger('mcp', t('mcp'), view.mcp.counts, t('mcpTitle')),
        view.skills.available ? trigger('skills', t('skill'), view.skills.counts, t('skillTitle')) : null,
        open !== null
          ? createPortal(h(Panel, {
              // Keyed by kind so switching panels starts on the list pane.
              key: open,
              view, t, kind: open, apply, busy, error, panelRef,
              // The panel positions itself from the trigger's CSS anchor name:
              // no measurement, so it cannot flash at 0,0.
              style: { '--dcs-panel-anchor': open === 'skills' ? '--dcs-skill-anchor' : '--dcs-mcp-anchor' },
            }), document.body)
          : null,
      )
    }

    return {
      inject: ['slots', 'locale'],
      // The grouping rules and the panel itself, free of the module table, for test/client.mjs.
      _internals: { groupRows, partition, SOURCE_RANK, ORIGIN_RANK, Panel },
      apply(ctx) {
        try {
          ctx.effect(installStyle, 'dsh-capability-scope: styles')
          ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-capability-scope: dictionaries')
          ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
            name: 'conversation.input.left',
            id: 'capability-scope',
            order: 0,
            locale: NS,
          }, CapabilityScope))
        } catch (e) {
          console.error('[dsh-capability-scope] apply failed:', e)
        }
      },
    }
  },
})
