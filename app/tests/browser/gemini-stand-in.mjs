// A local stand-in for the Gemini API: every chat gets the same coach reply, in two chunks, ending in a save block.
import http from 'node:http';

const CHUNKS = [
  '💪 **Strength Recognition:** "my friend" is clear.\n\n🔁 **Natural Recast:** Yesterday I went to the cinema with my friend.\n\n',
  '🎯 **Your turn:** What did you see?\n\n```save\n{"words":[{"word":"blockbuster","meaning":"gişe rekoru kıran film","cefr":"B1","example":"We watched a blockbuster."}],"patterns":[{"category":"Verb tense","before":"I go","after":"I went","rule":"Past simple for finished actions."}]}\n```',
];
const event = (text) => `data: ${JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ text }] }, finishReason: 'STOP' }] })}\n\n`;

http
  .createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      if (!req.url?.includes(':streamGenerateContent')) return res.end('ok');
      res.setHeader('content-type', 'text/event-stream');
      res.write(event(CHUNKS[0]));
      setTimeout(() => res.end(event(CHUNKS[1])), 100);
    });
  })
  .listen(Number(process.env.PORT), '127.0.0.1');
