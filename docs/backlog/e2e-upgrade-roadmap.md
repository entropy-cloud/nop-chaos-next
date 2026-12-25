# e2e-upgrade Roadmap

> 注：Mission Driver 已从 AGE 模板消费者面退役，原 `missions/e2e-upgrade.json` 已归档至 `docs/archive/missions-2026-11-22/`；本 roadmap 现按 `docs/age-guides/roadmap-goal-execution.md` 驱动。
>
> 历史注记：本 mission 于 2026-05～2026-07 完成的双引擎 PageObject/共享库工作（含已移除旧渲染引擎
> 的适配条目）属历史记录，已随历史档案移至归档分支（`archive/legacy-engine` @ `047b921`），
> master 不再保留；git 历史可完整回溯。

## Current State (2026-10-11)

- host 已收敛为 flux 单渲染引擎；`packages/e2e-shared` 只保留 `FluxAdapter`，
  `E2E_ENGINE` 环境变量失效（恒为 flux）。
- 本仓库 E2E 套件（mock + flux-prototype 两模式）全绿。

## Open Items

- 下游仓库（nop-app-erp / nop-entropy-e2e）中依赖旧引擎适配器与旧 DOM 选择器的用例需各自迁移到
  flux 引擎——属下游项目自身 scope，协调说明见 `docs/testing/02-cross-project-e2e-debugging.md`
  头部的契约变化告示。
