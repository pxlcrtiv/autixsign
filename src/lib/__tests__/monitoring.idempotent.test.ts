import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Stub a minimal DOM so the module under test can register listeners.
type Listener = (event?: unknown) => void;

type StubWindow = {
  location: { pathname: string; protocol: string; hostname: string };
  addEventListener: (type: string, fn: Listener) => void;
  removeEventListener: (type: string, fn?: Listener) => void;
};

function makeWindow() {
  const listeners: Record<string, Listener[]> = {};
  const win: StubWindow = {
    location: { pathname: '/test', protocol: 'https:', hostname: 'localhost' },
    addEventListener: (type, fn) => {
      (listeners[type] ||= []).push(fn);
    },
    removeEventListener: () => {},
  };
  return { win, listeners };
}

describe('monitoring listener idempotency', () => {
  let win: StubWindow, listeners: Record<string, Listener[]>;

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
