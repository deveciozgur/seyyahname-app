// Quick play (Low-Effort Mode): one-word completions, tap only, no typing, low stakes. The browser draws a round
// from this list; the server checks the picks against it (lib/core/grading.ts).
import type { QuickItem } from '../lib/core/grading.ts';

export const QUICK_ITEMS: QuickItem[] = [
  { theme: 'Gaming', text: 'I press ___ to start the game.', options: ['play', 'eat', 'sleep'], answer: 0 },
  { theme: 'Gaming', text: 'My character has three ___ left.', options: ['lives', 'chairs', 'trains'], answer: 0 },
  { theme: 'Gaming', text: 'We won! Let\'s play ___!', options: ['again', 'yesterday', 'never'], answer: 0 },
  { theme: 'Gaming', text: 'This level is very ___. I can\'t finish it.', options: ['hard', 'blue', 'hungry'], answer: 0 },
  { theme: 'Travel', text: 'Can I see your ___, please? (at the airport)', options: ['passport', 'pizza', 'pencil'], answer: 0 },
  { theme: 'Travel', text: 'The train ___ at 9 o\'clock.', options: ['leaves', 'cooks', 'sings'], answer: 0 },
  { theme: 'Travel', text: 'I want a room ___ two nights.', options: ['for', 'at', 'under'], answer: 0 },
  { theme: 'Travel', text: 'Excuse me, where is the ___? I need a taxi.', options: ['taxi rank', 'kitchen', 'library'], answer: 0 },
  { theme: 'Tech', text: 'My phone battery is ___. I need a charger.', options: ['low', 'tall', 'happy'], answer: 0 },
  { theme: 'Tech', text: 'Please ___ the app and try again.', options: ['restart', 'drink', 'paint'], answer: 0 },
  { theme: 'Tech', text: 'What\'s the Wi-Fi ___?', options: ['password', 'sandwich', 'weather'], answer: 0 },
  { theme: 'Culture', text: 'The concert starts ___ 8 p.m.', options: ['at', 'on', 'in'], answer: 0 },
  { theme: 'Culture', text: 'I love this song. Who ___ it?', options: ['sings', 'drives', 'opens'], answer: 0 },
  { theme: 'Culture', text: 'The museum is ___ on Mondays.', options: ['closed', 'tired', 'cheap'], answer: 0 },
  { theme: 'Daily life', text: 'I drink ___ every morning.', options: ['coffee', 'shoes', 'books'], answer: 0 },
  { theme: 'Daily life', text: 'She ___ to work by bus.', options: ['goes', 'go', 'going'], answer: 0 },
  { theme: 'Daily life', text: 'It\'s cold. Take your ___.', options: ['jacket', 'spoon', 'ticket'], answer: 0 },
  { theme: 'Daily life', text: 'I am ___ years old.', options: ['30', 'tall', 'from'], answer: 0 },
];
