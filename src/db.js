export async function getUser(env, userId) {
  return await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(userId).first();
}

export async function createUser(env, userId, username) {
  await env.DB.prepare(
    "INSERT INTO users (id, username, size, last_grow, duel_count, last_duel, plan, duel_window_start) VALUES (?, ?, 0, ?, 0, ?, 'free', ?)"
  ).bind(userId, username, Date.now() - 24 * 3600 * 1000, Date.now() - 24 * 3600 * 1000, Date.now() - 24 * 3600 * 1000).run();
}

export async function updateSize(env, userId, newSize) {
  await env.DB.prepare("UPDATE users SET size = ? WHERE id = ?").bind(newSize, userId).run();
}

export async function updateGrowTime(env, userId) {
  await env.DB.prepare("UPDATE users SET last_grow = ? WHERE id = ?").bind(Date.now(), userId).run();
}

// ثبت رشد روزانه به‌صورت اتمیک؛ درخواست هم‌زمان دوم نمی‌تواند رشد را دوباره اعمال کند.
export async function claimDailyGrow(env, userId, now = Date.now()) {
  const result = await env.DB.prepare(
    "UPDATE users SET size = COALESCE(size, 0) + 0.5, last_grow = ? WHERE id = ? AND COALESCE(last_grow, 0) <= ?"
  ).bind(now, userId, now - 24 * 3600 * 1000).run();
  return !!result.meta?.changes;
}

export async function updateDuelCount(env, userId, count) {
  await env.DB.prepare("UPDATE users SET duel_count = ?, last_duel = ? WHERE id = ?").bind(count, Date.now(), userId).run();
}

export async function resetDuelWindow(env, userId) {
  await env.DB.prepare(
    "UPDATE users SET duel_count = 0, duel_window_start = ? WHERE id = ?"
  ).bind(Date.now(), userId).run();
}

export async function incrementDuelCount(env, userId) {
  await env.DB.prepare(
    "UPDATE users SET duel_count = duel_count + 1 WHERE id = ?"
  ).bind(userId).run();
}

export async function deleteUser(env, userId) {
  const user = await getUser(env, userId);
  if (user?.plan === 'free') {
    await env.DB.prepare("DELETE FROM users WHERE id = ?").bind(userId).run();
  } else {
    await env.DB.prepare("UPDATE users SET size = 0, duel_count = 0, last_grow = 0, last_duel = 0 WHERE id = ?").bind(userId).run();
  }
}

export async function getAllUsers(env) {
  return await env.DB.prepare("SELECT * FROM users ORDER BY size DESC LIMIT 10").all();
}

export async function createDuelRequest(env, challengerId, opponentId, chatId, mode = 'kasa', amount = 0) {
  const result = await env.DB.prepare(
    "INSERT INTO duel_requests (challenger_id, opponent_id, chat_id, created_at, status, mode, amount) VALUES (?, ?, ?, ?, 'pending', ?, ?)"
  ).bind(challengerId, opponentId, chatId, Date.now(), mode, amount).run();
  return result.meta.last_row_id;
}

export async function getDuelRequest(env, requestId) {
  return await env.DB.prepare("SELECT * FROM duel_requests WHERE id = ?").bind(requestId).first();
}

export async function updateDuelRequestStatus(env, requestId, status) {
  await env.DB.prepare("UPDATE duel_requests SET status = ? WHERE id = ?").bind(status, requestId).run();
}

export async function getPendingRequest(env, challengerId) {
  await env.DB.prepare(
    "UPDATE duel_requests SET status = 'expired' WHERE status = 'pending' AND created_at <= ?"
  ).bind(Date.now() - 30000).run();

  return await env.DB.prepare(
    "SELECT * FROM duel_requests WHERE challenger_id = ? AND status = 'pending' AND created_at > ? ORDER BY created_at DESC LIMIT 1"
  ).bind(challengerId, Date.now() - 30000).first();
}

export async function addItem(env, userId, itemType) {
  await env.DB.prepare(
    "INSERT INTO items (user_id, item_type, uses_left, created_at) VALUES (?, ?, 1, ?)"
  ).bind(userId, itemType, Date.now()).run();
}

