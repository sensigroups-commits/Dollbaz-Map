# 🤖 ربات دول باز (Doll Baz Bot)

ربات تلگرامی برای رقابت سایز دول بین کاربران!

## 🚀 نصب و اجرا

1. **ساخت دیتابیس D1:**
   ```bash
   wrangler d1 create doll-baz-db


## Dol Baz Map integration

The Mini App is served by the existing `dollbaz` Worker from `public/`.
The read-only map API is available at `GET /api/map` and reads the existing
`DB` D1 binding (`doll-baz-db`). The bot webhook remains handled by `src/index.js`.

Before deploying:
1. Set `BOT_TOKEN` as a Cloudflare Worker secret (do not put it in this file).
2. Confirm the existing Worker uses the same D1 database ID in `wrangler.toml`.
3. Deploy this project as an update to the existing `dollbaz` Worker, not as a new Worker.
4. Set the Telegram Mini App URL to the existing Worker URL.

The previous plaintext BOT_TOKEN was intentionally removed from this package.
Rotate/revoke that token in BotFather because it was present in the uploaded source archive.
