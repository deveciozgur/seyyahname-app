// The lock screen's only request. Kept apart from @/api, which pulls in the whole coaching store, the curriculum
// and the task bank: the unlock page then loads none of that.
import type { VerifyResponse } from './api-contract';
import { request } from './remote-fs';

/** Sends the PIN. A server that never answers must not leave the lock screen on "Verifying…" forever. */
export const verifyPin = (pin: string) => request<VerifyResponse>('/api/auth', { body: { pin }, signal: AbortSignal.timeout(15_000) });