export async function getItem(env, userId, itemType) {
  return await env.DB.prepare(
    "SELECT * FROM items WHERE user_id = ? AND item_type = ? AND uses_left > 0 ORDER BY created_at DESC LIMIT 1"
  ).bind(userId, itemType).first();
}

export async function useItem(env, itemId) {
  const item = await env.DB.prepare("SELECT * FROM items WHERE id = ?").bind(itemId).first();
  if (item && item.uses_left > 1) {
    await env.DB.prepare("UPDATE items SET uses_left = uses_left - 1 WHERE id = ?").bind(itemId).run();
  } else {
    await env.DB.prepare("DELETE FROM items WHERE id = ?").bind(itemId).run();
  }
}

export async function getUserItems(env, userId) {
  const result = await env.DB.prepare(
    "SELECT item_type, COUNT(*) as count FROM items WHERE user_id = ? AND uses_left > 0 GROUP BY item_type"
  ).bind(userId).all();
  return result.results;
}

export async function paralyzeUser(env, userId, paralyzedBy, durationMs = 24 * 3600 * 1000) {
  await env.DB.prepare(
    "INSERT OR REPLACE INTO paralysis (user_id, paralyzed_until, paralyzed_by) VALUES (?, ?, ?)"
  ).bind(userId, Date.now() + durationMs, paralyzedBy).run();
}

export async function isParalyzed(env, userId) {
  return await env.DB.prepare(
    "SELECT * FROM paralysis WHERE user_id = ? AND paralyzed_until > ?"
  ).bind(userId, Date.now()).first();
}

export async function useTicket(env, userId) {
  const ticket = await getItem(env, userId, "ticket");
  if (ticket) {
    await useItem(env, ticket.id);
    return true;
  }
  return false;
}

export async function hasReceivedFreeTicket(env, userId) {
  return await env.DB.prepare(
    "SELECT * FROM free_tickets WHERE user_id = ?"
  ).bind(userId).first();
}

export async function markFreeTicketReceived(env, userId) {
  await env.DB.prepare(
    "INSERT OR REPLACE INTO free_tickets (user_id, received_at) VALUES (?, ?)"
  ).bind(userId, Date.now()).run();
}

export async function getCurrency(env, userId) {
  return await env.DB.prepare("SELECT * FROM currency WHERE user_id = ?").bind(userId).first();
}

export async function createCurrency(env, userId) {
  await env.DB.prepare(
    "INSERT OR IGNORE INTO currency (user_id, dollars) VALUES (?, 0)"
  ).bind(userId).run();
}

export async function addDollar(env, userId, amount) {
  await env.DB.prepare(
    "INSERT INTO currency (user_id, dollars) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET dollars = dollars + ?"
  ).bind(userId, amount, amount).run();
}

export async function removeDollar(env, userId, amount) {
  await env.DB.prepare(
    "UPDATE currency SET dollars = dollars - ? WHERE user_id = ?"
  ).bind(amount, userId).run();
}

export async function atomicMoneyConvert(env, userId) {
  const result = await env.DB.prepare(
    "UPDATE users SET size = size - 100 WHERE id = ? AND size >= 100"
  ).bind(userId).run();

  if (!result.meta.changes || result.meta.changes === 0) {
    return false;
  }

  await addDollar(env, userId, 1);
  return true;
}

export async function getActiveRing(env, chatId) {
  return await env.DB.prepare(
    "SELECT * FROM ufc_rings WHERE chat_id = ? AND status IN ('waiting', 'fighting') ORDER BY started_at DESC LIMIT 1"
  ).bind(chatId).first();
}

export async function createRing(env, chatId) {
  const now = Date.now();
  const endsAt = now + 60000;
  const result = await env.DB.prepare(
    "INSERT INTO ufc_rings (chat_id, status, started_at, ends_at) VALUES (?, 'waiting', ?, ?)"
  ).bind(chatId, now, endsAt).run();
  return result.meta.last_row_id;
}

export async function addParticipant(env, ringId, userId) {
  await env.DB.prepare(
    "INSERT OR IGNORE INTO ufc_participants (ring_id, user_id, joined_at) VALUES (?, ?, ?)"
  ).bind(ringId, userId, Date.now()).run();
}

