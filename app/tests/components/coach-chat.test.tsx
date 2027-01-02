import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';
import { api, streamChat } from '@/api';
import CoachChat, { ChatProvider } from '@/components/CoachChat';

vi.mock('@/api', () => ({ api: { saveFromChat: vi.fn() }, streamChat: vi.fn() }));

const SAVE = '```save\n{"words":[{"word":"journey","meaning":"yolculuk","cefr":"A1","example":"My journey is long."}],"patterns":[{"category":"Verb tense","before":"I go","after":"I went","rule":"Past simple."}]}\n```';
const reply = (...chunks: string[]) => vi.mocked(streamChat).mockImplementation(async (_messages, { onText } = {}) => chunks.forEach((c) => onText?.(c)));
const show = (props: Partial<React.ComponentProps<typeof CoachChat>> = {}) =>
  render(
    <ChatProvider>
      <CoachChat docked llm {...props} />
    </ChatProvider>,
  );
const ask = async (text: string) => {
  const user = userEvent.setup();
  await user.type(screen.getByRole('textbox', { name: 'Message the coach' }), `${text}{Enter}`);
  return user;
};

beforeEach(() => {
  vi.mocked(streamChat).mockReset();
  vi.mocked(api.saveFromChat).mockReset();
});

test('a reply is shown without its save block, and Save to vault keeps what it offers', async () => {
  reply('💪 **Strength Recognition:** good ', `detail.\n\n${SAVE}`);
  const saved = { added: [{}], logged: [{}], profile: { sub_band: 'A1.1' } };
  vi.mocked(api.saveFromChat).mockResolvedValue(saved as never);
  const onSaved = vi.fn();
  show({ onSaved });
  const user = await ask('Yesterday I go out.');

  expect(vi.mocked(streamChat).mock.calls[0][0]).toEqual([{ role: 'user', content: 'Yesterday I go out.' }]);
  const offer = await screen.findByRole('region', { name: 'Keep from this reply' });
  expect(within(offer).getByText('yolculuk')).toBeTruthy();
  expect(screen.getByText('Strength Recognition:').tagName).toBe('STRONG');
  expect(document.body.textContent).not.toContain('"words"');
  expect(api.saveFromChat).not.toHaveBeenCalled();

  await user.click(within(offer).getByRole('button', { name: 'Save to vault' }));
  expect(await within(offer).findByText('Saved: 1 word and 1 polish pattern')).toBeTruthy();
  expect(vi.mocked(api.saveFromChat).mock.calls[0][0].words[0]).toMatchObject({ word: 'journey', meaning: 'yolculuk' });
  expect(within(offer).queryByRole('button')).toBeNull();
  expect(onSaved).toHaveBeenCalledWith({ profile: saved.profile });
  // The note is part of the stored conversation, so the offer does not come back after a reload.
  await waitFor(() => expect(JSON.parse(localStorage.getItem('coach.chat') ?? '[]')[1].saved).toBe('Saved: 1 word and 1 polish pattern'));
});

test('a failed save says so and can be tried again', async () => {
  reply(SAVE);
  vi.mocked(api.saveFromChat).mockRejectedValue(new Error('no connection'));
  show();
  const user = await ask('Hi');
  await user.click(await screen.findByRole('button', { name: 'Save to vault' }));
  expect((await screen.findByRole('alert')).textContent).toBe("Couldn't save: no connection");
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Save to vault' }).disabled).toBe(false);
});

test('a chat that fails shows the reason and leaves no empty reply behind', async () => {
  vi.mocked(streamChat).mockRejectedValue(new Error('Gemini took too long to answer.'));
  show();
  await ask('Hello coach');
  expect((await screen.findByRole('alert')).textContent).toBe('Gemini took too long to answer.');
  expect(screen.getByText('Hello coach')).toBeTruthy();
  expect(screen.queryByLabelText('The coach is typing')).toBeNull();
});

test('HTML in a reply is shown as text, never rendered', async () => {
  reply('Look: <img src=x onerror="alert(1)"> done');
  show();
  await ask('Hi');
  // Once in the reply and once in the line screen readers hear.
  expect((await screen.findAllByText(/<img src=x/)).length).toBeGreaterThan(0);
  expect(document.querySelector('img')).toBeNull();
});

test('without Gemini the chat is disabled and says why', () => {
  show({ llm: false });
  const box = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Message the coach' });
  expect(box.disabled).toBe(true);
  expect(document.getElementById(box.getAttribute('aria-describedby') ?? '')?.textContent).toContain('The AI coach is offline');
});
