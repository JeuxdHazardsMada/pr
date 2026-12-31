try { process.loadEnvFile(__dirname + '/.env'); } catch {}
const http = require('node:http');
const crypto = require('node:crypto');
const { tx, get, all, run } = require('./db');
const engine = require('./engine');

const routes = [];
const route = (method, path, auth, handler) =>
  routes.push({ method, re: new RegExp('^' + path.replace(':id', '(\\d+)') + '$'), auth, handler });
class Err extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const need = (ok, msg, status = 400) => { if (!ok) throw new Err(status, msg); };
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const hash = (pw, salt = crypto.randomBytes(16).toString('hex')) =>
  salt + ':' + crypto.scryptSync(pw, salt, 64).toString('hex');
const verify = (pw, stored) =>
  crypto.timingSafeEqual(Buffer.from(hash(pw, stored.split(':')[0])), Buffer.from(stored));
// Numéro malgache au format 03XXXXXXXX (+261 accepté)
const normPhone = p => String(p ?? '').replace(/[\s.\-]/g, '').replace(/^\+?261/, '0');
const amountOk = n => Number.isSafeInteger(n) && n >= 100 && n <= 10_000_000;

// ---------- AUTH ----------
const attempts = new Map();
route('POST', '/auth/register', false, ({ body }) => {
  const { name, password, birthdate } = body;
  const phone = normPhone(body.phone);
  need(/^03[23478]\d{7}$/.test(phone), 'Numéro MVola, Orange na Airtel ihany (03X XX XXX XX)');
  need(typeof name === 'string' && name.trim(), 'Anarana ilaina');
  need(typeof password === 'string' && password.length >= 8, 'Mot de passe: 8 caractères farafahakeliny');
  const born = new Date(birthdate);
  const limit = new Date(); limit.setFullYear(limit.getFullYear() - 18);
  need(!isNaN(born) && born <= limit, '18 taona no ho miakatra ihany', 403);
  need(!get('SELECT 1 FROM users WHERE phone=?', phone), 'Efa misy io numéro io', 409);
  run('INSERT INTO users(phone,name,password,birthdate) VALUES(?,?,?,?)', phone, name.trim(), hash(password), birthdate);
  return { message: 'Voasoratra' };
});
route('POST', '/auth/login', false, ({ body, ip }) => {
  const phone = normPhone(body.phone);
  const key = ip + phone, now = Date.now();
  const a = attempts.get(key);
  const cur = a && a.until > now ? a : { n: 0, until: now + 15 * 60_000 };
  need(cur.n < 5, 'Andrana be loatra, miandrasa 15 mn', 429);
  const u = get('SELECT * FROM users WHERE phone=?', phone);
  if (!u || !verify(String(body.password), u.password)) {
    cur.n++; attempts.set(key, cur);
    throw new Err(401, 'Numéro na mot de passe diso');
  }
  attempts.delete(key);
  const token = crypto.randomBytes(32).toString('hex');
  run('INSERT INTO sessions VALUES(?,?,?)', sha(token), u.id, now + 7 * 864e5);
  return { token };
});
route('POST', '/auth/logout', 'user', ({ token }) => {
  run('DELETE FROM sessions WHERE token=?', sha(token));
  return { message: 'Tafavoaka' };
});

// ---------- ACCUEIL ----------
route('GET', '/home', false, () => ({
  news: all('SELECT * FROM news ORDER BY id DESC LIMIT 20'),
  social: { facebook: process.env.FACEBOOK_URL || null, telegram: process.env.TELEGRAM_URL || null,
    instagram: process.env.INSTAGRAM_URL || null,
    whatsapp: process.env.WHATSAPP_URL || null },
}));

// ---------- VIRTUEL / CASINO / LIVE ----------
route('GET', '/virtual', 'user', () => ({
  matches: all("SELECT * FROM matches WHERE type='virtual' AND result IS NULL ORDER BY starts"),
}));
route('GET', '/casino/games', 'user', async () => {
  if (!process.env.CASINO_API_URL) return { games: [] };
  try { return await (await fetch(process.env.CASINO_API_URL, { signal: AbortSignal.timeout(5000) })).json(); }
  catch { throw new Err(502, 'API casino tsy mamaly'); }
});
route('GET', '/live/football', 'user', require('./live'));

// ---------- PARIS ----------
route('POST', '/bets', 'user', ({ user, body }) => tx(() => {
  const { matchId, pick, stake } = body;
  need(['1', 'x', '2'].includes(pick), "pick: '1', 'x' na '2'");
  need(amountOk(stake), 'Mise diso (100 à 10 000 000 Ar)');
  const m = get('SELECT * FROM matches WHERE id=?', Number(matchId));
  need(m && !m.result && Date.parse(m.starts) > Date.now(), 'Mihidy ny pari amin’io match io', 409);
  const paid = run('UPDATE users SET balance=balance-? WHERE id=? AND balance>=?', stake, user.id, stake);
  need(paid.changes, 'Tsy ampy ny solde', 402);
  const odd = m['odd_' + pick];
  const r = run('INSERT INTO bets(user_id,match_id,pick,stake,odd) VALUES(?,?,?,?,?)', user.id, m.id, pick, stake, odd);
  return { betId: Number(r.lastInsertRowid), odd, potential: Math.floor(stake * odd) };
}));

