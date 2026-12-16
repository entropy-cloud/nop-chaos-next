#!/usr/bin/env node
/**
 * pack-flux-extras.mjs
 *
 * nop-chaos-next owns the packaging/splitting logic. Upstream nop-chaos-flux
 * only needs minimal organization: its `@nop-chaos/nop-debugger`,
 * `@nop-chaos/flux-test-driver`, `@nop-chaos/flux-test-server` packages are
 * `private`, produce `dist`, and are not inside the `@nop-chaos/flux` bundle.
 *
 * This script (no upstream changes required) produces mandatory artifacts:
 *
 *   apps/main/dist/debugger/            → nop-flux-debugger (must exist; runtime-gated)
 *   apps/main/dist/test-support/        → nop-flux-test-support (must exist; separate JAR; not necessarily enabled)
 *
 * Runtime enablement is separate from packaging:
 *   __NOP_DEBUGGER_API__ exposure / __FLUX_DEVTOOLS__ / nop.debug / exposeAutomationApi ...
 *
 * Usage (after `pnpm build`, which builds apps/main/dist):
 *   FLUX_ROOT=../nop-chaos-flux node scripts/pack-flux-extras.mjs
 *
 * Ensures upstream packages are built if their `dist` is missing.
 */

import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(scriptDir, '..');
const fluxRoot = resolve(process.env.FLUX_ROOT || resolve(repoRoot, '../nop-chaos-flux'));
const appDist = resolve(repoRoot, 'apps/main/dist');

const esbuildBin = resolve(repoRoot, 'node_modules/.bin/esbuild');

function info(msg) {
  process.stdout.write(`[pack-flux-extras] ${msg}\n`);
}
function die(msg) {
  process.stderr.write(`[pack-flux-extras] ERROR: ${msg}\n`);
  process.exit(1);
}

if (!existsSync(appDist)) {
  die(`apps/main/dist not found: ${appDist}. Run \`pnpm build\` first.`);
}
if (!existsSync(fluxRoot)) {
  die(`nop-chaos-flux not found at ${fluxRoot}. Set FLUX_ROOT.`);
}
if (!existsSync(esbuildBin)) {
  die(`esbuild not found at ${esbuildBin}. Run \`pnpm install\`.`);
}

const DEBUGGER_PKG = resolve(fluxRoot, 'packages/nop-debugger');
const DRIVER_PKG = resolve(fluxRoot, 'packages/flux-test-driver');
const SERVER_PKG = resolve(fluxRoot, 'packages/flux-test-server');

function pkgName(pkgDir, fallback) {
  try {
    return JSON.parse(readFileSync(resolve(pkgDir, 'package.json'), 'utf8')).name || fallback;
  } catch {
    return fallback;
  }
}

function ensureBuilt(pkgDir, name) {
  const distDir = resolve(pkgDir, 'dist');
  if (!existsSync(distDir)) {
    info(`building upstream ${name}`);
    execFileSync('pnpm', ['-F', name, 'build'], { cwd: fluxRoot, stdio: 'inherit' });
  }
  if (!existsSync(distDir)) die(`${name} produced no dist at ${distDir}`);
  return distDir;
}

// CJS interop: some bundled deps call require('react') etc. In a browser ESM
// artifact, esbuild's dynamic-require shim throws. Provide a require() backed by
// real ESM imports so the host's import map resolves the singletons.
const CJS_SHIM_BANNER = [
  "import * as __req_react from 'react';",
  "import * as __req_react_dom from 'react-dom';",
  "import * as __req_jsx from 'react/jsx-runtime';",
  "import * as __req_lucide from 'lucide-react';",
  'const require = (m) => ({',
  "  react: __req_react,",
  "  'react-dom': __req_react_dom,",
  "  'react/jsx-runtime': __req_jsx,",
  "  'react/jsx-dev-runtime': __req_jsx,",
  "  'lucide-react': __req_lucide,",
  '})[m];',
].join('\n');

