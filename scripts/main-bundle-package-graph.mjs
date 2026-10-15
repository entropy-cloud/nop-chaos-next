import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = fileURLToPath(new URL('.', import.meta.url));

export const repoRoot = path.resolve(__dirname, '..');

const WORKSPACE_ROOTS = ['apps', 'packages', 'examples', 'flux-lib'];
export const MAIN_APP_NAME = '@nop-chaos/main';
const MAIN_EXTERNAL_RUNTIME_DEPENDENCY_POLICIES = [
  { packageName: 'react', strategy: 'bundler-override' },
  { packageName: 'react-dom', strategy: 'bundler-override' },
  { packageName: 'i18next', strategy: 'bundler-override' },
  { packageName: 'react-i18next', strategy: 'bundler-override' },
  { packageName: 'zustand', strategy: 'single-instance' },
  { packageName: 'echarts', strategy: 'bundler-override' },
  { packageName: 'sonner', strategy: 'single-instance' },
];

function exists(filePath) {
  return fs.existsSync(filePath);
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function listDirectories(rootPath) {
  if (!exists(rootPath)) {
    return [];
  }

  return fs
    .readdirSync(rootPath, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
}

function collectManifestDependencyNames(manifest) {
  return new Set([
    ...Object.keys(manifest.dependencies ?? {}),
    ...Object.keys(manifest.peerDependencies ?? {}),
    ...Object.keys(manifest.optionalDependencies ?? {}),
    ...Object.keys(manifest.devDependencies ?? {}),
  ]);
}

function collectWorkspacePackages(rootDir) {
  const packages = [];

  for (const workspaceRoot of WORKSPACE_ROOTS) {
    const workspaceRootPath = path.join(rootDir, workspaceRoot);

    for (const entryName of listDirectories(workspaceRootPath)) {
      const directory = path.join(workspaceRootPath, entryName);
      const manifestPath = path.join(directory, 'package.json');

      if (!exists(manifestPath)) {
        continue;
      }

      const manifest = readJson(manifestPath);

      packages.push({
        name: manifest.name,
        directory,
        manifest,
        kind: 'workspace',
      });
    }
  }

  const packageNames = new Set(packages.map((entry) => entry.name));

  return packages
    .map((entry) => ({
      ...entry,
      declaredDependencies: collectManifestDependencyNames(entry.manifest),
      workspaceDependencies: [...collectManifestDependencyNames(entry.manifest)].filter(
        (dependency) => packageNames.has(dependency),
      ),
    }))
    .sort((left, right) => left.name.localeCompare(right.name));
}

function collectMainExternalPackages(rootDir) {
  const mainDirectory = path.join(rootDir, 'apps', 'main');
  const manifest = readJson(path.join(mainDirectory, 'package.json'));
  const entries = [];

  for (const [dependencyName, dependencyVersion] of Object.entries(manifest.dependencies ?? {})) {
    if (!dependencyVersion.startsWith('file:')) {
      continue;
    }

    const resolvedTargetPath = path.resolve(mainDirectory, dependencyVersion.slice('file:'.length));

    if (resolvedTargetPath.endsWith('.tgz')) {
      entries.push({
        name: dependencyName,
        declaredName: dependencyName,
        directory: resolvedTargetPath,
        manifest: { name: dependencyName },
        kind: 'external-tarball',
      });
      continue;
    }

    const dependencyManifestPath = path.join(resolvedTargetPath, 'package.json');

    if (!exists(dependencyManifestPath)) {
      continue;
    }

    const dependencyManifest = readJson(dependencyManifestPath);

    entries.push({
      name: dependencyManifest.name ?? dependencyName,
      declaredName: dependencyName,
      directory: resolvedTargetPath,
      manifest: dependencyManifest,
      kind: 'external',
    });
  }

  return entries.sort((left, right) => left.name.localeCompare(right.name));
}

function buildRootEntries(entries) {
  return entries
    .map((entry) => ({
      ...entry,
      normalizedDirectory: normalizePath(path.resolve(entry.directory)),
    }))
    .sort((left, right) => right.normalizedDirectory.length - left.normalizedDirectory.length);
}

function buildDependentsMap(packages) {
  const dependents = new Map(packages.map((entry) => [entry.name, []]));

  for (const entry of packages) {
    for (const dependencyName of entry.workspaceDependencies) {
      dependents.get(dependencyName)?.push(entry.name);
    }
  }

  for (const names of dependents.values()) {
    names.sort((left, right) => left.localeCompare(right));
  }

  return dependents;
}

function collectReachableWorkspacePackages(workspaceByName, entryNames) {
  const reachable = new Set();
  const stack = [...entryNames];

  while (stack.length > 0) {
    const name = stack.pop();

    if (!name || reachable.has(name)) {
      continue;
    }

    const entry = workspaceByName.get(name);

    if (!entry) {
      continue;
    }

    reachable.add(name);

    for (const dependencyName of entry.workspaceDependencies) {
      stack.push(dependencyName);
    }
  }

  return reachable;
}

export function normalizePath(filePath) {
  return filePath.replace(/\\/g, '/');
}

export function createMainPackageContext(rootDir = repoRoot) {
  const workspacePackages = collectWorkspacePackages(rootDir);
  const workspaceByName = new Map(workspacePackages.map((entry) => [entry.name, entry]));
  const externalPackages = collectMainExternalPackages(rootDir);
  const rootEntries = buildRootEntries([...workspacePackages, ...externalPackages]);

  return {
    rootDir,
    workspacePackages,
    workspaceByName,
    externalPackages,
    rootEntries,
    resolvePackageEntryByFile(filePath) {
      const normalizedFilePath = normalizePath(path.resolve(filePath));

      return (
        rootEntries.find(
          (entry) =>
            normalizedFilePath === entry.normalizedDirectory ||
            normalizedFilePath.startsWith(`${entry.normalizedDirectory}/`),
        ) ?? null
      );
    },
    resolvePackageNameByFile(filePath) {
      return this.resolvePackageEntryByFile(filePath)?.name;
    },
  };
}

export function getWorkspaceDependencyLayers(context, entryNames = [MAIN_APP_NAME]) {
  const reachable = collectReachableWorkspacePackages(context.workspaceByName, entryNames);
  const packages = [...reachable]
    .map((name) => context.workspaceByName.get(name))
    .filter(Boolean)
    .sort((left, right) => left.name.localeCompare(right.name));
  const dependents = buildDependentsMap(packages);
  const inDegree = new Map(
    packages.map((entry) => [
      entry.name,
      entry.workspaceDependencies.filter((name) => reachable.has(name)).length,
    ]),
  );
  const layerByName = new Map(packages.map((entry) => [entry.name, 0]));
  const queue = packages
    .filter((entry) => (inDegree.get(entry.name) ?? 0) === 0)
    .map((entry) => entry.name)
    .sort((left, right) => left.localeCompare(right));
  const orderedNames = [];

  while (queue.length > 0) {
    const name = queue.shift();

    if (!name) {
      continue;
    }

    orderedNames.push(name);

    for (const dependentName of dependents.get(name) ?? []) {
      if (!reachable.has(dependentName)) {
        continue;
      }

      const nextInDegree = (inDegree.get(dependentName) ?? 0) - 1;
      inDegree.set(dependentName, nextInDegree);
      layerByName.set(
        dependentName,
        Math.max(layerByName.get(dependentName) ?? 0, (layerByName.get(name) ?? 0) + 1),
      );

      if (nextInDegree === 0) {
        queue.push(dependentName);
        queue.sort((left, right) => left.localeCompare(right));
      }
    }
  }

  const unresolved = packages
    .map((entry) => entry.name)
    .filter((name) => !orderedNames.includes(name))
    .sort((left, right) => left.localeCompare(right));

  return {
    orderedNames,
    unresolved,
    layers: orderedNames.map((name) => ({
      name,
      layer: layerByName.get(name) ?? 0,
    })),
  };
}

export function getMainExternalRuntimeDependencyPolicies() {
  return MAIN_EXTERNAL_RUNTIME_DEPENDENCY_POLICIES.map((entry) => ({ ...entry }));
}

export function resolvePackageSpecifierFromManifest(manifestPath, specifier) {
  try {
    const require = createRequire(manifestPath);
    return normalizePath(fs.realpathSync(require.resolve(specifier)));
  } catch {
    return null;
  }
}

function getPackageDirectoryFromResolvedFile(resolvedFilePath, packageName) {
  const normalizedResolvedFilePath = normalizePath(resolvedFilePath);
  const escapedPackageName = escapeRegex(packageName);
  const packageRootPattern = new RegExp(`/node_modules/${escapedPackageName}(?=/|$)`, 'g');
  let packageRootEndIndex = -1;
  let match;

  while ((match = packageRootPattern.exec(normalizedResolvedFilePath)) !== null) {
    packageRootEndIndex = match.index + match[0].length;
  }

  if (packageRootEndIndex === -1) {
    return null;
  }

  return normalizedResolvedFilePath.slice(0, packageRootEndIndex);
}

export function resolveMainRuntimeOverrideTarget(rootDir = repoRoot, packageName) {
  const mainManifestPath = path.join(rootDir, 'apps', 'main', 'package.json');
  const mainResolution = resolvePackageSpecifierFromManifest(mainManifestPath, packageName);
  const mainPackageDirectory = mainResolution
    ? getPackageDirectoryFromResolvedFile(mainResolution, packageName)
    : null;

  if (mainPackageDirectory) {
    return mainPackageDirectory;
  }

  const context = createMainPackageContext(rootDir);
  const candidateDirectories = new Set();

  for (const externalPackage of context.externalPackages) {
    const externalManifestPath = path.join(externalPackage.directory, 'package.json');
    const externalResolution = resolvePackageSpecifierFromManifest(
      externalManifestPath,
      packageName,
    );
    const externalPackageDirectory = externalResolution
      ? getPackageDirectoryFromResolvedFile(externalResolution, packageName)
      : null;

    if (externalPackageDirectory) {
      candidateDirectories.add(externalPackageDirectory);
    }
  }

  return (
    [...candidateDirectories].sort(
      (left, right) =>
        left.split('/').length - right.split('/').length || left.localeCompare(right),
    )[0] ?? null
  );
}

export function getMainRuntimeOverrideTargets(rootDir = repoRoot) {
  return new Map(
    MAIN_EXTERNAL_RUNTIME_DEPENDENCY_POLICIES.filter(
      (entry) => entry.strategy === 'bundler-override',
    ).map(({ packageName }) => [
      packageName,
      resolveMainRuntimeOverrideTarget(rootDir, packageName),
    ]),
  );
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function getMainRuntimeOverrideAliases(rootDir = repoRoot) {
  const aliases = [];

  for (const [packageName, packageDirectory] of getMainRuntimeOverrideTargets(rootDir).entries()) {
    if (!packageDirectory) {
      continue;
    }

    const escapedPackageName = escapeRegex(packageName);

    aliases.push(
      {
        find: new RegExp(`^${escapedPackageName}$`),
        replacement: packageDirectory,
      },
      {
        find: new RegExp(`^${escapedPackageName}/(.+)$`),
        replacement: `${packageDirectory}/$1`,
      },
    );
  }

  return aliases;
}
