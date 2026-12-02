import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';
import type { AuthTokens, OtpRequestResult } from '@ziv/shared';
import { Session, type SessionStatus, type StoredSession } from './session';

import { BACKEND, ENV } from '../env';

/** ZIV API address. Empty unless the build uses EXPO_PUBLIC_BACKEND=api (production never falls back to localhost). */
export const API_BASE = BACKEND === 'api' ? ((Constants.expoConfig?.extra?.apiUrl as string | undefined) || ENV.apiUrl) : '';
/**
 * Local fictional data for the features that have no server in this build:
 * everything with BACKEND=demo; Croisés, Live and introductions with
 * BACKEND=test (Supabase does not cover them yet). Always false with the API.
 */
export const DEMO_MODE = BACKEND !== 'api';

/**
 * API error. `code` is the machine-readable reason (`invalid_code`,
 * `conversation_closed`…), also exposed as `message`; `data` keeps the rest
 * of the body (`attemptsLeft`, `retryAfter`…).
 */
export class ApiError extends Error {
  constructor(public status: number, public code: string, public data: Record<string, unknown> = {}) { super(code); }

  static async from(res: Response) {
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    const code = typeof body.code === 'string' ? body.code : typeof body.message === 'string' ? body.message : 'http_error';
    return new ApiError(res.status, code, body);
  }
}

const KEY = 'ziv.session';
/** Key used before the 02/12/2026 rename, read once then moved to KEY. */
const OLD_KEY = 'kapara.session';
const LEGACY_KEY = 'token';

/** Tokens live in the OS keychain / keystore only. */
export const session = new Session(API_BASE, {
  async load() {
    void SecureStore.deleteItemAsync(LEGACY_KEY).catch(() => undefined);
    let raw = await SecureStore.getItemAsync(KEY);
    if (!raw) {
      raw = await SecureStore.getItemAsync(OLD_KEY).catch(() => null);
      if (raw) {
        await SecureStore.setItemAsync(KEY, raw).catch(() => undefined);
        void SecureStore.deleteItemAsync(OLD_KEY).catch(() => undefined);
      }
    }
    return raw ? (JSON.parse(raw) as StoredSession) : null;
  },
  async save(s) {
    if (s) await SecureStore.setItemAsync(KEY, JSON.stringify(s));
    else await SecureStore.deleteItemAsync(KEY);
  },
});

if (!DEMO_MODE) void session.init();

/** API session status. Screens use useAuthStatus (src/account), which also covers the demo account. */
export function useSessionStatus(): SessionStatus {
  return useSyncExternalStore(session.subscribe.bind(session), () => session.status);
}

const send = (path: string, init: RequestInit, token: string | null) => fetch(`${API_BASE}/v1${path}`, {
  ...init,
  headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...init.headers },
});

/**
 * Authenticated JSON call. The access token is refreshed before it expires;
 * a 401 triggers one refresh and one retry. If the refresh token is refused,
 * the session ends and the app returns to sign-in.
 */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  let token = await session.accessToken();
  let res = await send(path, init, token);
  if (res.status === 401 && token) {
    token = await session.afterUnauthorized(token);
    if (token) res = await send(path, init, token);
  }
  if (!res.ok) throw await ApiError.from(res);
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

/** Unauthenticated sign-in calls. */
async function publicPost<T>(path: string, body: unknown): Promise<T> {
  const res = await send(path, { method: 'POST', body: JSON.stringify(body) }, null);
  if (!res.ok) throw await ApiError.from(res);
  return res.json() as Promise<T>;
}

export const auth = {
  requestOtp: (email: string, locale?: string) => publicPost<OtpRequestResult>('/auth/otp/request', { email, locale }),
  async verifyOtp(email: string, code: string, locale?: string) {
    const t = await publicPost<AuthTokens>('/auth/otp/verify', { email, code, locale });
    await session.signIn(t);
    return t;
  },
  signOut: () => session.signOut(),
};