// ---------- COMPTE ----------
route('GET', '/account/me', 'user', ({ user }) => user);
route('GET', '/account/transactions', 'user', ({ user }) =>
  all('SELECT * FROM transactions WHERE user_id=? ORDER BY id DESC', user.id));
route('GET', '/account/bets', 'user', ({ user }) =>
  all(`SELECT b.*, m.home, m.away FROM bets b JOIN matches m ON m.id=b.match_id
       WHERE b.user_id=? ORDER BY b.id DESC`, user.id));
route('GET', '/account/games', 'user', ({ user }) =>
  all(`SELECT b.id, m.type, m.home, m.away, m.result, b.status, b.stake, b.payout FROM bets b
       JOIN matches m ON m.id=b.match_id WHERE b.user_id=? AND b.status!='pending' ORDER BY b.id DESC`, user.id));
for (const c of ['method', 'phone', 'note', 'sms']) try { run(`ALTER TABLE transactions ADD COLUMN ${c} TEXT`); } catch {}
// Numéros qui reçoivent les dépôts. USSD : à tester sur chaque opérateur avec une petite somme.
const OPS = {
  mvola: { name: 'MVola', prefix: /^03[48]\d{7}$/, number: process.env.MVOLA_NUMBER || '0383955105', ussd: (n, a) => `#111*1*2*${n}*${a}#` },
  orange: { name: 'Orange Money', prefix: /^03[27]\d{7}$/, number: process.env.ORANGE_NUMBER || '0379594257', ussd: (n, a) => `#144*1*1*${n}*${a}#` },
  airtel: { name: 'Airtel Money', prefix: /^033\d{7}$/, number: process.env.AIRTEL_NUMBER || '0339225323', ussd: (n, a) => `*436*2*1*1*${n}*${a}#` },
};
// L'opérateur et le numéro viennent TOUJOURS du compte, jamais de la requête
const payInfo = (user, amount) => {
  const method = Object.keys(OPS).find(k => OPS[k].prefix.test(user.phone));
  need(method, 'Le numéro du compte n’est pas un numéro MVola, Orange ou Airtel');
  need(amountOk(amount), 'Montant invalide (100 à 10 000 000 Ar)');
  const o = OPS[method];
  return { method, name: o.name, phone: user.phone, number: o.number, ussd: o.ussd(o.number, amount) };
};
const addTx = (user, type, p, amount, reference) => {
  const r = run('INSERT INTO transactions(user_id,type,amount,reference,status,method,phone) VALUES(?,?,?,?,\'pending\',?,?)',
    user.id, type, amount, reference, p.method, p.phone);
  const id = Number(r.lastInsertRowid);
  // Texte du SMS fabriqué par le serveur et gardé tel quel
  const sms = `MADBETMG ${type === 'deposit' ? 'DEPOT' : 'RETRAIT'} #${id} : ${amount} Ar. Compte ${p.phone}.` +
    (reference ? ` Ref ${reference.split(':')[1]}.` : '');
  run('UPDATE transactions SET sms=? WHERE id=?', sms, id);
  return { id, status: 'pending', sms, number: p.number };
};
route('POST', '/payments/prepare', 'user', ({ user, body }) =>
  ({ ...payInfo(user, body.amount), holder: process.env.MERCHANT_NAME || null }));
route('POST', '/account/deposit', 'user', ({ user, body }) => tx(() => {
  const p = payInfo(user, body.amount);
  const ref = String(body.reference || '').trim().toUpperCase();
  need(/^[A-Z0-9.\-]{6,40}$/.test(ref), 'Référence de transaction invalide');
  const key = p.method + ':' + ref;
  need(!get('SELECT 1 FROM transactions WHERE reference=?', key), 'Référence déjà utilisée', 409);
  return addTx(user, 'deposit', p, body.amount, key);
}));
route('POST', '/account/withdraw', 'user', ({ user, body }) => tx(() => {
  const p = payInfo(user, body.amount);
  const { password } = get('SELECT password FROM users WHERE id=?', user.id);
  need(verify(String(body.password), password), 'Mot de passe incorrect', 403);
  const r = run('UPDATE users SET balance=balance-? WHERE id=? AND balance>=?', body.amount, user.id, body.amount);
  need(r.changes, 'Solde insuffisant', 402);
  return addTx(user, 'withdraw', p, body.amount, null);
}));

