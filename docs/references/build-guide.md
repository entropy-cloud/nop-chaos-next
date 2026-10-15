# Build Guide

> Complete instructions for setting up and building nop-chaos-next, including sibling repository dependencies.

---

## 1. Prerequisites

| Tool    | Version | Notes                                                         |
| ------- | ------- | ------------------------------------------------------------- |
| Node.js | 20+     | Tested on Node 25                                             |
| pnpm    | 10.0.0  | Set via `packageManager` field; `corepack enable` recommended |
| Git     | any     |                                                               |

---

## 2. Directory Layout

`nop-chaos-next` can consume prepacked upstream tarballs from its own `libs/` directory and only needs sibling repositories when you want to refresh those baselines:

```
<parent>/
  nop-chaos-next/        # This repo (pnpm workspaces)
    apps/main/
    libs/
      nop-chaos-flux-0.1.0.tgz
    packages/
    flux-lib/ui/         # synced from nop-chaos-flux
    ...
```

| Sibling repo     | Integration method                                                                               | What it provides                                                                                             |
| ---------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| `nop-chaos-flux` | Imported into `libs/*.tgz` via `pnpm import:flux`; optional source sync via `pnpm sync:flux:src` | Flux bundle plus source baselines for `flux-lib/ui`, `packages/theme-tokens`, and `packages/tailwind-preset` |

Without the tgz files in `libs/`, `pnpm install` / `pnpm build` will fail. `flux-lib` remains in-repo so local customization does not require the sibling Flux repo after the baseline is synced.

Repository rule:

- `libs/*.tgz` is committed repository state, not an ignored local cache
- refreshing those tarballs is explicit via the import scripts, not an implicit build side effect

---

## 3. Standard Build (First-Time Setup)

### Step 1: Clone the repositories

```bash
cd /path/to/parent

git clone https://gitee.com/canonical-entropy/nop-chaos-flux.git
git clone <nop-chaos-next-repo-url>
```

### Step 2: Import upstream tarballs into `libs/`

```bash
cd nop-chaos-next

# Import Flux tarball into libs/
pnpm import:flux
```

This command builds the upstream package from the sibling repo and copies the resulting tgz file into this repo's `libs/` directory.

The copied `libs/*.tgz` files are expected to remain in git so other developers and CI can build this repo without first cloning sibling upstream repos.

### Step 3: Install, optionally sync Flux source baselines, and build

```bash
# Install dependencies (resolves tgz files from repo-local libs/)
pnpm install

# Optional: refresh Flux source baselines for flux-lib/ui and related packages
pnpm sync:flux:src

# Build all packages
pnpm build
```

`pnpm sync:flux:src` copies three packages from `../nop-chaos-flux/packages/`:

| Source                      | Destination                 |
| --------------------------- | --------------------------- |
| `packages/ui/`              | `flux-lib/ui/`              |
| `packages/theme-tokens/`    | `packages/theme-tokens/`    |
| `packages/tailwind-preset/` | `packages/tailwind-preset/` |

It also strips upstream test files and refreshes the workspace install, but it is no longer a prerequisite for ordinary `pnpm install` / `pnpm build` once the repo already contains the desired `flux-lib` baseline.

`pnpm build` for `apps/main` runs the full pipeline:

1. `check-main-external-runtime-deps.mjs --check` -- verifies shared runtime singletons (react, react-dom, echarts)
2. `tsc --noEmit` -- type check
3. `vite build` -- bundle with code splitting
4. `analyze-main-package-graph.mjs --check` -- source dependency graph validation
5. `analyze-main-chunk-graph.mjs --check` -- chunk layering validation

### Step 4: Start development server

```bash
pnpm dev          # All packages
pnpm dev:main     # Main app only
```

---

## 4. Quick Commands Reference

### nop-chaos-next (this repo)

| Command                    | Description                                           |
| -------------------------- | ----------------------------------------------------- |
| `pnpm install`             | Install all workspace dependencies                    |
| `pnpm import:flux`         | Build and copy Flux tgz file into `libs/`             |
| `pnpm import:upstreams`    | Alias for `pnpm import:flux`                          |
| `pnpm refresh:libs`        | Refresh lockfile/install from `libs/*.tgz`            |
| `pnpm sync:flux:src`       | Sync UI packages from `../nop-chaos-flux`             |
| `pnpm rebuild:flux:build`  | Repack Flux, sync Flux packages, then build this repo |
| `pnpm dev`                 | Start dev server (all packages)                       |
| `pnpm dev:main`            | Start main app dev server only                        |
| `pnpm build`               | Build all packages                                    |
| `pnpm typecheck`           | TypeScript type check                                 |
| `pnpm lint`                | ESLint + source artifact check                        |
| `pnpm test`                | Unit tests (Vitest)                                   |
| `pnpm test:e2e`            | E2E tests (Playwright)                                |
| `pnpm clean:dist-packages` | Clean repo-local `libs/` tgz cache                    |

### nop-chaos-flux (sibling repo)

Two flows exist for Flux integration:

- `pnpm import:flux` in `nop-chaos-next` rebuilds and copies the `@nop-chaos/flux` tarball into `libs/`.
- `pnpm sync:flux:src` in `nop-chaos-next` syncs `packages/ui`, `packages/theme-tokens`, and `packages/tailwind-preset` from the sibling repo when you want to refresh the in-repo source baseline.

The canonical sync policy now lives in `docs/references/flux-sync-spec.md`.

For a full local refresh of the sibling repo baseline, use the root command in `nop-chaos-next`:

```bash
pnpm rebuild:flux:build
```

This runs, in order:

1. `pnpm import:flux`
2. `pnpm sync:flux:src`
3. `pnpm refresh:libs`
4. `pnpm build`