export async function getParticipants(env, ringId) {
  return await env.DB.prepare(
    "SELECT up.*, u.username, u.size FROM ufc_participants up INNER JOIN users u ON up.user_id = u.id WHERE up.ring_id = ? ORDER BY u.size DESC"
  ).bind(ringId).all();
}

export async function getParticipantCount(env, ringId) {
  const result = await env.DB.prepare(
    "SELECT COUNT(*) as count FROM ufc_participants WHERE ring_id = ?"
  ).bind(ringId).first();
  return result?.count || 0;
}

export async function isParticipant(env, ringId, userId) {
  return await env.DB.prepare(
    "SELECT * FROM ufc_participants WHERE ring_id = ? AND user_id = ?"
  ).bind(ringId, userId).first();
}

export async function updateRingStatus(env, ringId, status) {
  await env.DB.prepare(
    "UPDATE ufc_rings SET status = ?, ended_at = ? WHERE id = ?"
  ).bind(status, status === "finished" ? Date.now() : null, ringId).run();
}

export async function getLastRing(env, chatId) {
  return await env.DB.prepare(
    "SELECT * FROM ufc_rings WHERE chat_id = ? ORDER BY started_at DESC LIMIT 1"
  ).bind(chatId).first();
}

export async function addUfcWin(env, userId) {
  await env.DB.prepare(
    "INSERT INTO ufc_stats (user_id, wins) VALUES (?, 1) ON CONFLICT(user_id) DO UPDATE SET wins = wins + 1"
  ).bind(userId).run();
}

export async function getUfcStats(env, userId) {
  return await env.DB.prepare("SELECT * FROM ufc_stats WHERE user_id = ?").bind(userId).first();
}

export async function getUfcChampion(env) {
  return await env.DB.prepare(
    "SELECT * FROM ufc_stats WHERE wins >= 100 ORDER BY wins DESC LIMIT 1"
  ).first();
}

export async function getUfcTop(env) {
  return await env.DB.prepare(
    "SELECT * FROM ufc_stats ORDER BY wins DESC LIMIT 1"
  ).first();
}

export async function registerUserToGroup(env, userId, groupId) {
  await env.DB.prepare(
    "INSERT OR IGNORE INTO user_groups (user_id, group_id, joined_at) VALUES (?, ?, ?)"
  ).bind(userId, groupId, Date.now()).run();
}

export async function getGroupTop(env, chatId, limit = 10) {
  return await env.DB.prepare(
    `SELECT u.* FROM users u 
     INNER JOIN user_groups ug ON u.id = ug.user_id 
     WHERE ug.group_id = ? 
     ORDER BY u.size DESC 
     LIMIT ?`
  ).bind(chatId, limit).all();
}

export async function registerBotGroup(env, chatId, chatTitle) {
  const now = Date.now();
  await env.DB.prepare(
    `INSERT INTO bot_groups (chat_id, chat_title, added_at, last_seen) 
     VALUES (?, ?, ?, ?) 
     ON CONFLICT(chat_id) DO UPDATE SET last_seen = ?, chat_title = ?`
  ).bind(chatId, chatTitle || "", now, now, now, chatTitle || "").run();
}

export async function getBotGroups(env) {
  return await env.DB.prepare(
    "SELECT * FROM bot_groups ORDER BY last_seen DESC"
  ).all();
}

export async function getBotGroupsCount(env) {
  const result = await env.DB.prepare(
    "SELECT COUNT(*) as count FROM bot_groups"
  ).first();
  return result?.count || 0;
}

export async function getAllBotGroups(env) {
  return await env.DB.prepare("SELECT chat_id FROM bot_groups").all();
}

export async function getClanByChatId(env, chatId) {
  return await env.DB.prepare("SELECT * FROM clans WHERE chat_id = ?").bind(chatId).first();
}

export async function getClanByCode(env, code) {
  return await env.DB.prepare("SELECT * FROM clans WHERE code = ?").bind(code).first();
}

