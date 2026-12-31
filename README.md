# Casino API (Node.js 22.13+, tsy mila npm install)

    node seed.js   # kaonty andrana
    node server.js  # sokafy http://localhost:3000

Admin: misoratra anarana, dia:
    node -e "require('./db').run(\"UPDATE users SET role='admin' WHERE phone=?\", '0340000000')"

Variables: PORT, DB_FILE, VIRTUAL_API_URL, FACEBOOK_URL, TELEGRAM_URL, INSTAGRAM_URL, LIVE_API_URL, CASINO_API_URL
Header: Authorization: Bearer <token>   |   Vola: Ariary (entier)

| Pejy | Endpoint |
|---|---|
| Auth | POST /auth/register {phone,name,password,birthdate:"YYYY-MM-DD"}, /auth/login, /auth/logout |
| Accueil | GET /home |
| Virtuel | GET /virtual |
| Casino | GET /casino/games |
| Live | GET /live/football |
| Paris | POST /bets {matchId,pick:"1|x|2",stake} |
| Compte | GET /account/me, /transactions, /bets, /games (eo ambanin'ny /account) |
| Vola | POST /payments/prepare {amount}, /account/deposit {amount,reference}, /account/withdraw {amount,password} |
| Admin | POST /admin/news, /admin/matches {type,home,away,starts,odd1,oddX,odd2}, /admin/matches/:id/result {result} |
| Admin | GET /admin/transactions, POST /admin/transactions/:id {approve} |

## Format attendu de vos API
LIVE_API_URL, VIRTUAL_API_URL : {"matches":[{"id":"1","home":"A","away":"B","starts":"ISO","odds":{"1":1.8,"x":3.2,"2":4},"scoreHome":0,"scoreAway":0,"minute":12,"result":null}]}
CASINO_API_URL : {"games":[{"name":"Roulette","url":"https://..."}]}

## Dépôt / retrait (MVola, Orange Money, Airtel Money)
Le dépôt et le retrait se font uniquement avec le numéro d'inscription (contrôlé par le serveur).
Numéros de réception par défaut : MVola 0383955105, Orange Money 0379594257, Airtel Money 0339225323.
SMS : texte généré par le serveur, envoyé par le client via son téléphone (lien sms:). USSD : lien tel:.
Variables : MERCHANT_NAME, MVOLA_NUMBER, ORANGE_NUMBER, AIRTEL_NUMBER
Dépôt : le client envoie l'argent, saisit la référence ; l'admin vérifie le SMS / relevé puis valide.
Retrait : la somme est bloquée ; l'admin envoie l'argent, saisit la référence puis valide (refus = remboursement).
