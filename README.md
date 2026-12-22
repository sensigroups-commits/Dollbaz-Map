# دول باز — Dol Baz Mini App

A zoomable night-city map where every player of the bot is an eggplant.
No build step, no runtime dependencies. One Cloudflare Worker serves the static
files and a single read-only endpoint over the bot's existing D1 database.

```
public/            index.html, css/, js/, icons/ (custom SVG), fonts/, _headers
src/worker.js      GET /api/map: verifies Telegram initData, reads D1
test/              node test/worker.test.mjs   (Node 22.5+)
wrangler.jsonc     Worker, static assets, D1 binding
```

## 0. Before anything: secure the bot
The old bot's `wrangler.toml` holds the bot token in plain text.
1. In @BotFather send `/revoke`, pick the bot, copy the new token.
2. In the **bot** project delete the `BOT_TOKEN` line from `wrangler.toml` and run
   `npx wrangler secret put BOT_TOKEN`.
3. Re-run `setWebhook` with the new token. Add a `secret_token` while you are there and reject
   requests whose `X-Telegram-Bot-Api-Secret-Token` header differs: the bot currently accepts any
   POST, so anyone who finds its URL can forge updates, including admin commands.

## 1. GitHub
Create an empty repository (private is fine), then from this folder:
```bash
git init && git add . && git commit -m "Dol Baz mini app"
git branch -M main
git remote add origin https://github.com/<you>/dol-baz.git
git push -u origin main
```

## 2. Cloudflare
1. Dashboard → **Workers & Pages** → **Create** → **Import a repository** → choose the repo.
2. Worker name: `dol-baz-app` (keep it equal to `name` in `wrangler.jsonc`).
   Build command: empty. Deploy command: `npx wrangler deploy`.
3. After the first deploy: Worker → **Settings** → **Variables and Secrets** → add
   `BOT_TOKEN` as type **Secret** (same token the bot uses).
4. Check that `database_id` in `wrangler.jsonc` is the bot's database (it was copied from the
   bot's `wrangler.toml`). The app must live in the same Cloudflare account.

Every push to `main` now redeploys. Your URL looks like `https://dol-baz-app.<subdomain>.workers.dev`.
Preview the look in any browser with `/?demo=1` (fake players).

## 3. BotFather
1. `/mybots` → your bot → **Bot Settings** → **Menu Button** → send the URL, title `نقشه`.
2. **Bot Settings** → **Configure Mini App** → **Enable Mini App** → send the same URL.
   This adds the launch button on the bot's profile and enables `https://t.me/<bot>?startapp`,
   which also works from groups.

## 4. Optional: a /map command
In the bot's `src/index.js`, add this branch next to the other commands
(before `else if (command === "/help")`):
```js
} else if (command === "/map") {
  const button = isGroup
    ? { text: "نقشه‌ی شهر", url: `https://t.me/${env.BOT_USERNAME || "dollbaz_bot"}?startapp` }
    : { text: "نقشه‌ی شهر", web_app: { url: "https://dol-baz-app.<subdomain>.workers.dev" } };
  await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: msg.chat.id, text: "بادمجونت رو روی نقشه پیدا کن.", reply_markup: { inline_keyboard: [[button]] } }),
  });
```
Add `{ command: "map", description: "نقشه" }` to `setMyCommands` if you want it listed.

## Font
The app looks for `public/fonts/Yekan.woff2`, then loads it from jsDelivr, then tries a locally
installed Yekan, then falls back to Tahoma. To self-host (recommended), download `Yekan.woff2` and
`license.txt` from https://github.com/DediData/Yekan-Font (SIL OFL 1.1) into `public/fonts/`.

## Settings
| Where | What |
|---|---|
| `SHOW_SIZES` in `wrangler.jsonc` | `"false"` hides other players' sizes |
| `districtOf()` in `src/worker.js` | چوچولستان below 5 cm, دودولستان 5 to under 30, دول بازان 30+ (mirror it in `demoData()`) |
| `MAX_PLAYERS` in `src/worker.js` | map cap (4000, biggest first; the viewer is always included) |
| `DISTRICTS` in `public/js/world.js` | coastlines, colours, sign positions |
| `TITLES` in `public/js/app.js` | keep in step with the bot's `titles.js` |

## Privacy
Anyone who can open the Mini App sees every player's name and rank (and size unless hidden).
Telegram IDs are never sent to the client.

## Local development
```bash
npm install
cp .dev.vars.example .dev.vars   # use a test bot token
npm run dev                      # open http://localhost:8787/?demo=1
npm test
```
The local D1 database starts empty; demo mode needs no database.

## Troubleshooting
- **"Only opens from Telegram"**: opened in a normal browser, the `BOT_TOKEN` secret belongs to
  another bot, or the app has been open for over 24 hours.
- **Load error**: Worker → Logs. Usually a wrong `database_id` or a missing secret.
- **Old files after a deploy**: close the Mini App fully and reopen it.
