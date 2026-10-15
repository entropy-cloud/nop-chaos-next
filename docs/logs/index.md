# Development Log

Development log entries are organized by date — one file per day.

## Structure

```
docs/logs/
├── index.md                ← this file (daily log writing guide + index)
├── flux-sync/              ← Flux source sync history
│   ├── index.md
│   └── 2026/
│       └── ...
└── 2026/
    ├── 05-29.md
    └── ...
```

**Convention**: `docs/logs/{year}/{month}-{day}.md`

Flux sync history uses a dedicated convention: `docs/logs/flux-sync/{year}/{month}-{day}.md`

## Writing Guide

### Purpose

Each daily log captures short dated notes about:

- What document was added or updated
- What design decision was made
- What work is planned next
- Small context useful to remember later but not belonging in formal design docs

### Rules

- **One file per day** — all work on the same day goes into the same file
- **Append new entries** — add new `### YYYY-MM-DD` sections at the top of the file (reverse chronological)
- **Keep entries short** — prefer bullet points, link to main docs or code paths
- **Not source of truth** — this is lightweight context, not normative design
- **Link to real docs** — when referencing a design decision, link to the design doc or code path
- **Treat log files as append-only history** — file length alone is not a defect; do not flag daily logs just because they grow beyond the active-doc size guideline

### Entry Format

```markdown
# Development Log — YYYY-MM-DD

### YYYY-MM-DD

- Brief description of what happened.
- Link to doc or code path: `docs/design/plugin-system.md` or `packages/core/src/baz.ts:42`
- Key decision: ...
- Next step: ...
```

### Adding a New Entry

When adding a new log entry for today:

1. Open `docs/logs/{year}/{month}-{day}.md` (create if it doesn't exist)
2. Add a `### YYYY-MM-DD` section at the top (before any existing entries)
3. Write your bullets
4. If the day already has earlier entries, append after a blank line separator

## Index (Reverse Chronological)

> 历史注记：2026-05～2026-10 期间涉及已移除旧渲染引擎的日志条目已随历史档案移至归档分支
> （归档分支 `archive/legacy-engine` @ `047b921`），master 不再保留。归档分支与 git 历史均可回溯。

### Flux Sync

- [flux-sync/index.md](flux-sync/index.md) — Script-generated sync baseline records for `scripts/sync-flux-lib.sh`

### 2026-10

- [10-16](2026/10-16.md) — 治理护栏七维度深度审计；plan 45 Phase 1：清除 plugin-bridge 删除残留，恢复 `generate:extension` / `pack:sdk`，移除 `'plugin'` pageType 与 `pluginUrl` 契约
- [10-14](2026/10-14.md) — （见文件）
- [10-13](2026/10-13.md) — （见文件）
- [10-11](2026/10-11.md) — Rendering-engine convergence plan executed and closed (flux-only host); prototype E2E suite activated and green; repo-wide legacy-engine trace purge

### 2026-09

- [09-09](2026/09-09.md) — （见文件）

### 2026-08

- [08-02](2026/08-02.md) — Sidebar 菜单渲染性能优化（方案 2）：`SidebarItem` 根加 `content-visibility: auto` + `contain-intrinsic-size`，跳过屏外菜单节点 layout/paint；改善滚动/交互卡顿，首屏挂载慢需升级方案 1（条件渲染）

### 2026-07

- [07-31](2026/07-31.md) — （见文件）
- [07-08](2026/07-08.md) — （见文件）
- [07-05](2026/07-05.md) — Created `docs/design/overview.md` (generic-shell vision) and `docs/design/shell-profiles.md` (multi-client profile mechanism: web/mobile/kiosk via single build artifact)

### 2026-05

- [05-30](2026/05-30.md) — （见文件）
- [05-29](2026/05-29.md) — Backend-owned navigation menus and extension user-menu delta customization
