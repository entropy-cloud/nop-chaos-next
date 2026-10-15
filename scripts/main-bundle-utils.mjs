/**
 * Barrel for the main-app bundle analysis utilities. The implementation is split
 * across two modules to keep each file within the repo's size limit:
 *   - `main-bundle-package-graph.mjs` — workspace package discovery, dependency
 *     layers, and runtime override resolution.
 *   - `main-bundle-chunk-names.mjs` — chunk naming rules for the main bundle.
 */
export * from './main-bundle-package-graph.mjs';
export * from './main-bundle-chunk-names.mjs';
