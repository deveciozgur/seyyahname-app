// Reads the coach chat's Server-Sent Events (POST /api/chat): `data: {"text": "..."}` per chunk, then
// `{"done": true}` or `{"error": "..."}`. A reply counts as complete only with the done event: a stream
// that just ends (a proxy timeout, the route's time limit, a dropped connection) was cut off.
import type { ChatEvent } from '../api-contract.ts';

export const CUT_OFF_MESSAGE = 'The reply was cut off before it finished. Please try again.';

export async function readChatEvents(reader: { read(): Promise<{ done: boolean; value?: string }> }, onText: (text: string) => void): Promise<void> {
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value ?? '';
    const events = buffer.split('\n\n');
    buffer = events.pop() ?? '';
    for (const ev of events) {
      const line = ev.split('\n').find((l) => l.startsWith('data: '));
      if (!line) continue;
      let data: ChatEvent;
      try {
        data = JSON.parse(line.slice(6));
      } catch {
        throw new Error('The coach sent a reply the app could not read. Please try again.');
      }
      if ('error' in data) throw new Error(data.error);
      if ('done' in data) return;
      if ('text' in data) onText(data.text);
    }
  }
  throw new Error(CUT_OFF_MESSAGE);
}
