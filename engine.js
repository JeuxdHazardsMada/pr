// Synchronisation temps réel avec vos API (live et virtuel)
const { tx, get, all, run } = require('./db');
for (const c of ['score_h INTEGER DEFAULT 0','score_a INTEGER DEFAULT 0','ext TEXT','minute INTEGER']) try { run('ALTER TABLE matches ADD COLUMN ' + c); } catch {}
const clients = new Set(), last = {};
const broadcast = () => clients.forEach(res => res.write('data: update\n\n'));
function settle(id, result) {
  if (!run('UPDATE matches SET result=? WHERE id=? AND result IS NULL', result, id).changes) return false;
  for (const b of all("SELECT * FROM bets WHERE match_id=? AND status='pending'", id)) {
    const payout = b.pick === result ? Math.floor(b.stake * b.odd) : 0;
    run('UPDATE bets SET status=?, payout=? WHERE id=?', payout ? 'won' : 'lost', payout, b.id);
    run('UPDATE users SET balance=balance+? WHERE id=?', payout, b.user_id);
  }
  return true;
}
// Adaptez cette fonction au format JSON de votre API
const adapt = m => ({ ext: String(m.id), home: String(m.home), away: String(m.away), starts: new Date(m.starts).toISOString(),
  o: [m.odds?.['1'], m.odds?.x, m.odds?.['2']].map(Number), sh: m.scoreHome | 0, sa: m.scoreAway | 0,
  minute: m.minute ?? null, result: ['1','x','2'].includes(m.result) ? m.result : null });
async function sync(type, url) {
  const text = await (await fetch(url, { signal: AbortSignal.timeout(4000) })).text();
  if (text === last[type]) return;
  tx(() => {
    for (const m of JSON.parse(text).matches.map(adapt)) {
      if (!m.o.every(o => o > 1)) continue;
      const ext = type + ':' + m.ext;
      if (!get('SELECT 1 FROM matches WHERE ext=?', ext))
        run('INSERT INTO matches(ext,type,home,away,starts) VALUES(?,?,?,?,?)', ext, type, m.home, m.away, m.starts);
      run('UPDATE matches SET starts=?,odd_1=?,odd_x=?,odd_2=?,score_h=?,score_a=?,minute=? WHERE ext=? AND result IS NULL',
        m.starts, ...m.o, m.sh, m.sa, m.minute, ext);
      if (m.result) settle(get('SELECT id FROM matches WHERE ext=?', ext).id, m.result);
    }
  });
  last[type] = text; broadcast();
}
function start() {
  for (const [type, url] of [['live', process.env.LIVE_API_URL], ['virtual', process.env.VIRTUAL_API_URL]]) {
    if (!url) continue;
    const loop = () => sync(type, url).catch(e => console.error(type, e.message)).finally(() => setTimeout(loop, 2000));
    loop();
  }
}
module.exports = { clients, broadcast, settle, start };
