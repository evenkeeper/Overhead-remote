// Reads a Google Calendar "secret address in iCal format" and returns events for the next 8 days.
'use strict';

function unfold(text) { return text.replace(/\r?\n[ \t]/g, ''); }
function unescape(v) { return (v || '').replace(/\\n/gi, ' ').replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\\\/g, '\\').trim(); }

// Offset in minutes of a time zone at a given UTC instant, using Intl.
function tzOffset(tz, date) {
  try {
    const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const p = Object.fromEntries(f.formatToParts(date).map(x => [x.type, x.value]));
    const asUTC = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
    return (asUTC - date.getTime()) / 60000;
  } catch (e) { return -new Date().getTimezoneOffset(); }
}
function parseDate(val, params) {
  const allDay = /VALUE=DATE(?!-)/.test(params) || /^\d{8}$/.test(val);
  const m = val.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?/);
  if (!m) return null;
  const [, Y, Mo, D, h = '00', mi = '00', s = '00', z] = m;
  if (allDay) return { date: new Date(+Y, +Mo - 1, +D), allDay: true };
  if (z) return { date: new Date(Date.UTC(+Y, +Mo - 1, +D, +h, +mi, +s)), allDay: false };
  const tz = (params.match(/TZID=([^;:]+)/) || [])[1];
  if (tz) { const guess = Date.UTC(+Y, +Mo - 1, +D, +h, +mi, +s); const off = tzOffset(tz, new Date(guess)); return { date: new Date(guess - off * 60000), allDay: false }; }
  return { date: new Date(+Y, +Mo - 1, +D, +h, +mi, +s), allDay: false };
}
const DAYS = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

function parse(text, from = new Date(), days = 8) {
  const lines = unfold(text).split(/\r?\n/), out = [], end = new Date(from.getTime() + days * 864e5);
  let ev = null;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') { ev = { ex: [] }; continue; }
    if (line === 'END:VEVENT') {
      if (ev && ev.start && ev.status !== 'CANCELLED') {
        const dur = ev.end ? ev.end.date - ev.start.date : (ev.start.allDay ? 864e5 : 36e5);
        const push = d => { if (d >= new Date(from.getTime() - 864e5) && d <= end && !ev.ex.includes(d.getTime())) out.push({ title: ev.title || 'Event', start: d.getTime(), end: d.getTime() + dur, allDay: ev.start.allDay, where: ev.where || '' }); };
        if (!ev.rrule) push(ev.start.date);
        else {
          const r = Object.fromEntries(ev.rrule.split(';').map(x => x.split('=')));
          const interval = +(r.INTERVAL || 1), until = r.UNTIL ? parseDate(r.UNTIL, '').date : null, count = r.COUNT ? +r.COUNT : Infinity;
          const byday = r.BYDAY ? r.BYDAY.split(',').map(d => DAYS[d.slice(-2)]) : null;
          let n = 0; const s0 = ev.start.date;
          for (let i = 0; i < 800 && n < count; i++) {
            let d;
            if (r.FREQ === 'DAILY') d = new Date(s0.getTime() + i * interval * 864e5);
            else if (r.FREQ === 'WEEKLY') {
              const wk = Math.floor(i / 7), dd = i % 7; if (wk % interval) continue;
              d = new Date(s0.getFullYear(), s0.getMonth(), s0.getDate() + i, s0.getHours(), s0.getMinutes(), s0.getSeconds());
              if (byday ? !byday.includes(d.getDay()) : dd !== 0) continue;
            } else if (r.FREQ === 'MONTHLY') d = new Date(s0.getFullYear(), s0.getMonth() + i * interval, s0.getDate(), s0.getHours(), s0.getMinutes());
            else if (r.FREQ === 'YEARLY') d = new Date(s0.getFullYear() + i * interval, s0.getMonth(), s0.getDate(), s0.getHours(), s0.getMinutes());
            else break;
            if (until && d > until) break;
            n++; if (d > end) break; push(d);
          }
        }
      }
      ev = null; continue;
    }
    if (!ev) continue;
    const i = line.indexOf(':'); if (i < 0) continue;
    const left = line.slice(0, i), val = line.slice(i + 1), [name, ...pp] = left.split(';'), params = pp.join(';');
    if (name === 'SUMMARY') ev.title = unescape(val);
    else if (name === 'LOCATION') ev.where = unescape(val);
    else if (name === 'DTSTART') ev.start = parseDate(val, params);
    else if (name === 'DTEND') ev.end = parseDate(val, params);
    else if (name === 'RRULE') ev.rrule = val;
    else if (name === 'STATUS') ev.status = val;
    else if (name === 'EXDATE') val.split(',').forEach(v => { const d = parseDate(v, params); if (d) ev.ex.push(d.date.getTime()); });
  }
  return out.sort((a, b) => a.start - b.start).slice(0, 80);
}

async function fetchCalendar(url, fetchImpl) {
  if (!url) return { ok: false, events: [], error: 'No calendar connected' };
  const u = url.trim().replace(/^webcal:\/\//i, 'https://');
  try {
    const r = await fetchImpl(u, { headers: { 'User-Agent': 'Overhead/1.0' } });
    if (!r.ok) return { ok: false, events: [], error: 'Calendar link answered ' + r.status };
    const text = await r.text();
    if (!/BEGIN:VCALENDAR/.test(text)) return { ok: false, events: [], error: 'That link is not an iCal calendar' };
    return { ok: true, events: parse(text) };
  } catch (e) { return { ok: false, events: [], error: 'Could not reach the calendar' }; }
}

module.exports = { fetchCalendar, parse };