const NODE_CJS_SHIM_BANNER = [
  "import { createRequire as __createRequire } from 'node:module';",
  'const require = __createRequire(import.meta.url);',
].join('\n');

function bundleEsm(
  entry,
  outfile,
  { external = [], platform = 'browser', cjsShim = false, nodeCjsShim = false } = {},
) {
  const args = [
    entry,
    '--bundle',
    '--format=esm',
    `--platform=${platform}`,
    `--outfile=${outfile}`,
    ...(cjsShim ? [`--banner:js=${CJS_SHIM_BANNER}`] : []),
    ...(nodeCjsShim ? [`--banner:js=${NODE_CJS_SHIM_BANNER}`] : []),
    ...external.flatMap((e) => ['--external:' + e]),
  ];
  execFileSync(esbuildBin, args, { stdio: 'inherit' });
}

// ---- nop-flux-debugger -----------------------------------------------------
const debuggerName = pkgName(DEBUGGER_PKG, '@nop-chaos/nop-debugger');
const debuggerDist = ensureBuilt(DEBUGGER_PKG, debuggerName);
const debuggerOut = resolve(appDist, 'debugger');
rmSync(debuggerOut, { recursive: true, force: true });
mkdirSync(debuggerOut, { recursive: true });

const debuggerEntry = resolve(debuggerDist, 'index.js');
if (!existsSync(debuggerEntry)) die(`missing ${debuggerEntry}`);
bundleEsm(debuggerEntry, resolve(debuggerOut, 'nop-flux-debugger.mjs'), {
  external: ['react', 'react-dom', 'react/jsx-runtime', 'lucide-react'],
  cjsShim: true,
});

// secondary share-evidence entry (optional)
const shareEntry = resolve(debuggerDist, 'share-evidence.js');
if (existsSync(shareEntry)) {
  bundleEsm(shareEntry, resolve(debuggerOut, 'nop-flux-debugger-share-evidence.mjs'), {
    external: ['react', 'react-dom', 'react/jsx-runtime', 'lucide-react'],
    cjsShim: true,
  });
}

// debugger protocol schemas if present
const debuggerProtocol = resolve(DEBUGGER_PKG, 'protocol');
if (existsSync(debuggerProtocol)) {
  cpSync(debuggerProtocol, resolve(debuggerOut, 'protocol'), { recursive: true });
}

writeFileSync(
  resolve(debuggerOut, 'nop-flux-debugger.json'),
  JSON.stringify(
    {
      artifact: 'nop-flux-debugger',
      sourcePackage: debuggerName,
      mandatory: true,
      runtimeGated: true,
      enableFlags: ['nop.debug', '__FLUX_DEVTOOLS__', 'exposeAutomationApi'],
      exposes: ['__NOP_DEBUGGER_API__', '__NOP_DEBUGGER_HUB__', '__NOP_DEBUGGER__'],
      output: 'apps/main/dist/debugger',
      nopEntropyTarget: 'nop-entropy/nop-frontend-support/nop-flux-debugger',
    },
    null,
    2,
  ) + '\n',
);
info(`debugger staged → ${debuggerOut}`);

// ---- nop-flux-test-support -------------------------------------------------
const driverName = pkgName(DRIVER_PKG, '@nop-chaos/flux-test-driver');
const driverDist = ensureBuilt(DRIVER_PKG, driverName);
const serverName = pkgName(SERVER_PKG, '@nop-chaos/flux-test-server');
const serverDist = ensureBuilt(SERVER_PKG, serverName);

const testSupportOut = resolve(appDist, 'test-support');
rmSync(testSupportOut, { recursive: true, force: true });
mkdirSync(testSupportOut, { recursive: true });

// self-contained in-page driver bundle (`ft`)
const driverEntry = resolve(driverDist, 'index.js');
if (!existsSync(driverEntry)) die(`missing ${driverEntry}`);
bundleEsm(driverEntry, resolve(testSupportOut, 'flux-test-driver.mjs'), { platform: 'browser' });