// ---------- ADMIN ----------
route('POST', '/admin/news', 'admin', ({ body }) => {
  need(body.title && body.body, 'title sy body ilaina');
  run('INSERT INTO news(title,body) VALUES(?,?)', body.title, body.body);
  return { ok: true };
});
route('POST', '/admin/matches', 'admin', ({ body: b }) => {
  need(['live', 'virtual'].includes(b.type) && b.home && b.away && Date.parse(b.starts), 'Match diso');
  need([b.odd1, b.oddX, b.odd2].every(o => typeof o === 'number' && o > 1), 'Cote diso');
  const r = run('INSERT INTO matches(type,home,away,starts,odd_1,odd_x,odd_2) VALUES(?,?,?,?,?,?,?)',
    b.type, b.home, b.away, b.starts, b.odd1, b.oddX, b.odd2);
  return { id: Number(r.lastInsertRowid) };
});
route('POST', '/admin/matches/:id/result', 'admin', ({ params: [id], body }) => tx(() => {
  need(['1', 'x', '2'].includes(body.result), 'Résultat diso');
  need(engine.settle(id, body.result), 'Match tsy hita na efa voaloa', 409);
  return { ok: true };
}));
route('POST', '/admin/matches/:id/score', 'admin', ({ params: [id], body }) => {
  need([body.home, body.away].every(n => Number.isInteger(n) && n >= 0), 'Score diso');
  run('UPDATE matches SET score_h=?, score_a=? WHERE id=? AND result IS NULL', body.home, body.away, id);
  return { ok: true };
});
route('GET', '/admin/transactions', 'admin', () => all(`SELECT t.*, u.name, u.phone AS account FROM transactions t
  JOIN users u ON u.id=t.user_id WHERE t.status='pending' ORDER BY t.id`));
route('POST', '/admin/transactions/:id', 'admin', ({ params: [id], body }) => tx(() => {
  need(typeof body.approve === 'boolean', 'approve: true/false');
  const t = get("SELECT * FROM transactions WHERE id=? AND status='pending'", id);
  need(t, 'Transaction introuvable ou déjà traitée', 409);
  const note = String(body.note || '').trim().slice(0, 100);
  need(!(t.type === 'withdraw' && body.approve) || note.length >= 6, 'Référence de l’envoi obligatoire');
  // dépôt validé => créditer ; retrait refusé => rembourser
  if ((t.type === 'deposit') === body.approve) run('UPDATE users SET balance=balance+? WHERE id=?', t.amount, t.user_id);
  run('UPDATE transactions SET status=?, note=? WHERE id=?', body.approve ? 'approved' : 'rejected', note, id);
  return { ok: true };
}));

// ---------- SERVER ----------
async function handle(req, res) {
  const send = (code, data) => {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(data));
  };
  try {
    const path = req.url.split('?')[0];
    if (req.method === 'GET' && path === '/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
      res.write(': ok\n\n');
      engine.clients.add(res);
      return res.on('close', () => engine.clients.delete(res));
    }
    if (req.method === 'GET' && path === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      const page = require('node:fs').readFileSync(__dirname + '/public/index.html', 'utf8');
      return res.end(page.replace('<head>', '<head><script>window.REAL=true</script>'));
    }
    const file = path === '/virtuel-app.html' || /^\/casino\/[\w-]+\.(html|js|css)$/.test(path);
    if (req.method === 'GET' && file) {
      res.writeHead(200, { 'Content-Type': ({ js: 'text/javascript', css: 'text/css' }[path.split('.').pop()] || 'text/html') + '; charset=utf-8' });
      return res.end(require('node:fs').readFileSync(__dirname + '/public' + path));
    }
    let params;
    const r = routes.find(x => x.method === req.method && (params = path.match(x.re)));
    need(r, 'Tsy hita', 404);
    const token = (req.headers.authorization || '').replace('Bearer ', '');
    let user;
    if (r.auth) {
      user = get(`SELECT u.id,u.phone,u.name,u.birthdate,u.role,u.balance FROM sessions s
        JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>?`, sha(token), Date.now());
      need(user, 'Midira aloha', 401);
      need(r.auth !== 'admin' || user.role === 'admin', 'Voarara', 403);
    }
    let raw = '';
    for await (const c of req) { raw += c; need(raw.length < 10_000, 'Lehibe loatra', 413); }
    let body = {};
    if (raw) { try { body = JSON.parse(raw) || {}; } catch { throw new Err(400, 'JSON diso'); } }
    const out = await r.handler({ body, user, token, params: params.slice(1), ip: req.socket.remoteAddress });
    send(200, out);
    if (req.method === 'POST' && r.auth) engine.broadcast();
  } catch (e) {
    if (!e.status) console.error(e);
    send(e.status || 500, { error: e.status ? e.message : 'Erreur serveur' });
  }
}
engine.start();
const port = process.env.PORT || 3000;
http.createServer(handle).listen(port, () => console.log('API: http://localhost:' + port));