export async function createClan(env, chatId, name, leaderId, photoId) {
  const code = Math.floor(100000 + Math.random() * 900000).toString();
  const result = await env.DB.prepare(
    "INSERT INTO clans (code, chat_id, name, leader_id, photo_id, created_at) VALUES (?, ?, ?, ?, ?, ?)"
  ).bind(code, chatId, name, leaderId, photoId, Date.now()).run();
  
  await env.DB.prepare(
    "INSERT INTO clan_members (clan_id, user_id, joined_at) VALUES (?, ?, ?)"
  ).bind(result.meta.last_row_id, leaderId, Date.now()).run();
  
  return result.meta.last_row_id;
}

export async function getClanMembersCount(env, clanId) {
  const result = await env.DB.prepare(
    "SELECT COUNT(*) as count FROM clan_members WHERE clan_id = ?"
  ).bind(clanId).first();
  return result?.count || 0;
}

export async function addClanMember(env, clanId, userId) {
  const result = await env.DB.prepare(
    "INSERT OR IGNORE INTO clan_members (clan_id, user_id, joined_at) VALUES (?, ?, ?)"
  ).bind(clanId, userId, Date.now()).run();
  return !!result.meta?.changes;
}

export async function removeClanMember(env, clanId, userId) {
  await env.DB.prepare(
    "DELETE FROM clan_members WHERE clan_id = ? AND user_id = ?"
  ).bind(clanId, userId).run();
}

export async function getUserClan(env, userId) {
  return await env.DB.prepare(
    "SELECT c.* FROM clans c INNER JOIN clan_members cm ON c.id = cm.clan_id WHERE cm.user_id = ?"
  ).bind(userId).first();
}

export async function getClanMembers(env, clanId) {
  return await env.DB.prepare(
    "SELECT u.* FROM users u INNER JOIN clan_members cm ON u.id = cm.user_id WHERE cm.clan_id = ? ORDER BY u.size DESC"
  ).bind(clanId).all();
}

export async function getClanInventory(env, clanId) {
  return await env.DB.prepare(
    "SELECT * FROM clan_inventory WHERE clan_id = ? AND quantity > 0"
  ).bind(clanId).all();
}

export async function addClanItem(env, clanId, itemType, amount = 1) {
  await env.DB.prepare(
    "INSERT INTO clan_inventory (clan_id, item_type, quantity) VALUES (?, ?, ?) ON CONFLICT(clan_id, item_type) DO UPDATE SET quantity = quantity + ?"
  ).bind(clanId, itemType, amount, amount).run();
}

export async function removeClanItem(env, clanId, itemType, amount = 1) {
  await env.DB.prepare(
    "UPDATE clan_inventory SET quantity = quantity - ? WHERE clan_id = ? AND item_type = ? AND quantity >= ?"
  ).bind(amount, clanId, itemType, amount).run();
}

export async function setClanWarStatus(env, clanId, status) {
  await env.DB.prepare("UPDATE clans SET is_at_war = ? WHERE id = ?").bind(status, clanId).run();
}

export async function updateClanStats(env, clanId, isWin) {
  if (isWin) {
    await env.DB.prepare("UPDATE clans SET wins = wins + 1 WHERE id = ?").bind(clanId).run();
  } else {
    await env.DB.prepare("UPDATE clans SET losses = losses + 1 WHERE id = ?").bind(clanId).run();
  }
}

export async function recordWar(env, clan1Id, clan2Id, winnerId) {
  await env.DB.prepare(
    "INSERT INTO clan_wars (clan1_id, clan2_id, winner_id, created_at) VALUES (?, ?, ?, ?)"
  ).bind(clan1Id, clan2Id, winnerId, Date.now()).run();
}

export async function getTopClans(env, limit = 10) {
  return await env.DB.prepare(
    "SELECT * FROM clans ORDER BY wins DESC, losses ASC LIMIT ?"
  ).bind(limit).all();
}

export async function getClansPaginated(env, limit, offset) {
  const results = await env.DB.prepare(
    "SELECT * FROM clans ORDER BY wins DESC, losses ASC LIMIT ? OFFSET ?"
  ).bind(limit, offset).all();
  
  const total = await env.DB.prepare("SELECT COUNT(*) as count FROM clans").first();
  return { results: results.results, total: total?.count || 0 };
}