// PREBUILT driver IIFE (globalName flux_test_driver) — injected as-is by the
// runner (`--driver-bundle`), so a run does zero driver esbuild. Produced by
// flux-test-driver's build (`build-iife.mjs`); fall back to bundling here if
// the upstream package did not run that step yet.
const driverIifeSrc = resolve(driverDist, 'index.iife.js');
const driverIifeOut = resolve(testSupportOut, 'flux-test-driver.iife.js');
if (existsSync(driverIifeSrc)) {
  cpSync(driverIifeSrc, driverIifeOut);
} else {
  execFileSync(
    esbuildBin,
    [
      driverEntry,
      '--bundle',
      '--format=iife',
      '--global-name=flux_test_driver',
      '--platform=browser',
      '--target=chrome120',
      `--outfile=${driverIifeOut}`,
    ],
    { stdio: 'inherit' },
  );
}

// raw driver dist (for consumers that install it as a package)
cpSync(driverDist, resolve(testSupportOut, 'flux-test-driver'), { recursive: true });
cpSync(resolve(DRIVER_PKG, 'package.json'), resolve(testSupportOut, 'flux-test-driver/package.json'));

// raw server dist + bin + console/report-viewer (for reference / package consumers)
const serverOut = resolve(testSupportOut, 'flux-test-server');
cpSync(serverDist, resolve(serverOut, 'dist'), { recursive: true });
cpSync(resolve(SERVER_PKG, 'package.json'), resolve(serverOut, 'package.json'));

// The runner resolves the in-page driver as `../../flux-test-driver/src/index.ts`
// relative to its own dist dir for the spec-import alias (specs may
// `import { expectNoPageErrors } from '@nop-chaos/flux-test-driver'`). Mirror
// that layout so the packaged CLI can bundle specs without the upstream
// workspace. NOTE: the driver CODE injected per run comes from the prebuilt
// `test-support/flux-test-driver.iife.js` (`--driver-bundle`), not from these
// sources — the sources are only here for the spec-import alias.
const driverSibling = resolve(appDist, 'flux-test-driver');
cpSync(resolve(DRIVER_PKG, 'src'), resolve(driverSibling, 'src'), {
  recursive: true,
  // runtime-only: never ship tests into dist (vitest would discover them)
  filter: (src) => !/[\\/]__tests__[\\/]/.test(src) && !/\.test\.[tj]sx?$/.test(src),
});
cpSync(resolve(DRIVER_PKG, 'package.json'), resolve(driverSibling, 'package.json'));

// Self-contained CLI bundle so `test:flux` runs without installing upstream
// package dependencies. `esbuild` stays external (repo devDependency; used only
// to transpile spec files) and optional ws natives are left to Node.
bundleEsm(resolve(serverDist, 'cli.js'), resolve(serverOut, 'cli.js'), {
  platform: 'node',
  external: ['esbuild', 'bufferutil', 'utf-8-validate'],
  nodeCjsShim: true,
});
for (const extra of ['protocol', 'README.md']) {
  const src = resolve(SERVER_PKG, extra);
  if (existsSync(src)) cpSync(src, resolve(serverOut, extra), { recursive: true });
}

writeFileSync(
  resolve(testSupportOut, 'nop-flux-test-support.json'),
  JSON.stringify(
    {
      artifact: 'nop-flux-test-support',
      sourcePackages: [driverName, serverName],
      mandatory: true,
      runtimeGated: true,
      mayDependOnPackagedFluxEngine: true,
      separateJar: true,
      jar: 'nop-entropy/nop-frontend-support/nop-flux-test-support',
      cli: 'flux-test',
      output: 'apps/main/dist/test-support',
    },
    null,
    2,
  ) + '\n',
);
info(`test-support staged → ${testSupportOut}`);
info('done');
