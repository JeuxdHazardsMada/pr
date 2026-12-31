const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(process.env.DB_FILE || 'casino.db');
db.exec(`
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, phone TEXT UNIQUE, name TEXT, password TEXT,
  birthdate TEXT, role TEXT DEFAULT 'user', balance INTEGER DEFAULT 0 CHECK(balance>=0));
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER REFERENCES users(id), expires INTEGER);
CREATE TABLE IF NOT EXISTS news(id INTEGER PRIMARY KEY, title TEXT, body TEXT, created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS transactions(id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id),
  type TEXT, amount INTEGER, reference TEXT UNIQUE, status TEXT, created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS matches(id INTEGER PRIMARY KEY, type TEXT, home TEXT, away TEXT, starts TEXT,
  odd_1 REAL, odd_x REAL, odd_2 REAL, result TEXT);
CREATE TABLE IF NOT EXISTS bets(id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id),
  match_id INTEGER REFERENCES matches(id), pick TEXT, stake INTEGER, odd REAL, status TEXT DEFAULT 'pending',
  payout INTEGER DEFAULT 0, created TEXT DEFAULT CURRENT_TIMESTAMP);
`);
function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
}
const q = (sql, ...a) => db.prepare(sql);
module.exports = {
  tx,
  get: (s, ...a) => q(s).get(...a),
  all: (s, ...a) => q(s).all(...a),
  run: (s, ...a) => q(s).run(...a),
};
