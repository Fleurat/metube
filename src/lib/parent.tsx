import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';

/**
 * Parent gate. The PIN is never stored — only a salted SHA-256 hash in the
 * iOS Keychain / Android Keystore. An unlock lasts UNLOCK_MINUTES and ends the
 * moment the app goes to the background. Wrong guesses back off exponentially.
 */

const STORE_KEY = 'metube.parent.v1';
const UNLOCK_MINUTES = 10;
const FAILS_BEFORE_COOLDOWN = 5;
const BASE_COOLDOWN_MS = 30_000;
const IS_WEB = Platform.OS === 'web';

type Stored = { salt: string; hash: string; createdAt: number };

type ParentApi = {
  /** null until the store has been read */
  hasPin: boolean | null;
  unlocked: boolean;
  /** Epoch ms until which new attempts are refused (0 = none) */
  lockedUntil: number;
  failedAttempts: number;
  setPin: (pin: string) => Promise<void>;
  verify: (pin: string) => Promise<boolean>;
  changePin: (current: string, next: string) => Promise<boolean>;
  removePin: (current: string) => Promise<boolean>;
  lock: () => void;
  /** Push the auto-lock deadline out (call on parent-zone interaction) */
  touch: () => void;
};

const ParentContext = createContext<ParentApi | null>(null);

async function readStore(): Promise<Stored | null> {
  try {
    const raw = IS_WEB ? await AsyncStorage.getItem(STORE_KEY) : await SecureStore.getItemAsync(STORE_KEY);
    return raw ? (JSON.parse(raw) as Stored) : null;
  } catch {
    return null;
  }
}

async function writeStore(value: Stored | null): Promise<void> {
  if (IS_WEB) {
    if (value) await AsyncStorage.setItem(STORE_KEY, JSON.stringify(value));
    else await AsyncStorage.removeItem(STORE_KEY);
    return;
  }
  if (value) {
    await SecureStore.setItemAsync(STORE_KEY, JSON.stringify(value), {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  } else {
    await SecureStore.deleteItemAsync(STORE_KEY);
  }
}

async function hashPin(salt: string, pin: string): Promise<string> {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `${salt}:${pin}`);
}

export function isValidPin(pin: string): boolean {
  return /^\d{4,6}$/.test(pin);
}

export function ParentProvider({ children }: { children: React.ReactNode }) {
  const [stored, setStored] = useState<Stored | null | undefined>(undefined);
  const [unlocked, setUnlocked] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockedUntil, setLockedUntil] = useState(0);
  const lockTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let alive = true;
    readStore().then((s) => {
      if (alive) setStored(s);
    });
    return () => {
      alive = false;
    };
  }, []);

  const lock = useCallback(() => {
    if (lockTimer.current) clearTimeout(lockTimer.current);
    lockTimer.current = null;
    setUnlocked(false);
  }, []);

  const touch = useCallback(() => {
    if (lockTimer.current) clearTimeout(lockTimer.current);
    lockTimer.current = setTimeout(lock, UNLOCK_MINUTES * 60_000);
  }, [lock]);

  // Leaving the app (or switching apps) always re-locks the parent zone.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') lock();
    });
    return () => {
      sub.remove();
      if (lockTimer.current) clearTimeout(lockTimer.current);
    };
  }, [lock]);

  const setPin = useCallback(async (pin: string) => {
    if (!isValidPin(pin)) throw new Error('PIN must be 4–6 digits');
    const salt = Crypto.randomUUID();
    const value: Stored = { salt, hash: await hashPin(salt, pin), createdAt: Date.now() };
    await writeStore(value);
    setStored(value);
    setFailedAttempts(0);
    setLockedUntil(0);
    setUnlocked(true);
    touch();
  }, [touch]);

  const verify = useCallback(
    async (pin: string) => {
      if (!stored) return false;
      if (Date.now() < lockedUntil) return false;
      const ok = (await hashPin(stored.salt, pin)) === stored.hash;
      if (ok) {
        setFailedAttempts(0);
        setLockedUntil(0);
        setUnlocked(true);
        touch();
      } else {
        const fails = failedAttempts + 1;
        setFailedAttempts(fails);
        if (fails >= FAILS_BEFORE_COOLDOWN) {
          // 30 s, 60 s, 120 s … capped at ~16 min
          const factor = Math.min(32, 2 ** (fails - FAILS_BEFORE_COOLDOWN));
          setLockedUntil(Date.now() + BASE_COOLDOWN_MS * factor);
        }
      }
      return ok;
    },
    [stored, lockedUntil, failedAttempts, touch],
  );

  const changePin = useCallback(
    async (current: string, next: string) => {
      if (!stored) return false;
      if ((await hashPin(stored.salt, current)) !== stored.hash) return false;
      await setPin(next);
      return true;
    },
    [stored, setPin],
  );

  const removePin = useCallback(
    async (current: string) => {
      if (!stored) return false;
      if ((await hashPin(stored.salt, current)) !== stored.hash) return false;
      await writeStore(null);
      setStored(null);
      lock();
      return true;
    },
    [stored, lock],
  );

  const api = useMemo<ParentApi>(
    () => ({
      hasPin: stored === undefined ? null : stored !== null,
      unlocked,
      lockedUntil,
      failedAttempts,
      setPin,
      verify,
      changePin,
      removePin,
      lock,
      touch,
    }),
    [stored, unlocked, lockedUntil, failedAttempts, setPin, verify, changePin, removePin, lock, touch],
  );

  return <ParentContext.Provider value={api}>{children}</ParentContext.Provider>;
}

export function useParent(): ParentApi {
  const ctx = useContext(ParentContext);
  if (!ctx) throw new Error('useParent must be used inside ParentProvider');
  return ctx;
}
