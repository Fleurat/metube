/**
 * Web globals that youtubei.js expects. Hermes / React Native 0.86 already
 * provide most of them (URL, URLSearchParams, EventTarget, CustomEvent,
 * TextEncoder/TextDecoder); the fallbacks only install when something is missing.
 * Must be imported before `youtubei.js`, which captures these globals at load time.
 */
import * as Crypto from 'expo-crypto';

const g = globalThis as Record<string, unknown>;

if (typeof g.TextEncoder === 'undefined' || typeof g.TextDecoder === 'undefined') {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- only loaded when the runtime lacks it
  require('fast-text-encoding');
}

if (typeof g.EventTarget === 'undefined' || typeof g.Event === 'undefined') {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- only loaded when the runtime lacks it
  require('event-target-polyfill');
}

if (typeof g.CustomEvent === 'undefined') {
  const BaseEvent = g.Event as new (type: string, init?: EventInit) => Event;
  class CustomEventPolyfill<T = unknown> extends BaseEvent {
    detail: T;
    constructor(type: string, init?: CustomEventInit<T>) {
      super(type, init);
      this.detail = init?.detail as T;
    }
  }
  g.CustomEvent = CustomEventPolyfill;
}

// `crypto.randomUUID` / `getRandomValues` are used for session ids. On web/Node
// `globalThis.crypto` is a getter-only property, so only fill in what's missing.
const existing = g.crypto as Record<string, unknown> | undefined;
if (!existing) {
  g.crypto = {
    randomUUID: () => Crypto.randomUUID(),
    getRandomValues: <T extends ArrayBufferView | null>(array: T): T => {
      if (array) Crypto.getRandomValues(array as unknown as Uint8Array);
      return array;
    },
  };
} else {
  if (typeof existing.randomUUID !== 'function') existing.randomUUID = () => Crypto.randomUUID();
  if (typeof existing.getRandomValues !== 'function') {
    existing.getRandomValues = <T extends ArrayBufferView | null>(array: T): T => {
      if (array) Crypto.getRandomValues(array as unknown as Uint8Array);
      return array;
    };
  }
}

export {};
