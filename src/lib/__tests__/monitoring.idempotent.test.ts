import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Stub a minimal DOM so the module under test can register listeners.
function makeWindow() {
  const listeners: Record<string, Function[]> = {};
  const win: any = {
    location: { pathname: '/test', protocol: 'https:', hostname: 'localhost' },
    addEventListener: (type: string, fn: Function) => {
      (listeners[type] ||= []).push(fn);
    },
    removeEventListener: () => {},
  };
  return { win, listeners };
}

describe('monitoring listener idempotency', () => {
  let win: any, listeners: Record<string, Function[]>;

  beforeEach(() => {
    const m = makeWindow();
    win = m.win;
    listeners = m.listeners;
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', {
      addEventListener: win.addEventListener,
      removeEventListener: win.removeEventListener,
      visibilityState: 'visible',
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('registers error listeners at most once across multiple registrations', async () => {
    const mod = await import('../monitoring');
    // Call the public registration several times (simulates HMR re-import).
    mod.registerMonitoringListeners();
    mod.registerMonitoringListeners();
    mod.registerMonitoringListeners();

    const errorCount = (listeners['error'] || []).length;
    expect(errorCount).toBe(1);
  });
});
