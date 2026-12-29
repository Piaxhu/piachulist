# CraftControl (frontend)

## Uruchomienie
Otwórz `index.html` w przeglądarce. GitHub Pages: wrzuć pliki do repozytorium,
Settings → Pages → Deploy from a branch → main / (root).

## Podłączenie API
W `js/config.js` ustaw `mode: 'api'` i `apiUrl`.

| Żądanie | Odpowiedź |
|---|---|
| POST /login {username,password} | {token} |
| POST /logout | {} |
| GET /me | {user:{id,name}} |
| GET /servers | {servers:[{id,name,version,status,host:{id,name}\|null,lastSave,backups:[{id,createdAt,sizeMB}]}]} |
| POST /servers/:id/start, /stop | {} |

Błędy: kod HTTP i {error}. status: offline, starting, online, stopping.

## Wymagania dla Workera i Agenta
- Hasła tylko jako hash z solą; wygasające tokeny; limit prób logowania; CORS tylko dla adresu strony.
- Start zakłada w D1 blokadę świata jedną atomową operacją: nigdy dwóch hostów naraz.
- Worker sam sprawdza, czy zatrzymuje host. Wyłączony przycisk to nie zabezpieczenie.
- Agent sam pyta Workera o polecenia i wysyła heartbeat.
- Blokada znika dopiero po udanym wysłaniu i weryfikacji zapisu.
- Utrata heartbeatu nie może automatycznie pozwolić na nadpisanie świata bez potwierdzenia.
- Nowa kopia powstaje przed usunięciem najstarszej.
