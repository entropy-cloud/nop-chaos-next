#!/usr/bin/env node
/**
 * File-level import-cycle detector.
 *
 * The package-graph (`analyze:imports`) and chunk-graph (`analyze:chunks`)
 * analyzers only observe edges *between* packages/chunks, so intra-package cycles
 * (e.g. `http.ts` <-> `authApi.ts`) are invisible to them. This script resolves
 * relative import specifiers into a module graph per workspace package and
 * reports cycles.
 *
 * Cycles already adjudicated as known debt are listed in `KNOWN_CYCLES`. Any cycle
 * not in that baseline fails the check, so new cycles cannot be introduced
 * silently.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

const WORKSPACE_ROOTS = ['apps', 'packages', 'examples', 'flux-lib'];
const SOURCE_EXTENSIONS = ['.ts', '.tsx', '.mjs', '.js', '.jsx'];
const IGNORED_DIRS = new Set(['node_modules', 'dist', 'coverage', '.turbo', 'test-results']);
const SPECIFIER_PATTERNS = [
  /import\s[^'"]*?from\s*['"]([^'"]+)['"]/g,
  /export\s[^'"]*?from\s*['"]([^'"]+)['"]/g,
  /import\(\s*['"]([^'"]+)['"]\s*\)/g,
];

// Baseline: cycles that predate this check and are tracked as known debt
// (see docs/plans/45-plugin-residue-and-runtime-fault-isolation-plan.md Deferred,
// and docs/plans/46-governance-gate-wiring-and-docs-drift-plan.md).
// A cycle is matched as its set of file paths (order-independent).
const KNOWN_CYCLES = [
  ['packages/delta-merge/src/mergeArray.ts', 'packages/delta-merge/src/mergeProperty.ts'],
  ['apps/main/src/services/authApi.ts', 'apps/main/src/services/http.ts'],
];

function toPosix(filePath) {
  return filePath.split(path.sep).join('/');
}

function listSourceFiles(directory) {
  const files = [];

  let entries;
  try {
    entries = fs.readdirSync(directory, { withFileTypes: true });
  } catch {
    return files;
  }

  for (const entry of entries) {
    if (IGNORED_DIRS.has(entry.name)) {
      continue;
    }

    const fullPath = path.join(directory, entry.name);

    if (entry.isDirectory()) {
      files.push(...listSourceFiles(fullPath));
      continue;
    }

    if (entry.isFile() && SOURCE_EXTENSIONS.includes(path.extname(entry.name))) {
      files.push(fullPath);
    }
  }

  return files;
}

function extractRelativeSpecifiers(sourceText) {
  const specifiers = new Set();

  for (const pattern of SPECIFIER_PATTERNS) {
    pattern.lastIndex = 0;
    let match = pattern.exec(sourceText);

    while (match) {
      if (match[1].startsWith('.')) {
        specifiers.add(match[1]);
      }
      match = pattern.exec(sourceText);
    }
  }

  return [...specifiers];
}

function resolveModule(fromFile, specifier) {
  const base = path.resolve(path.dirname(fromFile), specifier);
  const candidates = [base, ...SOURCE_EXTENSIONS.map((ext) => base + ext)];

  // ESM convention: `.ts` sources are imported with a `.js` suffix. Map the
  // emitted extension back to the source file.
  const emittedExtension = path.extname(base);
  if (emittedExtension) {
    const withoutExtension = base.slice(0, -emittedExtension.length);
    for (const ext of SOURCE_EXTENSIONS) {
      candidates.push(withoutExtension + ext);
    }
  }

  for (const ext of SOURCE_EXTENSIONS) {
    candidates.push(path.join(base, `index${ext}`));
  }

  for (const candidate of candidates) {
    try {
      if (fs.statSync(candidate).isFile()) {
        return candidate;
      }
    } catch {
      // ignore
    }
  }

  return null;
}

function collectWorkspacePackageDirs() {
  const dirs = [];

  for (const workspaceRoot of WORKSPACE_ROOTS) {
    const rootPath = path.join(repoRoot, workspaceRoot);
    let entries;
    try {
      entries = fs.readdirSync(rootPath, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (!entry.isDirectory()) {
        continue;
      }

      const srcDir = path.join(rootPath, entry.name, 'src');
      if (fs.existsSync(srcDir)) {
        dirs.push(srcDir);
      }
    }
  }

  return dirs;
}

function detectCycles(graph) {
  const visited = new Set();
  const active = new Set();
  const stack = [];
  const cycles = [];

  function visit(node) {
    if (active.has(node)) {
      const startIndex = stack.indexOf(node);
      cycles.push(stack.slice(startIndex));
      return;
    }

    if (visited.has(node)) {
      return;
    }

    visited.add(node);
    active.add(node);
    stack.push(node);

    for (const dependency of graph.get(node) ?? []) {
      visit(dependency);
    }

    stack.pop();
    active.delete(node);
  }

  for (const node of [...graph.keys()].sort()) {
    visit(node);
  }

  return cycles;
}

function cycleKey(files) {
  return [...new Set(files)].sort().join('|');
}

const knownCycleKeys = new Set(KNOWN_CYCLES.map((cycle) => cycleKey(cycle)));

const graph = new Map();
const srcDirs = collectWorkspacePackageDirs();

for (const srcDir of srcDirs) {
  for (const filePath of listSourceFiles(srcDir)) {
    const sourceText = fs.readFileSync(filePath, 'utf8');
    const dependencies = new Set();

    for (const specifier of extractRelativeSpecifiers(sourceText)) {
      const resolved = resolveModule(filePath, specifier);
      if (resolved) {
        dependencies.add(resolved);
      }
    }

    graph.set(filePath, [...dependencies]);
  }
}

const cycles = detectCycles(graph).map((cycle) =>
  cycle.map((filePath) => toPosix(path.relative(repoRoot, filePath))),
);

const newCycles = cycles.filter((cycle) => !knownCycleKeys.has(cycleKey(cycle)));

if (newCycles.length > 0) {
  console.error(`[check-file-cycles] ERROR: ${newCycles.length} new import cycle(s) detected:`);
  for (const cycle of newCycles) {
    console.error(`  - ${cycle.join(' -> ')} -> ${cycle[0]}`);
  }
  console.error(
    `  Known baseline cycles (allowed): ${knownCycleKeys.size}. Fix new cycles or extend the baseline with justification.`,
  );
  process.exit(1);
}

console.log(
  `[check-file-cycles] OK (${graph.size} files; ${cycles.length} known-baseline cycles, 0 new)`,
);
