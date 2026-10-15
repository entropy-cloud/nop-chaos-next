// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RootErrorBoundary } from './RootErrorBoundary';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

function Boom(): never {
  throw new Error('route construction failed');
}

describe('RootErrorBoundary', () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    document.body.removeChild(container);
  });

  it('renders the fallback (not a blank screen) when a child throws', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    act(() => {
      root.render(
        <RootErrorBoundary>
          <Boom />
        </RootErrorBoundary>,
      );
    });

    expect(container.textContent).toContain('errors.appCrashTitle');
    expect(container.textContent).toContain('common.reload');

    errorSpy.mockRestore();
  });

  it('renders children normally when nothing throws', () => {
    act(() => {
      root.render(
        <RootErrorBoundary>
          <div>healthy content</div>
        </RootErrorBoundary>,
      );
    });

    expect(container.textContent).toContain('healthy content');
  });
});
