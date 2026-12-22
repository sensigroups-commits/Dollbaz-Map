-- افزودن ستون پنجره دوئل ۲۴ ساعته
ALTER TABLE users ADD COLUMN duel_window_start INTEGER DEFAULT 0;

-- جدول گروه‌هایی که ربات عضوشونه (فقط برای دیتابیس داخلی)
CREATE TABLE IF NOT EXISTS bot_groups (
  chat_id INTEGER PRIMARY KEY,
  chat_title TEXT,
  added_at INTEGER DEFAULT 0,
  last_seen INTEGER DEFAULT 0
);
