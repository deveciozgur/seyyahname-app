import type { Metadata } from 'next';
import Gatekeeper from '@/components/Gatekeeper';
import { env } from '@/lib/server/env';
import { warnMissingConfig } from '@/lib/server/http';

export const metadata: Metadata = { title: { absolute: 'Unlock · Seyyahname Studio' }, alternates: { canonical: '/unlock' } };

const APP_PATHS = ['/', '/curriculum', '/vault', '/archive', '/coach'];

/**
 * The lock screen shows a single masked field, so signed-out visitors cannot tell whether the PIN is numeric
 * or how long it is. With UNLOCK_DIGIT_BOXES=1 a numeric PIN of 4-8 digits gets segmented digit boxes instead
 * (that many cells, which reveals the length).
 */
function pinDigits(pin: string): number | null {
  return env.unlockDigitBoxes && /^\d{4,8}$/.test(pin) ? pin.length : null;
}

export default async function UnlockPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const { next } = await searchParams;
  const target = typeof next === 'string' && APP_PATHS.includes(next) ? next : null;
  warnMissingConfig();
  return <Gatekeeper next={target} digits={pinDigits(env.pin)} configured={Boolean(env.pin)} />;
}