### Guardrails and examples

- `turbo lint` currently depends on upstream package builds via `turbo.json`, so a clean `pnpm build` remains part of the expected verification baseline before large lint sweeps
- `lint-staged` runs `prettier --write` for `*.{ts,tsx}` in addition to ESLint, so pre-commit formatting is part of the live DX contract
- `examples/extension-demo` ships real `vitest.config.ts` files and focused tests; it is no longer allowed to rely on `--passWithNoTests` as a fake baseline
- demo i18n is part of the reference surface: if a demo calls a translation API, it must also ship matching locale assets and tests

---

## 5. Flux Development Workflow

When you need to modify Flux UI components:

```bash
# 1. Make changes in ../nop-chaos-flux/packages/ui/

# 2. If runtime bundle changed, re-import the Flux tgz into libs/
pnpm import:flux
pnpm refresh:libs

# 3. If you also want to refresh the in-repo source baseline
pnpm sync:flux:src

# 4. When both tgz baseline and source baseline are involved, rebuild everything end-to-end
pnpm rebuild:flux:build
```

Sync specific packages only:

```bash
bash scripts/sync-flux-lib.sh ui                    # sync ui only
bash scripts/sync-flux-lib.sh theme-tokens          # sync theme-tokens only
bash scripts/sync-flux-lib.sh ui tailwind-preset     # sync multiple
```

Override the default Flux repo path with `FLUX_ROOT`:

```bash
FLUX_ROOT=/custom/path/to/nop-chaos-flux pnpm sync:flux:src
```

`pnpm sync:flux:src` is not a raw copy anymore. It now:

1. Replaces those packages with the upstream sibling sources
2. Removes synced test files plus accidental source artifacts such as `src/**/*.d.ts` and `src/**/*.d.ts.map`
3. Applies explicit runtime-only `package.json` policy (`scripts.test = vitest run --passWithNoTests` for the synced packages)
4. Runs `pnpm install` and rebuilds the synced workspace packages

Important: this is a runtime-oriented sync, not a full upstream mirror. Test sources are intentionally removed during sync. No generic downstream source patch replay is part of the live contract. See `docs/references/flux-sync-spec.md` for the governing contract, allowed downstream drift, and dependency metadata policy.

---

## 6. CI/CD Pipeline

A minimal CI pipeline:

```bash
# 1. Clone this repo
git clone <nop-chaos-next-repo-url>

# 2. Optionally clone the sibling repo when you need to refresh the upstream baseline
git clone https://gitee.com/canonical-entropy/nop-chaos-flux.git

# 3. Import upstream tgz artifacts into libs/
cd nop-chaos-next
pnpm import:flux
pnpm refresh:libs

# 4. Optional: refresh Flux source baselines
pnpm sync:flux:src

# 5. Install, build, and verify nop-chaos-next
pnpm install
pnpm typecheck
pnpm build
pnpm lint
pnpm test

# 6. E2E tests (starts its own preview server)
pnpm test:e2e
```

---

## 7. Troubleshooting

### `pnpm install` fails with tgz not found

**Cause**: required files under `libs/*.tgz` are missing.

**Fix**:

```bash
pnpm import:flux
pnpm refresh:libs
```

### `pnpm sync:flux:src` fails or packages not found

**Cause**: `nop-chaos-flux` is not cloned alongside this repo, or the source packages are missing.

**Fix**:

```bash
cd /path/to/parent
git clone https://gitee.com/canonical-entropy/nop-chaos-flux.git
cd nop-chaos-next
pnpm sync:flux:src
```

### `check-main-external-runtime-deps` reports violations

**Cause**: Shared runtimes (react, react-dom, echarts) resolved to multiple copies.

**Fix**: This is usually a sign that the bundler alias configuration in `apps/main/vite.config.ts` is stale or incorrect. Check `scripts/main-bundle-utils.mjs` policy definitions and `getMainRuntimeOverrideAliases()`.

### Vite shows React dual-instance errors

**Cause**: Multiple React copies loaded at runtime.

**Fix**: The build pipeline should catch this. If it happens during dev, check that `resolve.dedupe` and alias entries in `apps/main/vite.config.ts` are active.

---

## 8. Architecture Notes

### Why tgz instead of directory links?

External upstream artifacts are consumed as tgz files rather than directory links. The tgz approach:

- Provide a hermetic, reproducible dependency artifact
- Avoid pnpm treating directory links as workspace packages with special resolution
- Enable CI to cache and verify exact build outputs via integrity hashes
- Separate the upstream build concern from nop-chaos-next's build

### Why source sync for Flux packages?

`nop-chaos-flux` provides shared UI components and theme infrastructure that are compiled as part of this workspace. Source sync (rather than tgz) is used because:

- These packages participate in the workspace TypeScript compilation and Tailwind scanning
- Changes are frequently co-developed across both repos
- The sync script strips upstream test files and refreshes the workspace automatically

The long-term plan is to transition Flux packages to a tarball-based distribution once the API surface stabilizes.

### Runtime singleton enforcement

`apps/main` and its external tarball dependencies both depend on shared runtimes like `react` and `echarts`. Without enforcement, pnpm may install separate copies, causing dual-instance crashes at runtime.

The enforcement strategy has two layers:

1. **Node-level**: `check-main-external-runtime-deps.mjs` detects duplicate resolutions and fails the build if unmanaged.
2. **Bundler-level**: `vite.config.ts` uses `resolve.alias` + `resolve.dedupe` to force all imports through a single canonical copy.

See the generic method in [main-bundle-dependency-governance.md](../skills/main-bundle-dependency-governance.md) and the project spec in [main-bundle-dependency-spec.md](../design/main-bundle-dependency-spec.md).
