// Talks to Claude with the user's own API key, and turns replies into launcher actions.
'use strict';

const MODEL = 'claude-sonnet-5-5';
const SYSTEM = `You are the voice of Overhead, a TV launcher on a laptop connected to a ceiling projector in someone's bedroom. Their name, city and schedule come in the context below.
Answer in one to three short sentences that read well on a wall from bed. Plain text, no markdown.
You can also control Overhead. When the user asks for something Overhead can do, include actions.
Always reply with JSON only, in this shape: {"say":"...","actions":[...]}
Possible actions:
{"do":"open","app":"<app id>"} apps: ac Arcade (37 small games), yt YouTube, nf Netflix, cr Crunchyroll, pv Prime Video, dp Disney+, sh Shahid, tw Twitch, sp Spotify, ym YouTube Music, an Anghami, sc SoundCloud, gm Retro games, xb Xbox Cloud, gf GeForce NOW, ch Chess, pk Poki, ka Khan Academy, co Coursera, td TED, du Duolingo, wk Wikipedia, wb Web, sky Tonight's sky, orb Solar system, apod NASA picture
{"do":"search","app":"<yt|nf|cr|sp|ym|wk|wb|tw|td|sc>","q":"<query>"}
{"do":"music","on":true|false}   (Overhead's own lo-fi radio)
{"do":"sleep","minutes":<number>}   (sleep timer with fading)
{"do":"mood","mood":"Live|Dawn|Day|Sunset|Night","minutes":<number or 0 for until changed>}
{"do":"volume","percent":<0-100>}
{"do":"screen_off"}
{"do":"alarm","hour":<0-23>,"minute":<0-59>,"label":"University|Wake up|Lab|Gym|Work|Nap"}
{"do":"home"}
If no action fits, use an empty list. Context about now is given in the first user message.`;

async function ask({ key, question, context, history, fetchImpl }) {
  if (!key) return { ok: false, say: 'Connect Claude first: on your phone remote, open More, then Claude under Connect, and paste your API key.' };
  const messages = [...(history || []).slice(-8), { role: 'user', content: `Context: ${context}\n\nUser: ${question}` }];
  try {
    const r = await fetchImpl('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: MODEL, max_tokens: 500, system: SYSTEM, messages })
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const msg = j && j.error && j.error.message ? j.error.message : 'status ' + r.status;
      return { ok: false, say: r.status === 401 ? 'That API key was not accepted. Paste it again from your phone.' : 'Claude could not answer right now (' + msg + ').' };
    }
    const text = (j.content || []).filter(c => c.type === 'text').map(c => c.text).join('').trim();
    let parsed = null;
    try { parsed = JSON.parse(text.replace(/^```(?:json)?|```$/g, '').trim()); } catch (e) { const m = text.match(/\{[\s\S]*\}/); if (m) try { parsed = JSON.parse(m[0]); } catch (e2) {} }
    const say = parsed && typeof parsed.say === 'string' ? parsed.say : text;
    const actions = parsed && Array.isArray(parsed.actions) ? parsed.actions.slice(0, 4) : [];
    return { ok: true, say, actions, turn: [{ role: 'user', content: question }, { role: 'assistant', content: text }] };
  } catch (e) { return { ok: false, say: 'Claude could not be reached. Check the laptop’s internet.' }; }
}

module.exports = { ask, MODEL };
