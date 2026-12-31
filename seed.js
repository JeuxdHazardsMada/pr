// Données d'essai, ho an'ny solosainao ihany (aza ampiasaina amin'ny production)
const crypto = require('node:crypto');
const { run, get } = require('./db');
const hash = pw => { const s = crypto.randomBytes(16).toString('hex'); return s + ':' + crypto.scryptSync(pw, s, 64).toString('hex'); };
for (const [phone, name, pw, role, bal] of [['0340000000','Mpilalao VIP','premium2026','user',250000],['0340000001','Admin','admin-essai-2026','admin',0]])
  run('INSERT OR IGNORE INTO users(phone,name,password,birthdate,role,balance) VALUES(?,?,?,?,?,?)', phone, name, hash(pw), '1995-01-01', role, bal);
console.log('Vonona');
