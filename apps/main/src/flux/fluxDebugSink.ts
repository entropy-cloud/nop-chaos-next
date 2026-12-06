/**
 * Flux debug sink registry.
 *
 * `window.__fluxDebug` (see `fluxDebug.ts`) is always preserved. This registry
 * adds optional consumers (e.g. a nop-debugger kernel bridge) that want to
 * receive the same entries. Packaging is separate from enablement: a sink only
 * receives events once it is explicitly registered (runtime opt-in).
 */

import type { FluxDebugEntry } from './fluxDebug';

export type { FluxDebugEntry };

export type FluxDebugSink = (entry: FluxDebugEntry) => void;

const sinks = new Set<FluxDebugSink>();

export function registerFluxDebugSink(sink: FluxDebugSink): () => void {
  sinks.add(sink);
  return () => {
    sinks.delete(sink);
  };
}

export function clearFluxDebugSinks(): void {
  sinks.clear();
}

export function notifyFluxDebugSinks(entry: FluxDebugEntry): void {
  for (const sink of sinks) {
    try {
      sink(entry);
    } catch {
      // a misbehaving sink must never break flux recording
    }
  }
}
