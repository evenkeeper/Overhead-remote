// World headlines and market prices for the wall. Fetched by the laptop, cached for 15 minutes.
'use strict';

const FEEDS = [
  { src: 'BBC', url: 'https://feeds.bbci.co.uk/news/world/rss.xml' },
  { src: 'Al Jazeera', url: 'https://www.aljazeera.com/xml/rss/all.xml' },
  { src: 'The Guardian', url: 'https://www.theguardian.com/world/rss' },
  { src: 'NPR', url: 'https://feeds.npr.org/1004/rss.xml' },
  { src: 'BBC Business', url: 'https://feeds.bbci.co.uk/news/business/rss.xml' },
  { src: 'BBC Tech', url: 'https://feeds.bbci.co.uk/news/technology/rss.xml' }
];

const MARKETS = [
  { sym: '^GSPC', name: 'S&P 500' },
  { sym: '^IXIC', name: 'Nasdaq' },
  { sym: '^DJI', name: 'Dow Jones' },
  { sym: 'BTC-USD', name: 'Bitcoin', money: '$' },
  { sym: 'GC=F', name: 'Gold', money: '$' },
  { sym: 'CL=F', name: 'Oil', money: '$' },
  { sym: 'EGP=X', name: 'Dollar in pounds', money: 'E£' },
  { sym: 'NVDA', name: 'Nvidia', money: '$' },
  { sym: 'AAPL', name: 'Apple', money: '$' },
  { sym: 'TSLA', name: 'Tesla', money: '$' }
];

const UA = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36' };
const decode = s => String(s || '')
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/<[^>]+>/g, '')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(+n)).replace(/\s+/g, ' ').trim();
const tag = (xml, t) => { const m = xml.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`)); return m ? decode(m[1]) : ''; };

async function get(url, ms = 9000) {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r;
}

async function feed(f) {
  try {
    const xml = await (await get(f.url)).text();
    return (xml.match(/<item[\s>][\s\S]*?<\/item>/g) || []).slice(0, 12).map(it => {
      const img = (it.match(/<media:(?:thumbnail|content)[^>]+url="([^"]+)"/) || it.match(/<enclosure[^>]+url="([^"]+)"/) || [])[1] || '';
      const t = Date.parse(tag(it, 'pubDate')) || 0;
      return { src: f.src, title: tag(it, 'title'), desc: tag(it, 'description').slice(0, 260), link: tag(it, 'link'), img, t };
    }).filter(x => x.title);
  } catch (e) { return []; }
}

async function quote(m) {
  try {
    const r = await get(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(m.sym)}?range=5d&interval=1h`);
    const j = await r.json(); const res = j.chart.result[0], meta = res.meta;
    const closes = (res.indicators.quote[0].close || []).filter(v => v != null);
    const price = meta.regularMarketPrice, prev = meta.chartPreviousClose || meta.previousClose || closes[0];
    return { ...m, price, change: prev ? (price - prev) / prev * 100 : 0, spark: closes.filter((_v, i) => i % 3 === 0).slice(-30) };
  } catch (e) { return null; }
}

// Spread the stories so one outlet doesn't fill the screen, newest first.
function mix(lists) {
  const seen = new Set(), out = [];
  lists.forEach(l => l.sort((a, b) => b.t - a.t));
  for (let i = 0; i < 12; i++) for (const l of lists) {
    const x = l[i]; if (!x) continue;
    const k = x.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').slice(0, 50);
    if (seen.has(k)) continue; seen.add(k); out.push(x);
  }
  return out.slice(0, 40);
}

let cache = null, at = 0, busy = null;
async function load(force) {
  if (!force && cache && Date.now() - at < 15 * 60000) return cache;
  if (busy) return busy;
  busy = (async () => {
    const [lists, quotes] = await Promise.all([Promise.all(FEEDS.map(feed)), Promise.all(MARKETS.map(quote))]);
    const stories = mix(lists);
    if (stories.length || !cache) { cache = { stories, markets: quotes.filter(Boolean), at: Date.now() }; at = Date.now(); }
    return cache;
  })().finally(() => { busy = null; });
  return busy;
}

module.exports = { load };
