# libs

This directory stores the upstream tarball artifacts consumed by this repository during normal `pnpm install` and `pnpm build`.

Current expected files:

- `nop-chaos-flux-mobile-2.tgz` (the `@nop-chaos/flux` tarball consumed by `apps/main`; exact pinned name lives in `apps/main/package.json`)

Rules:

- These `*.tgz` files are part of the repository state and should be committed.
- Normal `pnpm install`, `pnpm build`, and `pnpm site` depend on these local tarballs rather than sibling repositories.
- Refreshing the tarballs is an explicit action via `pnpm import:flux` and `pnpm refresh:libs`.
- `pnpm refresh:flux` re-imports latest upstream into the **currently pinned** libs/ filename (no silent downgrade); target name is overridable via `FLUX_TARBALL_NAME`.
- Refreshing the `@nop-chaos/flux` runtime bundle is separate from packaging debugger + flux test support (`pnpm packaging:flux`, see `scripts/pack-flux-extras.mjs`).
- `flux-lib/`, `packages/theme-tokens/`, and `packages/tailwind-preset/` remain in-repo source layers for local customization; refreshing their upstream baseline is a separate explicit action via `pnpm sync:flux:src`.
