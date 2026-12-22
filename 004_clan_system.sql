-- جدول کلن‌ها
CREATE TABLE IF NOT EXISTS clans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE,
  chat_id INTEGER UNIQUE,
  name TEXT,
  leader_id INTEGER,
  photo_id TEXT,
  wins INTEGER DEFAULT 0,
  losses INTEGER DEFAULT 0,
  is_at_war INTEGER DEFAULT 0,
  created_at INTEGER DEFAULT 0
);

-- جدول اعضای کلن
CREATE TABLE IF NOT EXISTS clan_members (
  clan_id INTEGER,
  user_id INTEGER,
  joined_at INTEGER,
  PRIMARY KEY (clan_id, user_id)
);

-- جدول انبار کلن
CREATE TABLE IF NOT EXISTS clan_inventory (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  clan_id INTEGER,
  item_type TEXT,
  quantity INTEGER DEFAULT 0
);

-- جدول تاریخچه جنگ‌ها
CREATE TABLE IF NOT EXISTS clan_wars (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  clan1_id INTEGER,
  clan2_id INTEGER,
  winner_id INTEGER,
  created_at INTEGER
);
