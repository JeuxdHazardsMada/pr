// Scores en direct (API-Football). La clé reste sur le serveur ; le cache protège le quota.
const every = Math.max(15, Number(process.env.LIVE_INTERVAL) || 900) * 1000;
let data = { matches: [], updated: null, error: null }, next = 0, pending = null;
async function load() {
  next = Date.now() + every;
  try {
    const r = await fetch('https://v3.football.api-sports.io/fixtures?live=all',
      { headers: { 'x-apisports-key': process.env.API_FOOTBALL_KEY }, signal: AbortSignal.timeout(8000) });
    const j = await r.json();
    const errors = Object.values(j.errors || {});
    if (!r.ok || errors.length) throw new Error(errors.join(' ') || 'HTTP ' + r.status);
    data = { updated: new Date().toISOString(), error: null, matches: j.response.map(f => ({
      id: f.fixture.id, league: f.league.name, home: f.teams.home.name, away: f.teams.away.name,
      scoreHome: f.goals.home ?? 0, scoreAway: f.goals.away ?? 0, minute: f.fixture.status.elapsed })) };
  } catch (e) { console.error('[live]', e.message); data = { ...data, error: 'Scores indisponibles pour le moment' }; }
}
module.exports = async () => {
  if (!process.env.API_FOOTBALL_KEY) return { ...data, error: 'API_FOOTBALL_KEY manquante sur le serveur' };
  if (!pending && Date.now() >= next) pending = load().finally(() => pending = null);
  await pending;
  return data;
};