// ===== توابع سهام =====
export async function getStockInvestment(env, userId) {
  return await env.DB.prepare("SELECT * FROM stock_investments WHERE user_id = ?").bind(userId).first();
}

export async function createStockInvestment(env, userId, companyId, employeeId, invested) {
  const result = await env.DB.prepare(
    "INSERT INTO stock_investments (user_id, company_id, employee_id, invested, current_value, last_check) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET company_id=excluded.company_id, employee_id=excluded.employee_id, invested=excluded.invested, current_value=excluded.current_value, last_check=excluded.last_check WHERE stock_investments.current_value <= 0"
  ).bind(userId, companyId, employeeId, invested, invested, Date.now()).run();
  return !!result.meta?.changes;
}

export async function updateStockValue(env, userId, newValue, expectedLastCheck, now = Date.now()) {
  const result = await env.DB.prepare(
    "UPDATE stock_investments SET current_value = ?, last_check = ? WHERE user_id = ? AND last_check = ? AND current_value > 0"
  ).bind(newValue, now, userId, expectedLastCheck).run();
  return !!result.meta?.changes;
}

// فقط یک درخواست می‌تواند مقدار سهام را برای برداشت claim کند.
export async function withdrawStock(env, userId, expectedValue) {
  const result = await env.DB.prepare(
    "UPDATE stock_investments SET current_value = 0, invested = 0, last_check = ? WHERE user_id = ? AND current_value = ? AND current_value > 0"
  ).bind(Date.now(), userId, expectedValue).run();
  return !!result.meta?.changes;
}

export async function setStockState(env, userId, state, companyId, employeeId) {
  await env.DB.prepare(
    "INSERT OR REPLACE INTO stock_states (user_id, state, company_id, employee_id, created_at) VALUES (?, ?, ?, ?, ?)"
  ).bind(userId, state, companyId, employeeId, Date.now()).run();
}

export async function getStockState(env, userId) {
  return await env.DB.prepare("SELECT * FROM stock_states WHERE user_id = ?").bind(userId).first();
}

export async function clearStockState(env, userId) {
  await env.DB.prepare("DELETE FROM stock_states WHERE user_id = ?").bind(userId).run();
}

// ===== توابع باس فایت =====
export async function spawnBoss(env, chatId, name, photo, size, expiresAt, rewardSize, rewardCondom, rewardSpray, rewardTicket) {
  await env.DB.prepare(
    "INSERT OR REPLACE INTO boss_fights (chat_id, name, photo, size, expires_at, reward_size, reward_condom, reward_spray, reward_ticket) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
  ).bind(chatId, name, photo, size, expiresAt, rewardSize, rewardCondom, rewardSpray, rewardTicket).run();
}

export async function getBoss(env, chatId) {
  return await env.DB.prepare("SELECT * FROM boss_fights WHERE chat_id = ?").bind(chatId).first();
}

export async function markBossFighter(env, userId, chatId, won) {
  const result = await env.DB.prepare(
    "INSERT OR IGNORE INTO boss_fighters (user_id, chat_id, won) VALUES (?, ?, ?)"
  ).bind(userId, chatId, won).run();
  return !!result.meta?.changes;
}

export async function removeBoss(env, chatId) {
  await env.DB.prepare("DELETE FROM boss_fights WHERE chat_id = ?").bind(chatId).run();
  await env.DB.prepare("DELETE FROM boss_fighters WHERE chat_id = ?").bind(chatId).run();
}

export async function despawnAllBosses(env) {
  await env.DB.prepare("DELETE FROM boss_fights").run();
  await env.DB.prepare("DELETE FROM boss_fighters").run();
}

// برداشت/واریز سهام با به‌روزرسانی شرطی موجودی کاربر.
export async function addUserSize(env, userId, amount) {
  const result = await env.DB.prepare("UPDATE users SET size = COALESCE(size, 0) + ? WHERE id = ?").bind(amount, userId).run();
  return !!result.meta?.changes;
}

export async function deductUserSize(env, userId, amount) {
  const result = await env.DB.prepare("UPDATE users SET size = COALESCE(size, 0) - ? WHERE id = ? AND COALESCE(size, 0) >= ?").bind(amount, userId, amount).run();
  return !!result.meta?.changes;
}
