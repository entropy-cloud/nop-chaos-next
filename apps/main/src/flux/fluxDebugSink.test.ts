import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { recordFluxDebug, recordFluxDiagnostic } from './fluxDebug';
import {
  clearFluxDebugSinks,
  notifyFluxDebugSinks,
  registerFluxDebugSink,
  type FluxDebugSink,
} from './fluxDebugSink';
import { installFluxDebuggerKernel, isFluxDebuggerEnabled } from './fluxDebugger';

let w: Record<string, unknown> & { __fluxDebug?: unknown[] };

beforeEach(() => {
  w = { __FLUX_DEBUG__: true, __FLUX_DEVTOOLS__: false, __fluxDebug: [] };
  vi.stubGlobal('window', w);
  clearFluxDebugSinks();
});

afterEach(() => {
  clearFluxDebugSinks();
  vi.unstubAllGlobals();
});

describe('fluxDebugSink', () => {
  it('notifies registered sinks and stops after unregister', () => {
    const sink = vi.fn<FluxDebugSink>();
    const off = registerFluxDebugSink(sink);
    notifyFluxDebugSinks({ phase: 'notify', ts: 1, level: 'info', message: 'x' });
    expect(sink).toHaveBeenCalledTimes(1);
    off();
    notifyFluxDebugSinks({ phase: 'notify', ts: 2, level: 'info', message: 'y' });
    expect(sink).toHaveBeenCalledTimes(1);
  });

  it('a throwing sink does not break recording', () => {
    registerFluxDebugSink(() => {
      throw new Error('boom');
    });
    const good = vi.fn<FluxDebugSink>();
    registerFluxDebugSink(good);
    expect(() => notifyFluxDebugSinks({ phase: 'error', ts: 1 })).not.toThrow();
    expect(good).toHaveBeenCalledTimes(1);
  });
});

describe('recordFluxDebug preserves __fluxDebug and notifies sinks', () => {
  it('recordFluxDebug pushes to __fluxDebug and notifies', () => {
    const sink = vi.fn<FluxDebugSink>();
    registerFluxDebugSink(sink);
    recordFluxDebug({ phase: 'request', url: '/r/X', method: 'POST' });
    expect(((w.__fluxDebug ?? []) as unknown[]).length).toBe(1);
    expect(sink).toHaveBeenCalledTimes(1);
    expect(sink.mock.calls[0][0].phase).toBe('request');
  });

  it('recordFluxDiagnostic always notifies + records, independent of __FLUX_DEBUG__', () => {
    w.__FLUX_DEBUG__ = false;
    const sink = vi.fn<FluxDebugSink>();
    registerFluxDebugSink(sink);
    recordFluxDiagnostic({ code: 'X', severity: 'error', source: 'renderer', message: 'bad' });
    expect(sink).toHaveBeenCalledTimes(1);
    expect(sink.mock.calls[0][0].phase).toBe('diagnostic');
    expect(
      ((w.__fluxDebug ?? []) as Array<{ phase?: string }>).some((e) => e.phase === 'diagnostic'),
    ).toBe(true);
  });
});

describe('flux debugger kernel gating', () => {
  it('isFluxDebuggerEnabled reads __FLUX_DEVTOOLS__', () => {
    expect(isFluxDebuggerEnabled()).toBe(false);
    w.__FLUX_DEVTOOLS__ = true;
    expect(isFluxDebuggerEnabled()).toBe(true);
  });

  it('returns null and does not load the artifact when disabled', async () => {
    const loader = vi.fn();
    const ctrl = await installFluxDebuggerKernel({ loader });
    expect(ctrl).toBeNull();
    expect(loader).not.toHaveBeenCalled();
  });

  it('creates + exposes kernel when enabled (loader injected)', async () => {
    w.__FLUX_DEVTOOLS__ = true;
    const createNopDebugger = vi.fn().mockReturnValue({ id: 'nop-chaos-next' });
    const installNopDebuggerWindowFlag = vi.fn();
    const loader = vi.fn().mockResolvedValue({ createNopDebugger, installNopDebuggerWindowFlag });

    const ctrl = await installFluxDebuggerKernel({ loader });

    expect(loader).toHaveBeenCalledTimes(1);
    expect(createNopDebugger).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'nop-chaos-next', exposeAutomationApi: true, enabled: true }),
    );
    expect(installNopDebuggerWindowFlag).toHaveBeenCalledWith({ exposeAutomationApi: true });
    expect(ctrl).toEqual({ id: 'nop-chaos-next' });
  });
});
