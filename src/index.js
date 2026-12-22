کپی کل کد　index.js — UTF-8
import { MESSAGES } from "./config.js";
import { getTitle, getNextTitle } from "./titles.js";
import {
  getUser, createUser, updateSize, updateGrowTime, claimDailyGrow, addUserSize, deductUserSize, updateDuelCount, deleteUser, getAllUsers,
  createDuelRequest, getDuelRequest, updateDuelRequestStatus, getPendingRequest,
  addItem, getItem, useItem, getUserItems,
  paralyzeUser, isParalyzed,
  useTicket,
  hasReceivedFreeTicket, markFreeTicketReceived,
  getActiveRing, createRing, addParticipant, getParticipants,
  getParticipantCount, isParticipant, updateRingStatus, getLastRing,
  addUfcWin, getUfcChampion,
  registerUserToGroup, getGroupTop,
  registerBotGroup, getAllBotGroups,
  resetDuelWindow, incrementDuelCount,
  getClanByChatId, getClanByCode, getClanMembersCount, addClanMember,
  getUserClan, getClanInventory, removeClanItem, setClanWarStatus,
  updateClanStats, recordWar, getClansPaginated,
  getStockInvestment, createStockInvestment, updateStockValue, withdrawStock,
  setStockState, getStockState, clearStockState,
  spawnBoss, getBoss, markBossFighter, removeBoss, despawnAllBosses, addDollar
} from "./db.js";
const ROBIN_MAIN_PHOTO_ID = "AgACAgQAAxkBAAIHZmsgtwQrQLpVy0t7YJ_UgHjl1O81AAKlEGsbDW0JUVtSxksS4GoGAQADAgADeQADPQQ";
const ROBIN_DAROGHE_PHOTO_ID = "AgACAgQAAxkBAAIHaGsgtzglJMnOO__kYruwDMRD1DdIAAKmEGsbDW0JUbb416fw5CDPAQADAgADeAADPQQ";

async function ensureRobinDoll(env, userId) {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS robin_doll (user_id INTEGER PRIMARY KEY, robin_count INTEGER NOT NULL DEFAULT 5, daroghe_count INTEGER NOT NULL DEFAULT 8, last_used INTEGER NOT NULL DEFAULT 0)").run();
  await env.DB.prepare("INSERT OR IGNORE INTO robin_doll (user_id, robin_count, daroghe_count, last_used) VALUES (?, 5, 8, 0)").bind(userId).run();
  return await env.DB.prepare("SELECT * FROM robin_doll WHERE user_id = ?").bind(userId).first();
}

async function ensureBombInventory(env, userId) {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS bomb_inventory (user_id INTEGER PRIMARY KEY, bombs INTEGER NOT NULL DEFAULT 1, cutters INTEGER NOT NULL DEFAULT 1)").run();
  await env.DB.prepare("INSERT OR IGNORE INTO bomb_inventory (user_id, bombs, cutters) VALUES (?, 1, 1)").bind(userId).run();
  return await env.DB.prepare("SELECT * FROM bomb_inventory WHERE user_id = ?").bind(userId).first();
}

async function getActiveBomb(env, chatId) {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS group_bombs (id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER NOT NULL, bomber_id INTEGER NOT NULL, bomber_name TEXT, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'active', defuser_id INTEGER, safe_wire TEXT)").run();
  return await env.DB.prepare("SELECT * FROM group_bombs WHERE chat_id = ? AND status IN ('active','attempting') ORDER BY id DESC LIMIT 1").bind(chatId).first();
}


async function checkExpiredBombs(env, chatId) {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS group_bombs (id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER NOT NULL, bomber_id INTEGER NOT NULL, bomber_name TEXT, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'active', defuser_id INTEGER, safe_wire TEXT)").run();
  const expired = await env.DB.prepare("SELECT * FROM group_bombs WHERE chat_id = ? AND status IN ('active','attempting') AND expires_at <= ?").bind(chatId, Date.now()).all();

  for (const bomb of (expired.results || [])) {
    const lock = await env.DB.prepare("UPDATE group_bombs SET status = 'exploded' WHERE id = ? AND status IN ('active','attempting') AND expires_at <= ?").bind(bomb.id, Date.now()).run();
    if (!lock.meta || lock.meta.changes === 0) continue;

    const members = await env.DB.prepare("SELECT user_id FROM user_groups WHERE group_id = ?").bind(chatId).all();
    for (const member of (members.results || [])) {
      if (Number(member.user_id) === Number(bomb.bomber_id)) continue;
      await env.DB.prepare("UPDATE users SET size = COALESCE(size, 0) - 2 WHERE id = ?").bind(member.user_id).run();
    }

    await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        photo: BOMB_PHOTO_ID,
        caption: "<b>⏰ زمان خنثی‌سازی به پایان رسید!\\n\\n💥 بمب منفجر شد!\\n\\n💸 تمام کاربران گروه به‌جز بمب‌گذار، ۲ سانت از دست دادند.</b>",
        parse_mode: "HTML"
      })
    });
  }
}

const WIRE_CUTTER_PHOTO_ID = "AgACAgQAAxkBAAIHf2sg3q9v4SOLWCijgoLdXjIw6Eg-AAIIE2sb7TEAAVEdITW4BPItZQEAAwIAA3kAAz0E";

function robinMenuKeyboard(userId) {
  return { inline_keyboard: [
    [{ text: "رابین‌دول💰", callback_data: `robin_inventory_${userId}`, style: "success" }, { text: "داروغه🚨", callback_data: `robin_daroghe_${userId}`, style: "danger" }],
    [{ text: "بازگشت🔙", callback_data: `league_back_${userId}` }]
  ] };
}


const GROW_WAIT_PHOTO_ID = "AgACAgQAAxkBAAIHOmsgaPp6hYUurPsBCSD_l9jD_UeHAAKGGGsbDW0BUXR4moXm0RJmAQADAgADeQADPQQ";
const GROW_SUCCESS_PHOTO_ID = "AgACAgQAAxkBAAIHVGsgbD8OKvKzAz20Zp_k1mzAhuahAAKQGGsbDW0BUc3706BOKovNAQADAgADeQADPQQ";
const SHOP_PHOTO_ID = "AgACAgQAAxkBAAIC1Wq0kA69oSlKWfBVRhlsII3DtUauAAJuD2sbJA-oUbuthfrYF-ZuAQADAgADeQADPQQ";
const SPRAY_PHOTO_ID = "AgACAgQAAxkBAAIHdGsgwb2ECnEV0X2VWZ4UKqdel_syAAKtEGsbDW0JUdR_gwABr-PLDQEAAwIAA3kAAz0E";
const CONDOM_PHOTO_ID = "AgACAgQAAxkBAAIHdmsgwcKioOEPN5i4HZNKulW5YK48AAKuEGsbDW0JUVD5Ie-jlswWAQADAgADeQADPQQ";
const TOP_PHOTO_ID = "AgACAgQAAxkBAAIHPmsgaQKCqqUWREBbZF6PaknKpUZrAAKIGGsbDW0BUcEB7OgW_rNKAQADAgADeQADPQQ";
const PROFILE_PHOTO_ID = "AgACAgQAAxkBAAIHeGsgwyyR8yMBZhXOW2ja_NYRt-LKAAKvEGsbDW0JUWWBEyjmz6JBAQADAgADeQADPQQ";
const START_PHOTO_ID = "AgACAgQAAxkBAAIC6Gq0mBTYZeOKZLROk0QZ4CJyggfXAAJ1D2sbJA-oUSHl0SpeCf41AQADAgADeQADPQQ";
const HELP_PHOTO_ID = "AgACAgQAAxkBAAIDCGq1BwR_MRq1xySWkz_VUUiE8hrzAAICEGsbpGWoURMnoxLCuTqvAQADAgADeQADPQQ";
const MAGIC_RABBIT_PHOTO_ID = "AgACAgQAAxkBAAIDBmq04mZ7OyEn6eiX0utRiDqh0oriAAKUD2sbpGWoUaKhfyFVq3kIAQADAgADeQADPQQ";
const MAGIC_DOVE_PHOTO_ID = "AgACAgQAAxkBAAIDBGq04jgbeV2Pj-2MOtw5jhW1Z5z5AAKTD2sbpGWoUbQatMVgMSzzAQADAgADeQADPQQ";
const TICKET_GIFT_PHOTO_ID = "AgACAgQAAxkBAAIDOmq1sij1FvQV48Cp3wABGTC9gpz09AACcA5rG8hdsFFnU41Tew3eQQEAAwIAA3kAAz0E";
const BACKPACK_PHOTO_ID = "AgACAgQAAxkBAAIHQGsgaQfWBgdrUZrqQclqfiG2Nxs6AAKJGGsbDW0BUd0FXsX94mLZAQADAgADeQADPQQ";
const UFC_RING_PHOTO_ID = "AgACAgQAAxkBAAID82q8XodZewJUm70phE86wRAtwqoUAAJ2DmsbpQ7pUR3ovIcD1xM1AQADAgADeQADPQQ";
const UFC_BELT_PHOTO_ID = "AgACAgQAAxkBAAID9Wq8Xo4mx532_3NYOWDTlwIbqPmxAAJ3DmsbpQ7pUerJ0dW6jKlcAQADAgADeQADPQQ";
const UFC_WINNER_PHOTO_ID = "AgACAgQAAxkBAAID92q8XpYu5xsm6OOTPO7YkUhBj8lTAAJ4DmsbpQ7pUZTUSnFQOMd1AQADAgADeQADPQQ";
const GROUP_TOP_PHOTO_ID = "AgACAgQAAxkBAAIHSWsgahfjVy92gWfMiOeHYbIvfVd4AAKLGGsbDW0BUem8hEM9Mz1eAQADAgADeQADPQQ";
const DUEL_MODE_PHOTO_ID = "AgACAgQAAxkBAAIHPGsgaP7-ftGGvWUKMhisXy7wlpxRAAKHGGsbDW0BUZWgNzy5DZeeAQADAgADeQADPQQ";
const DUEL_AGREED_PHOTO_ID = "AgACAgEAAxkBAAIFqmr-aCfG94F7pgGf8LkxHbJzr6obAAJZDWsbl3zxR0jjoqRjwwkHAQADAgADeQADPQQ";
const DUEL_KASA_REQUEST_PHOTO_ID = "AgACAgQAAxkBAAIHK2sgLiiu3PFrZVHus6yQxt02T417AAKvF2sbDW0BUbcGNisfxluDAQADAgADeQADPQQ";
const DUEL_AGREED_HELP_PHOTO_ID = "AgACAgEAAxkBAAIFqmr-aCfG94F7pgGf8LkxHbJzr6obAAJZDWsbl3zxR0jjoqRjwwkHAQADAgADeQADPQQ";

const CLAN_BASE_PHOTO_ID = "AgACAgQAAxkBAAIF5GsImRtEi7WeFUkECW74bs3YEgQJAALXEWsb_xRJUOjuX70Spi-1AQADAgADeQADPQQ";
const CLAN_INVENTORY_PHOTO_ID = "AgACAgQAAxkBAAIHcGsgwa47N9JuecCWz_-IBopc0L2kAAKsEGsbDW0JUU3nNjl6eOgeAQADAgADeQADPQQ";
const TOP_CLAN_PHOTO_ID = "AgACAgQAAxkBAAIHcmsgwbcXhuIr4cp4tppH4DCSQN7dAAKMGGsbDW0BUbYBs-8KEJVjAQADAgADeQADPQQ";
const CLAN_KICK_PHOTO_ID = "AgACAgQAAxkBAAIHbmsgwZ7c3BCJ5wlhkbyMIk14E2ZCAAKrEGsbDW0JUdMAAdQze5vfgwEAAwIAA3kAAz0E";
const CLAN_WAR_PHOTO_ID = "AgACAgQAAxkBAAIF5msInRqeDa0p9icl5q-25RPJCQGiAALdEWsb_xRJUCNQeyD6YJkhAQADAgADeQADPQQ";
const LEAGUE_MAIN_PHOTO_ID = "AgACAgQAAxkBAAIHYmsghiglB4dig6mVfJAxbh7yI9QmAAK0GGsbDW0BUeJAvRmtu_FTAQADAgADeQADPQQ";

const BOMB_PHOTO_ID = "AgACAgQAAxkBAAIHfWsg3q1xRuIrhtozzt8dnhnGJbr9AAIHE2sb7TEAAVGATsRElLA72AEAAwIAA3kAAz0E";
const SHIELD_PHOTO_ID = "AgACAgQAAxkBAAIF4msIhnbu9IWWJ8uHTDcO7HqT5F9SAAKxEWsb_xRJUHaOG7K5bPyUAQADAgADeQADPQQ";
const WAR_SPRAY_PHOTO_ID = "AgACAgQAAxkBAAIF3msIhkLEEPTxUzwCvUQ845iFSmKCAAKtEWsb_xRJUDNEB5jbxQ5qAQADAgADeAADPQQ";

const CLAN_FLAGS = {
  1: "AgACAgQAAxkBAAIF1WsIhdRLTIe5yGRpgvwXZCNVV00mAAKmEWsb_xRJUB2SiaHisHy_AQADAgADeQADPQQ",
  2: "AgACAgQAAxkBAAIF12sIhd-vI7TwJn1-gILDR3lv2g3fAAKoEWsb_xRJUFNOC_zb-Ss6AQADAgADeQADPQQ",
  3: "AgACAgQAAxkBAAIF2msIhgTre-Ip6UmleiLid_W675DRAAKpEWsb_xRJUC3nipYU0EXRAQADAgADeQADPQQ",
  4: "AgACAgQAAxkBAAIF3GsIhhFnVMeCgBJPiQsG4eTOSUpmAAKqEWsb_xRJUC2Ug19kpn0sAQADAgADeQADPQQ"
};

const PREMIUM_FLAGS = {
  1: { name: "🐴ایران‌خودرو", photo: "AgACAgQAAxkBAAIF7WsIt9f-XcuRMVt75xbLF9I0PSQIAAKqEWsbDq9BUI0TSofsvv3HAQADAgADeQADPQQ" },
  2: { name: "🇪🇸بارسلونا", photo: "AgACAgQAAxkBAAIF72sIt9x9WROxJzQjvbAZVh6ct0hgAAL5EWsb_xRJUP3kVVUw4w7yAQADAgADeQADPQQ" }
};

const STOCK_COMPANIES = {
  1: { name: "🏢 شرکت دول‌فنز", photo: "AgACAgQAAxkBAAIGJ2sK7TDzdrvuZHc_AxnxCgmn3vrfAALfEGsb0llYUAyLvvsMHWcOAQADAgADeAADPQQ", caption: "🏢 شرکت دول‌فنز\n\nشرکتی معتبر و با سود خالصانه‌ی متفاوت." },
  2: { name: "🏭 شرکت دولزرز", photo: "AgACAgQAAxkBAAIGKWsK7UVxL7fy0NJ3XY3ozCyc6dN-AALgEGsb0llYUGVeuvoBMfDOAQADAgADeQADPQQ", caption: "🏭 شرکت دولزرز\n\nشرکتی قدیمی‌تر بین رقبا ، با سابقه‌ی کار طولانی." },
  3: { name: "🏬 شرکت دول‌هاب", photo: "AgACAgQAAxkBAAIGK2sK7VSG6BUG-omqd6UqaTq56g7DAALhEGsb0llYUPRblW5ZpqxuAQADAgADeQADPQQ", caption: "🏬 شرکت دول‌هاب\n\nمانند دو شرکت قبل دارای نماد معتبر !" }
};

const STOCK_EMPLOYEES = {
  1: { premium: false, photo: "AgACAgQAAxkBAAIGLWsK7ah0lhYjGjTvaosUEVyhGSFCAALoEGsb0llYUHDVgMaGqDkZAQADAgADeAADPQQ", caption: "سلام سلطان.\n\nمن جانی سینز هستم.🍌\n\nرزومه‌ی کارم نیازی به خوندن نداره و خیلیارو زخمی کردم.\n\n💬منو استخدام میکنی ؟" },
  2: { premium: false, photo: "AgACAgQAAxkBAAIGL2sK7drzFOsqh2a2b-JkLidY_cCwAALrEGsb0llYUEwFaNMEIGRRAQADAgADeAADPQQ", caption: "سلام عزیزم.\n\nمن لانا رودز هستم.🍒\n\nاگه جانی رو رد کردی، احتمالا فهمیدی یه آدم چرند و مضخرفه، تو به یکی نیاز داری که زیبا و کاربلد باشه.\n\n💬استخدامم میکنی؟" },
  3: { premium: false, photo: "AgACAgQAAxkBAAIGMWsK7fjWEs0OwMBC9yj-UsT60Jl-AALsEGsb0llYUCA4qA4TKzxtAQADAgADeAADPQQ", caption: "سلام داداچ.\n\nمن جُردی هستم.🤽🏻‍♂️\n\nطبق چیزایی که تو رزومه‌ام نوشته من با خیلی شرکت‌ها قرار داشتم و همه ازم راضی بودن.\n\n💬حاضری استخدامم کنی؟" },
  4: { premium: false, photo: "AgACAgQAAxkBAAIGM2sK7gtp_2OpgM37q0_dj6qvC2OVAALtEGsb0llYUBJz_7vw7E23AQADAgADeAADPQQ", caption: "سلام رئیس.\n\nمن لین لامار هستم.🐈‍⬛\n\nرزومه‌ی کارم رو دیروز مشاهده کردین ، و گفتین امروز تشریف بیارم دفترتون.\n\n💬حاضری استخدامم کنی و برام میو کنی؟" },
  5: { premium: true, photo: "AgACAgQAAxkBAAIGN2sK7l6OCO3SqCkxySo6WPfJdCBMAALuEGsb0llYUL8wDLu1k-bKAQADAgADeAADPQQ", caption: "⭐️\n\nسلام شیر.\n\nمن زین والکر هستم.\n\nخیلیارو جر دادم و توی رزومه‌ام یادداشت شده.\n\n💬استخدامم میکنی یا نه ؟" },
  6: { premium: true, photo: "AgACAgQAAxkBAAIGNWsK7hrijjmlFlIPdKxMmIlV_NP-AAIaEmsbo0ZZUGDVzws6f6ZzAQADAgADeAADPQQ", caption: "⭐️\n\nسلام خاله جون.\n\nمن نسیم الماسی هستم.\n\nقبلا تو کارخونه‌ی شیر پگاه کار میکردم، همه از شیر راضی بودن.\n\n💬استخدامم میکنی ؟" }
};

const BOSS_HELP_PHOTO = "AgACAgQAAxkBAAIG0GsdH4CBOZjpEbzydV0GhNoSvuuQAAJ-EWsbPhzoUDtXkyN9fRQIAQADAgADeQADPQQ";
const TICKET_SHOP_PHOTO_ID = "AgACAgQAAxkBAAIHFmsf6KykwHbLFoG3j9kSzM08Rm0_AALnFmsbDW0BUS4jWJwemGobAQADAgADeQADPQQ";
const BOSS_WIN_PHOTO_ID = "AgACAgQAAxkBAAIHCmsfU1Z69IEoBTix6NX1AeulNz4AA0wWaxsNbflQmJegcIC4N6IBAAMCAAN5AAM9BA";
const BOSS_LOSE_PHOTO_ID = "AgACAgQAAxkBAAIHDGsfVaXfPuO4aVa_EpBK5KF51tO-AAK3Emsb34UBUWgWyILQuqnAAQADAgADeQADPQQ";
const BOSS_HELP_TEXT = `سلام رفیق!\nهر بار که باس‌فایت در گروه ظاهر شد یه سری مشخصات داره مانند نام، سایز و…\nمهم ترین مورد که باید در نظر داشته باشی ، سایز اون هست.\nاگه سایزت بیشتر از سایز باس فایت باشه، برنده میشی و جایزه‌های مشخص شده رو میبری.\nبرای جنگیدن با باس‌فایت، دستور /bossfight رو در گروه خود بزن.\nهر باس یه بار قابل جنگیدنه، مواظب باش.`;

const HELP_MAIN_PHOTO_ID = "AgACAgQAAxkBAAIHKGsgLc-3bN5qh7jtgrJWUZ2V-u1fAAKuF2sbDW0BUX8rT2uy6yDLAQADAgADeQADPQQ";
const HELP_START_PHOTO_ID = "AgACAgQAAxkDAAIGWGsM1eP8iJvHMXgb_XmSQjFhwtlbAAJ1D2sbJA-oUSHl0SpeCf41AQADAgADeQADPQQ";
const HELP_GROW_PHOTO_ID = "AgACAgQAAxkBAAIHVGsgbD8OKvKzAz20Zp_k1mzAhuahAAKQGGsbDW0BUc3706BOKovNAQADAgADeQADPQQ";
const HELP_DUEL_PHOTO_ID = "AgACAgQAAxkBAAIHPGsgaP7-ftGGvWUKMhisXy7wlpxRAAKHGGsbDW0BUZWgNzy5DZeeAQADAgADeQADPQQ";
const HELP_PROFILE_PHOTO_ID = "AgACAgQAAxkBAAIHeGsgwyyR8yMBZhXOW2ja_NYRt-LKAAKvEGsbDW0JUWWBEyjmz6JBAQADAgADeQADPQQ";
const HELP_STOCK_PHOTO_ID = "AgACAgQAAxkBAAIGY2sM1v5b3wr2WLqsOqFrPsf64cW0AAIQEmsb0lloUPzC7bldjC6EAQADAgADeQADPQQ";
const HELP_TOP_PHOTO_ID = "AgACAgQAAxkBAAIHPmsgaQKCqqUWREBbZF6PaknKpUZrAAKIGGsbDW0BUcEB7OgW_rNKAQADAgADeQADPQQ";
const HELP_UFC_PHOTO_ID = "AgACAgQAAxkBAAIGdWsM1_h5Q81vdO7QpNh0SWQ7EroRAAISEmsb0lloUDQuZA_d5Gy2AQADAgADeQADPQQ";
const HELP_SHOP_PHOTO_ID = "AgACAgQAAxkDAAIGVGsM0wXkBdFxBB3H_36mjFnjlvMGAAJuD2sbJA-oUbuthfrYF-ZuAQADAgADeQADPQQ";
const HELP_BACKPACK_PHOTO_ID = "AgACAgQAAxkBAAIHQGsgaQfWBgdrUZrqQclqfiG2Nxs6AAKJGGsbDW0BUd0FXsX94mLZAQADAgADeQADPQQ";
const HELP_CIRCUS_PHOTO_ID = "AgACAgQAAxkDAAIGamsM13tyW3IPAAFwL88iaQjUvJSbAgACbQ9rGyQPqFEv0uxw99DCowEAAwIAA3kAAz0E";
const HELP_CLAN_PHOTO_ID = "AgACAgQAAxkBAAIGZ2sM1z9gnIUdBa1Jj-HYx4Sz1r4cAAIREmsb0lloUG3Bb0T-PBGfAQADAgADeQADPQQ";
const HELP_SUPPORT_PHOTO_ID = "AgACAgQAAxkBAAIGe2sM2Fk7_p_trymCr6CjTFmuG4GgAAITEmsb0lloUDNzHc_wmEPaAQADAgADeQADPQQ";

const STOCK_INVEST_OPTIONS = [6, 8, 10, 12, 14, 16];

function getStockRange(invested) {
  switch (invested) {
    case 6: return { max: 10, upChance: 0.40 };
    case 8: return { max: 15, upChance: 0.40 };
    case 10: return { max: 20, upChance: 0.40 };
    case 12: return { max: 25, upChance: 0.30 };
    case 14: return { max: 30, upChance: 0.30 };
    case 16: return { max: 35, upChance: 0.30 };
    default: return { max: 10, upChance: 0.40 };
  }
}

function calcStockChange(currentValue, invested) {
  const { max, upChance } = getStockRange(invested);
  const isIncrease = Math.random() < upChance;
  const delta = Math.floor(Math.random() * (max + 1));
  if (isIncrease) return { increase: true, delta, newValue: Math.round(currentValue + delta) };
  return { increase: false, delta, newValue: Math.max(0, Math.round(currentValue - delta)) };
}

const CIRCUS_GAMES = {
  soccer: { emoji: "⚽", prize: 2, winValues: [3, 4, 5] },
  basketball: { emoji: "🏀", prize: 2, winValues: [4, 5] },
  dice: { emoji: "🎲", prize: 6, winValues: [6] },
  bowling: { emoji: "🎳", prize: 4, winValues: [6] },
  dart: { emoji: "🎯", prize: 6, winValues: [6] }
};

const ITEMS_PER_PAGE = 5;
const DUEL_WINDOW_MS = 24 * 3600 * 1000;

function userLink(id, name) {
  return `<a href="tg://user?id=${id}">${name}</a>`;
}

async function transferClanLeadership(env, chatId, oldLeaderId) {
  const clan = await env.DB.prepare("SELECT * FROM clans WHERE chat_id = ?").bind(chatId).first();
  if (!clan || Number(clan.leader_id) !== Number(oldLeaderId)) return; 

  const nextMember = await env.DB.prepare("SELECT user_id FROM clan_members WHERE clan_id = ? AND user_id != ? ORDER BY joined_at ASC LIMIT 1").bind(clan.id, oldLeaderId).first();

  if (nextMember) {
    await env.DB.prepare("UPDATE clans SET leader_id = ? WHERE id = ?").bind(nextMember.user_id, clan.id).run();
    await env.DB.prepare("DELETE FROM clan_members WHERE clan_id = ? AND user_id = ?").bind(clan.id, oldLeaderId).run();
    await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: chatId, text: `👑 رهبر کلن گروه رو ترک کرد!\n🔄 مدیریت کلن به نفر دوم (آیدی: ${nextMember.user_id}) منتقل شد.`, parse_mode: "HTML" }) });
  } else {
    await env.DB.prepare("DELETE FROM clan_members WHERE clan_id = ? AND user_id = ?").bind(clan.id, oldLeaderId).run();
    await env.DB.prepare("UPDATE clans SET leader_id = 0 WHERE id = ?").bind(clan.id).run();
  }
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === "GET") return new Response("ربات دول باز در حال کار است ✅", { headers: { "content-type": "text/plain; charset=utf-8" } });

    try {
      const update = await request.json();

      if (update.chat_member) {
        const targetUserId = update.chat_member.new_chat_member.user.id;
        const leftGroup = (update.chat_member.old_chat_member.status === "member" || update.chat_member.old_chat_member.status === "administrator" || update.chat_member.old_chat_member.status === "creator") && (update.chat_member.new_chat_member.status === "left" || update.chat_member.new_chat_member.status === "kicked");
        if (leftGroup) await transferClanLeadership(env, update.chat_member.chat.id, targetUserId);
        return new Response("OK");
      }

      if (update.message && update.message.forward_origin) return new Response("OK");

      if (update.message && update.message.chat && (update.message.chat.type === "group" || update.message.chat.type === "supergroup")) {
        await registerBotGroup(env, update.message.chat.id, update.message.chat.title || "");
      }

      if (update.callback_query) {
        const cb = update.callback_query;
        const cbUserId = cb.from.id;
        const cbData = cb.data;
        const cbAction = cbData.replace(/_-?\d+$/, "");
        const cbMsg = cb.message;
        if (cbMsg?.chat && (cbMsg.chat.type === "group" || cbMsg.chat.type === "supergroup")) await checkExpiredBombs(env, cbMsg.chat.id);

        const personalCallbackPrefixes = [
          "help_slide_", "shop_slide_", "league_soon_", "league_back", "league_circus", "league_ufc", "ufc_champion", "league_robindoll_", "robin_inventory_", "robin_daroghe_", "robin_back_",
          "circus_ticket", "circus_gamble", "circus_magic", "circus_g_", "circus_m_",
          "item_info_", "item_backpack_back", "duel_mode_", "circus_back", "stock_company_", "stock_buy_start_", "stock_emp_",
          "stock_hire_", "stock_invest_", "stock_withdraw", "stock_continue",
          "clan_action_kick_", "clan_action_war_", "clan_action_cancel_"
        ];
        if (personalCallbackPrefixes.some(prefix => cbData.startsWith(prefix))) {
          const ownerId = Number(cbData.slice(cbData.lastIndexOf("_") + 1));
          if (ownerId !== cbUserId) {
            await answerCb(env, cb.id, "❌ این دکمه برای صاحب منو است!");
            return new Response("OK");
          }
        }

        if (cbData === "ignore") return await answerCb(env, cb.id, " ");

        // ===== راهنما اسلایدی =====
        if (cbAction.startsWith("help_slide_")) {
          let page = parseInt(cbAction.replace("help_slide_", ""));
          const totalPages = 11;
          if (page < 1) page = totalPages;
          if (page > totalPages) page = 1;
          
          const helpData = {
            1: { photo: HELP_MAIN_PHOTO_ID, caption: `☎️ دستور /help\nبه بخش راهنما خوش اومدی، بریم کوتاه و مختصر تمامی آپشن های مهم و کاربردی ربات رو برات توضیح بدم` },
            2: { photo: HELP_START_PHOTO_ID, caption: `🏁 دستور /start\nاین دستور برای استارت بازی و توضیحات کوتاهی راجب آپشن‌های بازی می‌باشد.` },
            3: { photo: HELP_GROW_PHOTO_ID, caption: `🌱 دستور /grow\nبا زدن این دستور در هر 24ساعت، رشد میکنی.` },
            4: { photo: HELP_DUEL_PHOTO_ID, caption: `⚔️ دول بازی /duel\nبا این درخواست میتونی با سایر کاربران دوئل داشته باشی و شکستشون بدی!\n\n-سیستم جدید دول‌بازی :\nکاساخاراکی: همان مکانیزم نوستالژی، روی کاربر موردنظرت ریپلای میزنی و دستور /duel میفرستی و دو حالت داره ( یا برنده میشی - یا بازنده ) و بازنده کل سایزشو از دست میده.\n\nتوافقی: سر یه مقدار به توافق میرسین و از دستور /duel [سایز موردنظر] استفاده میکنی.\n(بازنده همون مقداری که به توافق رسیدن رو از دست میده)` },
            5: { photo: HELP_PROFILE_PHOTO_ID, caption: `👤دستور /myprofile\nبا این دستور میتونی اطلاعات خودت + لقب فعلی و لقب بعدیت رو مشاهده کنی.` },
            6: { photo: HELP_STOCK_PHOTO_ID, caption: `🏬دستور /stock\nخرید سهام!\n\nبا زدن روی این دستور ، یه اسلاید شامل شرکت ها میاد که باید شرکت موردنظر خودت رو انتخاب کنی و سپس لیستی شامل کارمندان!\nکارمند رو که انتخاب کردی، باید مقدار سرمایه گزاری رو انتخاب کنی!\n\nهر ۲۴ ساعت میتونی چک کنی که سهام افزایش داشته یا ریزش!\n\nاگه دکمه برداشت رو بزنی، سایز سهام به دودولت اضافه میشه و سهامت صفر میشه و میتونی دوباره سرمایه‌گذاری کنی.` },
            7: { photo: HELP_TOP_PHOTO_ID, caption: `🏆دستور /top\nبا این دستور میتونی برترینن کاربران دول‌باز رو مشاهده کنی!` },
            8: { photo: HELP_SHOP_PHOTO_ID, caption: `🛍️دستور /shop\nآیتم‌های ویژه رو میتونی از فروشگاه مشاهده کنی و خرید کنی.` },
            9: { photo: HELP_BACKPACK_PHOTO_ID, caption: `🎒کوله /backpack\nآیتم های خودت رو میتونی از این بخش مشاهده کنی + نحوه استفاده از هر آیتم` },
            10: { photo: HELP_CLAN_PHOTO_ID, caption: `🏰 دستور کلن\n/clan\n\nاگر گروه کلن نداشته باشد، کلن ساخته می‌شود و کد آن نمایش داده می‌شود.\n👥 اگر کلن داشته باشد، پروفایل، انبار و اطلاعات کلن نمایش داده می‌شود.\n🥇 مشاهده‌ی برترین کلن‌ها از دکمه‌های بخش کلن\n⚔️ مدیریت جنگ کلن از دکمه‌های بخش کلن` },
            11: { photo: HELP_SUPPORT_PHOTO_ID, caption: `اگه باگ یا مشکلی در ربات مشاهده کردین\nیا دیدین کاربری از روش‌های ناعادلانه استفاده میکنه، میتونید گزارش خودتون رو از طریق دکمه‌ی زیر با ما در میون بزارید و با ما در ارتباط باشید.` }
          };
          const current = helpData[page];
          const keyboard = { inline_keyboard: [] };
          if (page === 11) keyboard.inline_keyboard.push([{ text: "👤 ارتباط با ادمین", url: "tg://user?id=6928024160", style: "primary" }]);
          keyboard.inline_keyboard.push([{ text: "◀️", callback_data: `help_slide_${page - 1}_${cbUserId}`, style: "danger" }, { text: `${page}/${totalPages}`, callback_data: "ignore" }, { text: "▶️", callback_data: `help_slide_${page + 1}_${cbUserId}`, style: "success" }]);
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageMedia`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, media: { type: "photo", media: current.photo, caption: current.caption, parse_mode: "HTML" }, reply_markup: keyboard }) });
          return await answerCb(env, cb.id, `☎️ راهنما ${page}/${totalPages}`);
        }
        // ===== فروشگاه اسلایدی =====
        if (cbAction.startsWith("shop_slide_")) {
          let page = parseInt(cbAction.replace("shop_slide_", ""));
          const totalPages = 3;
          if (page < 1) page = totalPages;
          if (page > totalPages) page = 1;
          const shopData = {
            1: { photo: CONDOM_PHOTO_ID, caption: `🎈 <b>کاندوم</b>\n\nبا دستور /usecondom فعالش کن؛ در اولین باخت دوئل سایزت حفظ میشه و کاندوم یک‌بار مصرف میشه.\n\n◀️ دستور فعالسازی : <code>/usecondom</code>` },
            2: { photo: SPRAY_PHOTO_ID, caption: `🫟 <b>اسپری تاخیری</b>\n\nبرای فلج کردن حریف به مدت ۲۴ ساعت.\n\n◀️ دستور فعالسازی : <code>/usespray</code>` },
            3: { photo: TICKET_SHOP_PHOTO_ID, caption: `🎟️ <b>تیکت سیرک</b>\n\nبرای شرکت در بازی‌های قمار و شعبده‌بازی.` }
          };
          const current = shopData[page];
          const keyboard = { inline_keyboard: [
            [{ text: "👤 ارتباط با ادمین", url: "tg://user?id=6928024160", style: "primary" }],
            [{ text: "◀️", callback_data: `shop_slide_${page - 1}_${cbUserId}`, style: "danger" }, { text: `${page}/${totalPages}`, callback_data: "ignore" }, { text: "▶️", callback_data: `shop_slide_${page + 1}_${cbUserId}`, style: "success" }]
          ] };
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageMedia`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, media: { type: "photo", media: current.photo, caption: current.caption, parse_mode: "HTML" }, reply_markup: keyboard }) });
          return await answerCb(env, cb.id, `🛍️ فروشگاه ${page}/${totalPages}`);
        }

        // ===== باس فایت =====
        if (cbAction === "boss_help") {
          const keyboard = { inline_keyboard: [[{ text: "🔙 بازگشت", callback_data: "boss_back" }]] };
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageMedia`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, media: { type: "photo", media: BOSS_HELP_PHOTO, caption: BOSS_HELP_TEXT, parse_mode: "HTML" }, reply_markup: keyboard }) });
          return await answerCb(env, cb.id, "📖 راهنما");
        }

        if (cbAction === "boss_back") {
          const boss = await getBoss(env, cbMsg.chat.id);
          if (!boss || Date.now() > boss.expires_at) {
            await answerCb(env, cb.id, "❌ باس منقضی شده یا وجود ندارد.");
            return new Response("OK");
          }
          let rewardsText = "🔁هدایای دریافتی:\n";
          if (boss.reward_size > 0) rewardsText += `- ${boss.reward_size} سانت هدیه\n`;
          if (boss.reward_condom > 0) rewardsText += `- ${boss.reward_condom} کاندوم\n`;
          if (boss.reward_spray > 0) rewardsText += `- ${boss.reward_spray} اسپری تاخیری\n`;
          if (boss.reward_ticket > 0) rewardsText += `- ${boss.reward_ticket} تیکت سیرک\n`;
          if (rewardsText === "🔁هدایای دریافتی:\n") rewardsText += "هیچی!";
          const caption = `• <b>باس جدید🆕</b>\n\n↩️نام باس : <b>${boss.name}</b>\n↪️هلث : <b>+${boss.size}</b>\n\n${rewardsText}\n\n👇 برای جنگیدن دستور /bossfight رو بزن.`;
          const keyboard = { inline_keyboard: [[{ text: "📖 راهنما", callback_data: "boss_help", style: "success" }]] };
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageMedia`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, media: { type: "photo", media: boss.photo, caption: caption, parse_mode: "HTML" }, reply_markup: keyboard }) });
          return await answerCb(env, cb.id, "🔙 بازگشت");
        }

        if (cbAction === "boss_tie") {
          await answerCb(env, cb.id, "⚖️ سایز شما با باس برابر است! هیچ‌کدام برنده نشدید.");
          return new Response("OK");
        }

        // ===== رابین‌دول =====
        if (cbAction === "league_robindoll") {
          const data = await ensureRobinDoll(env, cbUserId);
          const keyboard = robinMenuKeyboard(cbUserId);
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageMedia`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, media: { type: "photo", media: ROBIN_MAIN_PHOTO_ID, caption: "<b>رابین‌دول 🏹\n\nبا استفاده از این قابلیت می‌تونی از کاربران ثروتمند دزدی کنی!💰\n\n⤵️برای استفاده، پیام کاربری که بیشتر از ۱۰۰ سانت سایز داره رو ریپلای کن و دستور /robin رو بفرست.\n↪️هر کاربر در ابتدا ۵ عدد رابین‌دول و ۸ عدد داروغه داره.\n↩️نتیجه دزدی به شانس و داشتن داروغه توسط کاربر هدف بستگی داره.</b>", parse_mode: "HTML" }, reply_markup: keyboard }) });
          return await answerCb(env, cb.id, `💰 ${data.robin_count} رابین‌دول | 🚨 ${data.daroghe_count} داروغه`);
        }
        if (cbAction === "robin_inventory" || cbAction === "robin_daroghe") {
          const data = await ensureRobinDoll(env, cbUserId);
          const isRobin = cbAction === "robin_inventory";
          const total = isRobin ? 5 : 8;
          const count = Math.max(0, Math.min(total, Number(isRobin ? data.robin_count : data.daroghe_count) || 0));
          const squares = (isRobin ? "🟩" : "🟥").repeat(count) + "⬜️".repeat(total - count);
          const caption = isRobin
            ? `<b>از دول‌مندان میدزدم و به فقیردولان می‌بخشم.\n\nجون‌های باقی مونده:\n${squares} ${count}%</b>`
            : `<b>شومبول رابین‌دول رو می‌بُرم و کف دست فقیردولان میزارم.\n\nجون های باقی‌مانده:\n${squares}${count}%</b>`;
          const photo = isRobin ? ROBIN_MAIN_PHOTO_ID : ROBIN_DAROGHE_PHOTO_ID;
          const keyboard = { inline_keyboard: [[{ text: "بازگشت🔙", callback_data: `league_back_${cbUserId}` }]] };
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageMedia`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, media: { type: "photo", media: photo, caption, parse_mode: "HTML" }, reply_markup: keyboard }) });
          return await answerCb(env, cb.id, isRobin ? `💰 ${count} رابین‌دول` : `🚨 ${count} داروغه`);
        }
        if (cbAction === "robin_back") {
          await ensureRobinDoll(env, cbUserId);
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageMedia`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, media: { type: "photo", media: ROBIN_MAIN_PHOTO_ID, caption: "<b>رابین‌دول 🏹\n\nبا استفاده از این قابلیت می‌تونی از کاربران ثروتمند دزدی کنی!💰\n\n⤵️برای استفاده، پیام کاربری که بیشتر از ۱۰۰ سانت سایز داره رو ریپلای کن و دستور /robin رو بفرست.\n↪️هر کاربر در ابتدا ۵ عدد رابین‌دول و ۸ عدد داروغه داره.\n↩️نتیجه دزدی به شانس و داشتن داروغه توسط کاربر هدف بستگی داره.</b>", parse_mode: "HTML" }, reply_markup: robinMenuKeyboard(cbUserId) }) });
          return await answerCb(env, cb.id, "🔙 بازگشت");
        }

        // ===== بازی بمب =====
        if (cbAction === "league_bomb") {
          const caption = `<b>بمب 🧨\n\nبا این قابلیت می‌تونی یک بمب در گروه فعال کنی و بقیه کاربران رو به چالش بکشی!\n\n⏳ بعد از فعال‌شدن بمب، اعضای گروه فقط ۲۴ ساعت فرصت دارن تا اون رو خنثی کنن.\n\n✂️ برای خنثی‌سازی باید سیم‌چین داشته باشی و یکی از سه سیم رنگی رو انتخاب کنی.\n\n⚠️ انتخاب سیم اشتباه باعث انفجار بمب می‌شه!\n\n💥 اگه بمب خنثی نشه یا سیم اشتباه انتخاب بشه، تمام کاربران گروه به‌جز بمب‌گذار 2 سانت از دست می‌دن.\n\n🛡️ اگه بمب با موفقیت خنثی بشه، بمب‌گذار 10 سانت از دست میده.\n\n◀️ دستور فعالسازی : /bomb</b>`;
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageMedia`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, media: { type: "photo", media: BOMB_PHOTO_ID, caption, parse_mode: "HTML" }, reply_markup: { inline_keyboard: [[{ text: "بازگشت🔙", callback_data: `league_back_${cbUserId}` }]] } }) });
          return await answerCb(env, cb.id, "💣 بمب");
        }
        if (cbData.startsWith("bomb_info_")) {
          const bombId = Number(cbData.split("_")[2]);
          const bomb = await env.DB.prepare("SELECT * FROM group_bombs WHERE id = ?").bind(bombId).first();
          if (!bomb) return await answerCb(env, cb.id, "❌ اطلاعات بمب پیدا نشد.");
          const remaining = Math.max(0, bomb.expires_at - Date.now());
          const hours = Math.floor(remaining / 3600000);
          const mins = Math.floor((remaining % 3600000) / 60000);
          const caption = `<b>▶️Bomber: ${bomb.bomber_id}\n\n⏩️Password: ****\n\n⏭️Time: ${hours}h ${mins}m\n\n➡️ Choose the right wire.</b>`;
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageMedia`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, media: { type: "photo", media: BOMB_PHOTO_ID, caption, parse_mode: "HTML" }, reply_markup: { inline_keyboard: [[{ text: "بازگشت🔙", callback_data: `bomb_return_${bombId}` }]] } }) });
          return await answerCb(env, cb.id, "✳️ اطلاعات بمب");
        }
        if (cbData.startsWith("bomb_return_")) {
          const bombId = Number(cbData.split("_")[2]);
          const bomb = await env.DB.prepare("SELECT * FROM group_bombs WHERE id = ?").bind(bombId).first();
          if (!bomb) return await answerCb(env, cb.id, "❌ بمب پیدا نشد.");
          const keyboard = { inline_keyboard: [[{ text: "اطلاعات بمب✳️", callback_data: `bomb_info_${bombId}`, style: "success" }, { text: "خنثی❗️", callback_data: `bomb_defuse_${bombId}`, style: "danger" }]] };
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageMedia`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, media: { type: "photo", media: BOMB_PHOTO_ID, caption: `<b>🚨 یک بمب در گروه فعال شد!\n\n👤 بمب‌گذار: ${bomb.bomber_name || bomb.bomber_id}\n\n⏳ زمان باقی‌مانده: ۲۴ ساعت\n\n✂️ فقط یک نفر فرصت داره بمب رو خنثی کنه!\n\n⚠️ انتخاب سیم اشتباه باعث انفجار می‌شه.</b>`, parse_mode: "HTML" }, reply_markup: keyboard }) });
          return await answerCb(env, cb.id, "🔙 بازگشت");
        }
        if (cbData.startsWith("bomb_defuse_")) {
          const bombId = Number(cbData.split("_")[2]);
          const bomb = await env.DB.prepare("SELECT * FROM group_bombs WHERE id = ? AND status = 'active'").bind(bombId).first();
          if (!bomb) return await answerCb(env, cb.id, "❌ این بمب فعال نیست.");
          if (Date.now() >= bomb.expires_at) return await answerCb(env, cb.id, "⏰ زمان خنثی‌سازی به پایان رسیده.");
          if (cbUserId === bomb.bomber_id) return await answerCb(env, cb.id, "❌ بمب‌گذار نمی‌تونه بمب خودش رو خنثی کنه.");
          const inv = await ensureBombInventory(env, cbUserId);
          if (!inv || inv.cutters < 1) {
            await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, photo: WIRE_CUTTER_PHOTO_ID, caption: `<b>❌ سیم‌چین نداری!\n\nبرای خنثی‌کردن بمب باید حداقل یک سیم‌چین در موجودی خودت داشته باشی.✂️\n\n🏪 برای خرید به /shop مراجعه کن.</b>`, parse_mode: "HTML" }) });
            return await answerCb(env, cb.id, "❌ سیم‌چین نداری!");
          }
          const cutterClaim = await env.DB.prepare("UPDATE bomb_inventory SET cutters = cutters - 1 WHERE user_id = ? AND cutters > 0").bind(cbUserId).run();
          if (!cutterClaim.meta?.changes) return await answerCb(env, cb.id, "❌ سیم‌چین نداری!");
          const lock = await env.DB.prepare("UPDATE group_bombs SET status = 'attempting', defuser_id = ? WHERE id = ? AND status = 'active' AND expires_at > ?").bind(cbUserId, bombId, Date.now()).run();
          if (!lock.meta?.changes) { await env.DB.prepare("UPDATE bomb_inventory SET cutters = cutters + 1 WHERE user_id = ?").bind(cbUserId).run(); return await answerCb(env, cb.id, "❌ فرصت خنثی‌سازی قبلاً استفاده شده."); }
          const roll = Math.random();
          const safeWire = roll < 1 / 3 ? "green" : roll < 2 / 3 ? "blue" : "red";
          await env.DB.prepare("UPDATE group_bombs SET safe_wire = ? WHERE id = ? AND status = 'attempting' AND defuser_id = ?").bind(safeWire, bombId, cbUserId).run();
          const keyboard = { inline_keyboard: [[{ text: "🟩 سیم سبز", callback_data: `bomb_wire_green_${bombId}`, style: "success" }], [{ text: "🟦 سیم آبی", callback_data: `bomb_wire_blue_${bombId}`, style: "primary" }], [{ text: "🟥 سیم قرمز", callback_data: `bomb_wire_red_${bombId}`, style: "danger" }]] };
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, photo: WIRE_CUTTER_PHOTO_ID, caption: `<b>✂️ سیم‌چین آماده است!\n\nیکی از سیم‌های زیر رو انتخاب کن.\n\n⚠️ فقط یک بار فرصت انتخاب داری؛ انتخاب اشتباه باعث انفجار بمب می‌شه!</b>`, parse_mode: "HTML", reply_markup: keyboard }) });
          return await answerCb(env, cb.id, "✂️ انتخاب سیم");
        }
        if (cbData.startsWith("bomb_wire_")) {
          const [, , wire, bombIdRaw] = cbData.split("_");
          const bombId = Number(bombIdRaw);
          const bomb = await env.DB.prepare("SELECT * FROM group_bombs WHERE id = ? AND status = 'attempting' AND defuser_id = ?").bind(bombId, cbUserId).first();
          if (!bomb) return await answerCb(env, cb.id, "❌ این فرصت انتخاب برای شما نیست یا قبلاً استفاده شده.");
          if (!["green", "blue", "red"].includes(wire)) return await answerCb(env, cb.id, "❌ انتخاب سیم نامعتبر است.");
          const success = wire === bomb.safe_wire;
          const finish = await env.DB.prepare("UPDATE group_bombs SET status = ? WHERE id = ? AND status = 'attempting' AND defuser_id = ?").bind(success ? "defused" : "exploded", bombId, cbUserId).run();
          if (!finish.meta?.changes) return await answerCb(env, cb.id, "❌ این فرصت قبلاً پردازش شده است.");
          if (success) {
            await env.DB.prepare("UPDATE users SET size = COALESCE(size, 0) - 10 WHERE id = ?").bind(bomb.bomber_id).run();
            await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, photo: BOMB_PHOTO_ID, caption: `<b>🎉 بمب با موفقیت خنثی شد!\n\n👤 خنثی‌کننده: ${cb.from.first_name || cbUserId}\n\n🛡️ گروه از انفجار نجات پیدا کرد!\n\n💸 بمب‌گذار ۱۰ سانت از دست داد.</b>`, parse_mode: "HTML" }) });
          } else {
            const members = await env.DB.prepare("SELECT user_id FROM user_groups WHERE group_id = ?").bind(bomb.chat_id).all();
            for (const member of (members.results || [])) if (Number(member.user_id) !== Number(bomb.bomber_id)) { await env.DB.prepare("UPDATE users SET size = COALESCE(size, 0) - 2 WHERE id = ?").bind(member.user_id).run(); }
            await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, photo: BOMB_PHOTO_ID, caption: `<b>💥 بووووم! بمب منفجر شد!\n\n❌ سیم اشتباه انتخاب شد!\n\n💸 تمام کاربران گروه به‌جز بمب‌گذار، ۲ سانت از دست دادند.\n\n👤 بمب‌گذار: ${bomb.bomber_name || bomb.bomber_id}</b>`, parse_mode: "HTML" }) });
          }
          return await answerCb(env, cb.id, success ? "🎉 بمب خنثی شد!" : "💥 بمب منفجر شد!");
        }

        // ===== لیگ =====
        if (cbAction === "league_soon_roulette" || cbAction === "league_soon_mines" || cbAction === "league_soon_rps" || cbAction === "league_soon_school") {
          await answerCb(env, cb.id, "⏳ این بازی به زودی فعال می‌شود!");
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, text: "⏳ <b>این بازی به زودی فعال می‌شود!</b>", parse_mode: "HTML", reply_to_message_id: cbMsg.message_id }) });
          return new Response("OK");
        }

        if (cbAction === "league_back") {
          const keyboard = { inline_keyboard: [
            [{ text: "رولت روسی🔫", callback_data: `league_soon_roulette_${cbUserId}`, style: "primary" }, { text: "رینگ UFC🥊", callback_data: `league_ufc_${cbUserId}`, style: "primary" }],
            [{ text: "سیرک🎪", callback_data: `league_circus_${cbUserId}`, style: "primary" }, { text: "رابین‌دول💰", callback_data: `league_robindoll_${cbUserId}`, style: "success" }],
            [{ text: "سنگ کاغذ قیچی✌🏻", callback_data: `league_soon_rps_${cbUserId}`, style: "primary" }, { text: "بمب🧨", callback_data: `league_bomb_${cbUserId}`, style: "danger" }]
          ] };
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageMedia`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, media: { type: "photo", media: LEAGUE_MAIN_PHOTO_ID, caption: `<b>به لیگ «دول‌بازان» خوش اومدی.🏵️</b>\n\nمینی‌گیم‌های ( روزانه، ماهانه و هفتگی ) رو میتونی در اینجا به صورت گروهی یا انفرادی انجام بدی و لذت ببری.`, parse_mode: "HTML" }, reply_markup: keyboard }) });
          return await answerCb(env, cb.id, "🔙 بازگشت به لیگ");
        }

        if (cbAction === "league_circus") {
          const hasReceived = await hasReceivedFreeTicket(env, cbUserId);
          if (!hasReceived) {
            await addItem(env, cbUserId, "ticket");
            await markFreeTicketReceived(env, cbUserId);
            await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, text: MESSAGES.freeTicketGiven, parse_mode: "HTML", reply_to_message_id: cbMsg.message_id }) });
          }
          const keyboard = { inline_keyboard: [[{ text: "🎟️ 1 Free ticket", callback_data: `circus_ticket_${cbUserId}`, style: "primary" }], [{ text: "🔙 بازگشت به لیگ", callback_data: `circus_back_${cbUserId}` }]] };
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageMedia`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, media: { type: "photo", media: "AgACAgQAAxkBAAIGumsW7_nr1JcXb2xXhVtCzgUOfY3CAALREWsb-ia5UC0Zqmts2kQMAQADAgADeQADPQQ", caption: MESSAGES.circusMain, parse_mode: "HTML" }, reply_markup: keyboard }) });
          return await answerCb(env, cb.id, "🎪 سیرک");
        }

        if (cbAction === "league_ufc") {
          const keyboard = { inline_keyboard: [[{ text: "⚔️ ورود به رینگ", callback_data: "ufc_start_join", style: "success" }], [{ text: "🏆 قهرمان UFC", callback_data: `ufc_champion_${cbUserId}`, style: "primary" }], [{ text: "🔙 بازگشت به لیگ", callback_data: `league_back_${cbUserId}` }]] };
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageMedia`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, media: { type: "photo", media: "AgACAgQAAxkBAAIGvGsW8LVo4umvkZ2iUDrOG3N5TbJhAALSEWsb-ia5UH-quEdrO-U8AQADAgADeAADPQQ", caption: `<b>به بخش UFC خوش‌اومدی.</b>\n\nبازی با 4 کاربر شروع میشه ولی برنده شخصی هست که سایز بزرگتری نسبت به رقبا داشته باشه.\nاگه 100 بُرد در این بخش داشته باشی، مالک کمربند سنگین‌وزن میشی.\n\nهزینه ورود: 10 سانت\nجایزه برنده : 50 سانت`, parse_mode: "HTML" }, reply_markup: keyboard }) });
          return await answerCb(env, cb.id, "🥊 UFC");
        }

        if (cbAction === "ufc_start_join") {
          const user = await getUser(env, cbUserId);
          if (!user || user.size < 10) {
            await answerCb(env, cb.id, "❌ برای ورود به رینگ به حداقل ۱۰ سانت نیاز داری!");
            await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, text: "❌ <b>سایز کافی نداری!</b>\n\nبرای ورود به UFC نیاز به ۱۰ سانت داری.", parse_mode: "HTML", reply_to_message_id: cbMsg.message_id }) });
            return new Response("OK");
          }
          let ring = await getActiveRing(env, cbMsg.chat.id);
          if (!ring) {
            await createRing(env, cbMsg.chat.id);
            ring = await getActiveRing(env, cbMsg.chat.id);
          }
          if (ring.status !== "waiting") { await answerCb(env, cb.id, "❌ رینگ در حال اجراست!"); return new Response("OK"); }
          if (Date.now() > ring.ends_at) { await updateRingStatus(env, ring.id, "expired"); await answerCb(env, cb.id, "⏳ زمان رینگ تموم شده!"); return new Response("OK"); }
          if (await isParticipant(env, ring.id, cbUserId)) { await answerCb(env, cb.id, "❌ تو قبلاً وارد این رینگ شدی!"); return new Response("OK"); }
          if (await getParticipantCount(env, ring.id) >= 4) { await answerCb(env, cb.id, "❌ رینگ پر شده!"); return new Response("OK"); }
          await updateSize(env, cbUserId, user.size - 10);
          await addParticipant(env, ring.id, cbUserId);
          const count = await getParticipantCount(env, ring.id);
          await answerCb(env, cb.id, "✅ با موفقیت وارد رینگ شدی!");
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, text: `✅ <b>${cb.from.first_name} وارد رینگ شد!</b>\n\n👥 تعداد: ${count}/4\n💰 ۱۰ سانت از سایز شما کسر شد.\n⏳ منتظر تکمیل شدن رینگ...`, parse_mode: "HTML" }) });
          if (count >= 4) {
            await updateRingStatus(env, ring.id, "fighting");
            const participants = await getParticipants(env, ring.id);
            let winner = null;
            let isTie = false;
            let maxSize = -1;
            const detailedUsers = participants.results;
            for (let i = 0; i < detailedUsers.length; i++) {
              if (detailedUsers[i].size > maxSize) { maxSize = detailedUsers[i].size; winner = detailedUsers[i]; isTie = false; }
              else if (detailedUsers[i].size === maxSize) { isTie = true; }
            }
            if (isTie) {
              await updateRingStatus(env, ring.id, "finished");
              await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, text: `⚖️ <b>نتیجه UFC!</b>\n\n❌ متاسفانه بین ۲ نفر یا بیشتر با سایز برابر (${maxSize.toFixed(1)}) سرنوشت‌ساز شد.\n💰 هیچ‌کس جایزه‌ای نبرد و ۱۰ سانت هزینه ورود از بین رفت.`, parse_mode: "HTML" }) });
            } else {
              await updateSize(env, winner.user_id, (winner.size || 0) + 50);
              await updateRingStatus(env, ring.id, "finished");
              await addUfcWin(env, winner.user_id);
              await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, photo: UFC_WINNER_PHOTO_ID, caption: `🏆 <b>برنده رینگ UFC!</b>\n\n👑 برنده: ${winner.username}\n📏 سایز قبلی: ${winner.size.toFixed(1)} سانت\n\n💰 جایزه: +۵۰ سانت\n\n⏳ رینگ بعدی: ۴۸ ساعت دیگه`, parse_mode: "HTML" }) });
            }
          }
          return new Response("OK");
        }

        if (cbAction === "ufc_champion") {
          const champion = await getUfcChampion(env);
          const keyboard = { inline_keyboard: [[{ text: "🔙 بازگشت", callback_data: `league_ufc_${cbUserId}` }]] };
          if (champion) {
            const champUser = await getUser(env, champion.user_id);
            await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageMedia`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, media: { type: "photo", media: UFC_BELT_PHOTO_ID, caption: `🏆 <b>قهرمان UFC</b>\n\n👑 <b>قهرمان:</b> ${champUser.username}\n🥇 <b>بردها:</b> ${champion.wins}\n📏 <b>سایز:</b> ${champUser.size.toFixed(1)} سانت\n\n🎉 تبریک به قهرمان!`, parse_mode: "HTML" }, reply_markup: keyboard }) });
          } else {
            await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageMedia`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, media: { type: "photo", media: UFC_BELT_PHOTO_ID, caption: `🏆 <b>قهرمان UFC</b>\n\n❌ هنوز صاحب نداره!\n\n🎯 اولین کاربری که به ۱۰۰ بُرد برسه، برنده کمربند میشه.`, parse_mode: "HTML" }, reply_markup: keyboard }) });
          }
          return await answerCb(env, cb.id, "🏆 قهرمان UFC!");
        }
        // ===== سیرک =====
        if (cbAction === "circus_ticket") {
          const ticket = await getItem(env, cbUserId, "ticket");
          if (!ticket) { await answerCb(env, cb.id, "❌ تیکت نداری!"); return new Response("OK"); }
          const keyboard = { inline_keyboard: [[{ text: "🎲 قمار", callback_data: `circus_gamble_${cbUserId}`, style: "success" }], [{ text: "🎩 شعبده‌بازی", callback_data: `circus_magic_${cbUserId}`, style: "success" }], [{ text: "🔙 بازگشت", callback_data: `circus_back_${cbUserId}` }]] };
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageCaption`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, caption: MESSAGES.circusTicket, reply_markup: keyboard, parse_mode: "HTML" }) });
          return await answerCb(env, cb.id, "🎟️ تیکت فعال شد!");
        }
        if (cbAction === "circus_gamble") {
          const ticket = await getItem(env, cbUserId, "ticket");
          if (!ticket) { await answerCb(env, cb.id, "❌ تیکت نداری!"); return new Response("OK"); }
          const keyboard = { inline_keyboard: [[{ text: "⚽️ 2 سانت", callback_data: `circus_g_soccer_${cbUserId}`, style: "primary" }, { text: "🏀 2 سانت", callback_data: `circus_g_basketball_${cbUserId}`, style: "primary" }], [{ text: "🎲 6 سانت", callback_data: `circus_g_dice_${cbUserId}`, style: "primary" }, { text: "🎳 4 سانت", callback_data: `circus_g_bowling_${cbUserId}`, style: "primary" }], [{ text: "🎯 6 سانت", callback_data: `circus_g_dart_${cbUserId}`, style: "primary" }], [{ text: "🔙 بازگشت", callback_data: `circus_back_${cbUserId}` }]] };
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageCaption`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, caption: MESSAGES.circusGamble, reply_markup: keyboard, parse_mode: "HTML" }) });
          return await answerCb(env, cb.id, "🎲 قمار شروع شد!");
        }
        if (cbAction === "circus_magic") {
          const ticket = await getItem(env, cbUserId, "ticket");
          if (!ticket) { await answerCb(env, cb.id, "❌ تیکت نداری!"); return new Response("OK"); }
          const keyboard = { inline_keyboard: [[{ text: "🎩", callback_data: `circus_m_1_${cbUserId}`, style: "primary" }, { text: "🎩", callback_data: `circus_m_2_${cbUserId}`, style: "primary" }, { text: "🎩", callback_data: `circus_m_3_${cbUserId}`, style: "primary" }], [{ text: "🎩", callback_data: `circus_m_4_${cbUserId}`, style: "primary" }, { text: "🎩", callback_data: `circus_m_5_${cbUserId}`, style: "primary" }, { text: "🎩", callback_data: `circus_m_6_${cbUserId}`, style: "primary" }], [{ text: "🔙 بازگشت", callback_data: `circus_back_${cbUserId}` }]] };
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageCaption`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, caption: MESSAGES.circusMagic, reply_markup: keyboard, parse_mode: "HTML" }) });
          return await answerCb(env, cb.id, "🎩 یه کلاه انتخاب کن!");
        }
        if (cbAction.startsWith("circus_g_")) {
          const ticket = await getItem(env, cbUserId, "ticket");
          if (!ticket) { await answerCb(env, cb.id, "❌ تیکت نداری!"); return new Response("OK"); }
          const game = CIRCUS_GAMES[cbAction.replace("circus_g_", "")];
          if (!game) { await answerCb(env, cb.id, "❌ بازی پیدا نشد!"); return new Response("OK"); }
          const diceResponse = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendDice`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, emoji: game.emoji, protect_content: true }) });
          const diceResult = await diceResponse.json();
          const diceValue = diceResult.result?.dice?.value || 0;
          const win = game.winValues.includes(diceValue);
          const finalUser = await getUser(env, cbUserId);
          const finalSize = finalUser?.size || 0;
          let newSize, resultText;
          if (win) {
            newSize = finalSize + game.prize;
            await updateSize(env, cbUserId, newSize);
            resultText = MESSAGES.gambleWin.replace("{emoji}", game.emoji).replace("{value}", diceValue).replace("{prize}", game.prize).replace("{new_size}", newSize.toFixed(1));
          } else {
            resultText = MESSAGES.gambleLose.replace("{emoji}", game.emoji).replace("{value}", diceValue);
          }
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, text: resultText, parse_mode: "HTML" }) });
          await useTicket(env, cbUserId);
          return await answerCb(env, cb.id, win ? "🎉 بردی!" : "😔 باختی!");
        }
        if (cbAction.startsWith("circus_m_")) {
          const ticket = await getItem(env, cbUserId, "ticket");
          if (!ticket) { await answerCb(env, cb.id, "❌ تیکت نداری!"); return new Response("OK"); }
          const userFinal = await getUser(env, cbUserId);
          const currentSize = userFinal?.size || 0;
          const isRabbit = Math.random() * 100 < 20;
          let newSize, resultText;
          if (isRabbit) {
            newSize = currentSize + 10;
            await updateSize(env, cbUserId, newSize);
            resultText = MESSAGES.magicWin.replace("{new_size}", newSize.toFixed(1));
          } else {
            resultText = MESSAGES.magicLose;
          }
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, photo: isRabbit ? MAGIC_RABBIT_PHOTO_ID : MAGIC_DOVE_PHOTO_ID, caption: resultText, parse_mode: "HTML" }) });
          await useTicket(env, cbUserId);
          return await answerCb(env, cb.id, isRabbit ? "🐰 بردی!" : "😔 باختی!");
        }
        if (cbAction === "circus_back") {
          const keyboard = { inline_keyboard: [
            [{ text: "رولت روسی🔫", callback_data: `league_soon_roulette_${cbUserId}`, style: "primary" }, { text: "رینگ UFC🥊", callback_data: `league_ufc_${cbUserId}`, style: "primary" }],
            [{ text: "سیرک🎪", callback_data: `league_circus_${cbUserId}`, style: "primary" }, { text: "رابین‌دول💰", callback_data: `league_robindoll_${cbUserId}`, style: "success" }],
            [{ text: "سنگ کاغذ قیچی✌🏻", callback_data: `league_soon_rps_${cbUserId}`, style: "primary" }, { text: "بمب🧨", callback_data: `league_bomb_${cbUserId}`, style: "danger" }]
          ] };
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageMedia`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, media: { type: "photo", media: "AgACAgQAAxkBAAIGuGsW7cWNgRl3eVWzA5HqsE6FneSGAALOEWsb-ia5UDmM0viUnVu6AQADAgADeQADPQQ", caption: `<b>به لیگ «دول‌بازان» خوش اومدی.🏵️</b>\n\nمینی‌گیم‌های ( روزانه، ماهانه و هفتگی ) رو میتونی در اینجا به صورت گروهی یا انفرادی انجام بدی و لذت ببری.`, parse_mode: "HTML" }, reply_markup: keyboard }) });
          return await answerCb(env, cb.id, "🔙 بازگشت به مینی‌گیم‌های لیگ");
        }

        // ===== کوله پشتی و آیتم‌ها =====
        if (cbAction.startsWith("item_info_")) {
          const item = cbAction.replace("item_info_", "");
          let caption = "";
          let photo = BACKPACK_PHOTO_ID;
          if (item === "condom") { photo = CONDOM_PHOTO_ID; caption = `🎈 <b>کاندوم</b>\n\nبا دستور /usecondom فعالش کن؛ در اولین باخت دوئل سایزت حفظ میشه و کاندوم یک‌بار مصرف میشه.\n\n◀️ دستور فعالسازی : <code>/usecondom</code>`; } 
          else if (item === "spray") { photo = SPRAY_PHOTO_ID; caption = `🫟 <b>اسپری تاخیری</b>\n\nبرای فلج کردن حریف به مدت ۲۴ ساعت.\n\n◀️ دستور فعالسازی : <code>/usespray</code>`; } 
          else if (item === "ticket") { photo = TICKET_GIFT_PHOTO_ID; caption = `🎟️ <b>تیکت سیرک</b>\n\nبرای شرکت در بازی‌های قمار و شعبده‌بازی.`; } 
          else if (item === "bomb") { photo = BOMB_PHOTO_ID; caption = `💣 <b>بمب</b>\n\nبرای استفاده در جنگ و نابودی انبار حریف.\n\n◀️ دستور فعالسازی : در گزینه‌های اتک موجوده`; } 
          else if (item === "war_spray") { photo = WAR_SPRAY_PHOTO_ID; caption = `🧪 <b>تاخیری جنگی</b>\n\n۲ کاربر در حین جنگ فلج میشن.\n\n◀️ دستور فعالسازی : در گزینه‌های اتک موجوده`; } 
          else if (item === "shield") { photo = SHIELD_PHOTO_ID; caption = `🛡️ <b>سپر</b>\n\nبرای محافظت از انبار در برابر موشک‌های حریف.\n\n◀️ دستور فعالسازی : در گزینه‌های اتک موجوده`; }
          const keyboard = { inline_keyboard: [[{ text: "🔙 بازگشت", callback_data: `item_backpack_back_${cbUserId}` }]] };
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageMedia`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, media: { type: "photo", media: photo, caption: caption, parse_mode: "HTML" }, reply_markup: keyboard }) });
          return await answerCb(env, cb.id, "ℹ️ اطلاعات آیتم");
        }

        if (cbAction === "item_backpack_back") {
          const items = await getUserItems(env, cbUserId);
          let textMsg = "🎒 <b>کوله‌پشتی تو</b>\n\n";
          if (items.length === 0) textMsg += "📦 خالیه!\n\n💎 برای خرید آیتم به /shop برو.";
          else {
            textMsg += "📦 <b>آیتم‌های موجود:</b>\n\n";
            let total = 0;
            for (const item of items) {
              let emoji = "", name = "";
              if (item.item_type === "condom") { emoji = "🎈"; name = "کاندوم"; }
              else if (item.item_type === "spray") { emoji = "🫟"; name = "اسپری تاخیری"; }
              else if (item.item_type === "ticket") { emoji = "🎟️"; name = "تیکت سیرک"; }
              textMsg += `${emoji} ${name}: ${item.count} عدد\n`;
              total += item.count;
            }
            textMsg += `\n📊 مجموع: ${total} آیتم`;
          }
          const keyboard = { inline_keyboard: [[{ text: "کاندوم🎈", callback_data: `item_info_condom_${cbUserId}`, style: "primary" }, { text: "تاخیری🫟", callback_data: `item_info_spray_${cbUserId}`, style: "primary" }, { text: "تیکت🎟️", callback_data: `item_info_ticket_${cbUserId}`, style: "primary" }], [{ text: "بمب💣", callback_data: `item_info_bomb_${cbUserId}`, style: "success" }, { text: "تاخیری جنگی🧪", callback_data: `item_info_war_spray_${cbUserId}`, style: "success" }, { text: "سپر🛡️", callback_data: `item_info_shield_${cbUserId}`, style: "success" }]] };
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageMedia`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, media: { type: "photo", media: BACKPACK_PHOTO_ID, caption: textMsg, parse_mode: "HTML" }, reply_markup: keyboard }) });
          return await answerCb(env, cb.id, "🎒 کوله‌پشتی");
        }

        // ===== القاب =====
        if (cbData.startsWith("next_title_")) {
          const targetUserId = parseInt(cbData.replace("next_title_", ""));
          if (cbUserId !== targetUserId) { await answerCb(env, cb.id, "❌ این دکمه برای تو نیست!"); return new Response("OK"); }
          const user = await getUser(env, targetUserId);
          if (!user) { await answerCb(env, cb.id, "❌ کاربر پیدا نشد!"); return new Response("OK"); }
          const currentSize = user.size || 0;
          const currentTitle = getTitle(currentSize);
          const nextTitle = getNextTitle(currentSize);
          let captionText;
          if (nextTitle) {
            captionText = `🏅 <b>لقب فعلی:</b> ${currentTitle.title}\n📏 <b>سایز فعلی:</b> ${currentSize.toFixed(1)} سانت\n\n🎯 <b>لقب بعدیت:</b> ${nextTitle.title}\n📊 <b>سایز لازم:</b> ${nextTitle.min} سانت\n📈 <b>چقدر مونده:</b> ${(nextTitle.min - currentSize).toFixed(1)} سانت`;
          } else {
            captionText = `🏅 <b>لقب فعلی:</b> ${currentTitle.title}\n📏 <b>سایز فعلی:</b> ${currentSize.toFixed(1)} سانت\n\n👑 <b>تو به بالاترین لقب رسیدی!</b>\n🎉 تبریک قهرمان!`;
          }
          const keyboard = { inline_keyboard: [[{ text: "🔙 بازگشت", callback_data: `profile_back_${targetUserId}` }]] };
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageMedia`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, media: { type: "photo", media: currentTitle.photoId || PROFILE_PHOTO_ID, caption: captionText, parse_mode: "HTML" }, reply_markup: keyboard }) });
          return await answerCb(env, cb.id, "🏅 لقب بعدیت!");
        }

        if (cbData.startsWith("profile_back_")) {
          const targetUserId = parseInt(cbData.replace("profile_back_", ""));
          if (cbUserId !== targetUserId) { await answerCb(env, cb.id, "❌ این دکمه برای تو نیست!"); return new Response("OK"); }
          const user = await getUser(env, targetUserId);
          if (!user) { await answerCb(env, cb.id, "❌ کاربر پیدا نشد!"); return new Response("OK"); }
          const title = getTitle(user?.size || 0).title;
          const remaining = 24 * 3600 * 1000 - (Date.now() - (user?.last_grow || 0));
          const timeStr = `${String(Math.floor(remaining / 3600000)).padStart(2, "0")}:${String(Math.floor((remaining % 3600000) / 60000)).padStart(2, "0")}:${String(Math.floor((remaining % 60000) / 1000)).padStart(2, "0")}`;
          const keyboard = { inline_keyboard: [[{ text: "🏅 مشاهده لقب", callback_data: `next_title_${targetUserId}`, style: "success" }]] };
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageMedia`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, media: { type: "photo", media: PROFILE_PHOTO_ID, caption: MESSAGES.profile.replace("{size}", (user?.size || 0).toFixed(1)).replace("{title}", title).replace("{duel_count}", user?.duel_count || 0).replace("{time}", timeStr), parse_mode: "HTML" }, reply_markup: keyboard }) });
          return await answerCb(env, cb.id, "🔙 بازگشت!");
        }
        // ===== دوئل‌ها و تاپ =====
        if (cbData.startsWith("group_top_")) {
          const targetUserId = parseInt(cbData.replace("group_top_", ""));
          if (cbUserId !== targetUserId) { await answerCb(env, cb.id, "❌ این دکمه برای تو نیست!"); return new Response("OK"); }
          const groupUsers = await getGroupTop(env, cbMsg.chat.id, 10);
          const medals = ["🥇", "🥈", "🥉", "4️⃣", "5️⃣", "6️⃣", "7️⃣", "8️⃣", "9️⃣", "🔟"];
          let textMsg = "🏆 <b>برترین‌های گروه</b>\n\n";
          if (!groupUsers.results || groupUsers.results.length === 0) textMsg += "❌ هیچ کاربری توی گروه نیست!";
          else groupUsers.results.forEach((user, index) => { textMsg += `${medals[index] || `${index + 1}.`} ${user.username} - ${getTitle(user.size).title}\n`; });
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageMedia`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, media: { type: "photo", media: GROUP_TOP_PHOTO_ID, caption: textMsg, parse_mode: "HTML" }, reply_markup: { inline_keyboard: [[{ text: "🔙 بازگشت", callback_data: `top_back_${targetUserId}` }]] } }) });
          return await answerCb(env, cb.id, "🏆 برترین‌های گروه!");
        }
        if (cbData.startsWith("top_back_")) {
          const targetUserId = parseInt(cbData.replace("top_back_", ""));
          if (cbUserId !== targetUserId) { await answerCb(env, cb.id, "❌ این دکمه برای تو نیست!"); return new Response("OK"); }
          const users = await getAllUsers(env);
          const medals = ["🥇", "🥈", "🥉", "4️⃣", "5️⃣", "6️⃣", "7️⃣", "8️⃣", "9️⃣", "🔟"];
          let textMsg = "👑 برترین‌های هفته:\n";
          users.results.forEach((user, index) => { textMsg += `${medals[index] || `${index + 1}.`} ${user.username} - ${getTitle(user.size).title}\n`; });
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageMedia`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, media: { type: "photo", media: TOP_PHOTO_ID, caption: textMsg, parse_mode: "HTML" }, reply_markup: { inline_keyboard: [[{ text: "🏆 برترین‌های گروه", callback_data: `group_top_${targetUserId}`, style: "success" }]] } }) });
          return await answerCb(env, cb.id, "🔙 بازگشت!");
        }
        if (cbData.startsWith("duel_mode_kasa_")) {
          const targetId = parseInt(cbData.split("_")[3]);
          if (cbUserId === targetId) { await answerCb(env, cb.id, "❌ این دکمه برای تو نیست!"); return new Response("OK"); }
          const challenger = await getUser(env, cbUserId);
          const target = await getUser(env, targetId);
          if (!challenger || !target) { await answerCb(env, cb.id, "❌ کاربر پیدا نشد!"); return new Response("OK"); }
          const requestId = await createDuelRequest(env, cbUserId, targetId, cbMsg.chat.id, 'kasa', 0);
          const captionText = `🍆 <b>درخواست دول‌بازی!</b>\n\n👤 خب ${userLink(cbUserId, challenger.username)} میخواد با ${userLink(targetId, target.username)} دول‌بازی کنه!\n📏 سایز دولش: نامعلوم\n\nآیا قبول می‌کنی؟\n\n⏳ این درخواست ۳۰ ثانیه اعتبار داره.`;
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageMedia`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, media: { type: "photo", media: DUEL_KASA_REQUEST_PHOTO_ID, caption: captionText, parse_mode: "HTML" }, reply_markup: { inline_keyboard: [[{ text: "آره✅", callback_data: `duel_kasa_accept_${requestId}_${targetId}`, style: "success" }, { text: "نه❌", callback_data: `duel_kasa_reject_${requestId}_${targetId}`, style: "danger" }]] } }) });
          return await answerCb(env, cb.id, "🍆 درخواست ارسال شد!");
        }
        if (cbData.startsWith("duel_mode_agreed_")) {
          const targetId = parseInt(cbData.split("_")[3]);
          if (cbUserId === targetId) { await answerCb(env, cb.id, "❌ این دکمه برای تو نیست!"); return new Response("OK"); }
          const captionText = `🤝 <b>دوئل توافقی</b>\n\nروی کاربر موردنظر ریپلای بزن و از دستور زیر استفاده کن:\n\n<code>/duel [سایز موردنظر]</code>\n\nمثال:\n<code>/duel 20</code>\n\nاگه برنده شدی، سایز پیشنهادی متعلق به تو میشه.`;
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageMedia`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, media: { type: "photo", media: DUEL_AGREED_HELP_PHOTO_ID, caption: captionText, parse_mode: "HTML" }, reply_markup: { inline_keyboard: [[{ text: "🔙 بازگشت", callback_data: `duel_mode_back_${cbUserId}_${targetId}_${cbUserId}` }]] } }) });
          return await answerCb(env, cb.id, "🤝 توافقی انتخاب شد!");
        }
        if (cbData.startsWith("duel_mode_back_")) {
          const creatorId = parseInt(cbData.split("_")[3]);
          const targetId = parseInt(cbData.split("_")[4]);
          if (cbUserId !== creatorId) { await answerCb(env, cb.id, "❌ این دکمه برای تو نیست!"); return new Response("OK"); }
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageMedia`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, media: { type: "photo", media: DUEL_MODE_PHOTO_ID, caption: MESSAGES.duelChooseMode, parse_mode: "HTML" }, reply_markup: { inline_keyboard: [[{ text: "کاساخاراکی💪🏻", callback_data: `duel_mode_kasa_${targetId}_${creatorId}`, style: "success" }, { text: "توافقی🤝🏻", callback_data: `duel_mode_agreed_${targetId}_${creatorId}`, style: "primary" }]] } }) });
          return await answerCb(env, cb.id, "🔙 بازگشت!");
        }
        if (cbData.startsWith("duel_kasa_accept_") || cbData.startsWith("duel_kasa_reject_")) {
          const action = cbData.split("_")[2];
          const requestId = parseInt(cbData.split("_")[3]);
          const targetId = parseInt(cbData.split("_")[4]);
          if (cbUserId !== targetId) { await answerCb(env, cb.id, "❌ این دکمه برای تو نیست!"); return new Response("OK"); }
          const req = await getDuelRequest(env, requestId);
          if (!req || req.status !== "pending") { await answerCb(env, cb.id, "❌ این درخواست منقضی شده!"); return new Response("OK"); }
          if (Date.now() - req.created_at > 30000) {
            await updateDuelRequestStatus(env, requestId, "expired");
            await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageCaption`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, caption: "دیر جنبیدی بی‌خایه، مهلتت تموم شد!", reply_markup: { inline_keyboard: [] } }) });
            return await answerCb(env, cb.id, "⏳ منقضی شد!");
          }
          if (action === "reject") {
            await updateDuelRequestStatus(env, requestId, "rejected");
            await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageCaption`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, caption: `❌ ${cb.from.first_name} درخواست دول‌بازی رو رد کرد!`, reply_markup: { inline_keyboard: [] } }) });
            return await answerCb(env, cb.id, "❌ رد شد");
          }
          await updateDuelRequestStatus(env, requestId, "accepted");
          const challenger = await getUser(env, req.challenger_id);
          const opponent = await getUser(env, req.opponent_id);
          if (!challenger || !opponent) { await answerCb(env, cb.id, "❌ کاربر پیدا نشد!"); return new Response("OK"); }
          const cSize = challenger.size || 0;
          const oSize = opponent.size || 0;
          let resultCaption;
          if (cSize > oSize) {
            const condom = await getItem(env, req.opponent_id, "condom_active");
            if (condom) { await useItem(env, condom.id); resultCaption = `🎈 ${userLink(req.opponent_id, opponent.username)} کاندوم داشت!\n📏 سایز حریف حفظ شد: ${oSize.toFixed(1)} سانت`; } 
            else { await updateSize(env, req.challenger_id, cSize + oSize); await deleteUser(env, req.opponent_id); resultCaption = `\u200F🏆برنده‌ی این دوئل ${userLink(req.challenger_id, challenger.username)}\n\u200F🍆${cSize.toFixed(1)} سانت برنده شد.\n\u200F💔${userLink(req.opponent_id, opponent.username)} - ${oSize.toFixed(1)} سانت از دست داد.`; }
          } else if (oSize > cSize) {
            const condom = await getItem(env, req.challenger_id, "condom_active");
            if (condom) { await useItem(env, condom.id); resultCaption = `🎈 کاندوم داشتی!\n📏 سایزت حفظ شد: ${cSize.toFixed(1)} سانت`; } 
            else { await updateSize(env, req.opponent_id, oSize + cSize); await deleteUser(env, req.challenger_id); resultCaption = `\u200F🏆برنده‌ی این دوئل ${userLink(req.opponent_id, opponent.username)}\n\u200F🍆${oSize.toFixed(1)} سانت برنده شد.\n\u200F💔${userLink(req.challenger_id, challenger.username)} - ${cSize.toFixed(1)} سانت از دست داد.`; }
          } else { resultCaption = "دول جفتتون یه سایز بود ، کسی برنده نشد"; }
          await incrementDuelCount(env, req.challenger_id);
          await incrementDuelCount(env, req.opponent_id);
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageCaption`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, caption: resultCaption, parse_mode: "HTML", reply_markup: { inline_keyboard: [] } }) });
          return await answerCb(env, cb.id, "✅ دوئل انجام شد!");
        }
        if (cbData.startsWith("duel_agreed_accept_") || cbData.startsWith("duel_agreed_reject_")) {
          const action = cbData.split("_")[2];
          const requestId = parseInt(cbData.split("_")[3]);
          const targetId = parseInt(cbData.split("_")[4]);
          if (cbUserId !== targetId) { await answerCb(env, cb.id, "❌ این دکمه برای تو نیست!"); return new Response("OK"); }
          const req = await getDuelRequest(env, requestId);
          if (!req || req.status !== "pending") { await answerCb(env, cb.id, "❌ این درخواست منقضی شده!"); return new Response("OK"); }
          if (Date.now() - req.created_at > 30000) {
            await updateDuelRequestStatus(env, requestId, "expired");
            await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageCaption`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, caption: "دیر جنبیدی بی‌خایه، مهلتت تموم شد!", reply_markup: { inline_keyboard: [] } }) });
            return await answerCb(env, cb.id, "⏳ منقضی شد!");
          }
          if (action === "reject") {
            await updateDuelRequestStatus(env, requestId, "rejected");
            await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageCaption`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, caption: `❌ ${cb.from.first_name} درخواست دول‌بازی رو رد کرد!`, reply_markup: { inline_keyboard: [] } }) });
            return await answerCb(env, cb.id, "❌ رد شد");
          }
          await updateDuelRequestStatus(env, requestId, "accepted");
          const challenger = await getUser(env, req.challenger_id);
          const opponent = await getUser(env, req.opponent_id);
          if (!challenger || !opponent) { await answerCb(env, cb.id, "❌ کاربر پیدا نشد!"); return new Response("OK"); }
          const amount = req.amount || 0;
          const cSize = challenger.size || 0;
          const oSize = opponent.size || 0;
          let resultCaption;
          if (cSize > oSize) {
            const condom = await getItem(env, req.opponent_id, "condom_active");
            if (condom) { await useItem(env, condom.id); resultCaption = `🎈 ${userLink(req.opponent_id, opponent.username)} کاندوم داشت!\n📏 سایز حریف حفظ شد: ${oSize.toFixed(1)} سانت\n💰 برنده چیزی نبرد.`; } 
            else { await updateSize(env, req.challenger_id, cSize + amount); await updateSize(env, req.opponent_id, oSize - amount); resultCaption = `\u200F🏆برنده‌ی این دوئل ${userLink(req.challenger_id, challenger.username)}\n\u200F🍆${amount} سانت برنده شد.\n\u200F💔${userLink(req.opponent_id, opponent.username)} - ${amount} سانت از دست داد.`; }
          } else if (oSize > cSize) {
            const condom = await getItem(env, req.challenger_id, "condom_active");
            if (condom) { await useItem(env, condom.id); resultCaption = `🎈 کاندوم داشتی!\n📏 سایزت حفظ شد: ${cSize.toFixed(1)} سانت\n💰 برنده چیزی نبرد.`; } 
            else { await updateSize(env, req.opponent_id, oSize + amount); await updateSize(env, req.challenger_id, cSize - amount); resultCaption = `\u200F🏆برنده‌ی این دوئل ${userLink(req.opponent_id, opponent.username)}\n\u200F🍆${amount} سانت برنده شد.\n\u200F💔${userLink(req.challenger_id, challenger.username)} - ${amount} سانت از دست داد.`; }
          } else { resultCaption = "دول جفتتون یه سایز بود ، کسی برنده نشد"; }
          await incrementDuelCount(env, req.challenger_id);
          await incrementDuelCount(env, req.opponent_id);
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageCaption`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, caption: resultCaption, parse_mode: "HTML", reply_markup: { inline_keyboard: [] } }) });
          return await answerCb(env, cb.id, "✅ دوئل انجام شد!");
        }

        // ===== سهام =====
        if (cbAction.startsWith("stock_company_") || cbAction.startsWith("stock_buy_start_") || cbAction.startsWith("stock_emp_") || cbAction.startsWith("stock_hire_")) {
          const state = await getStockState(env, cbUserId);
          if (!state) { await answerCb(env, cb.id, "❌ ابتدا دستور /stock را بزنید."); return new Response("OK"); }
        }
        if (cbAction.startsWith("stock_company_")) {
          const companyId = parseInt(cbAction.replace("stock_company_", ""));
          if (companyId < 1) { await answerCb(env, cb.id, "❌ قبلی وجود نداره!"); return new Response("OK"); }
          if (companyId > 3) { await answerCb(env, cb.id, "❌ بعدی وجود نداره!"); return new Response("OK"); }
          const company = STOCK_COMPANIES[companyId];
          const keyboard = { inline_keyboard: [[{ text: "◀️", callback_data: `stock_company_${companyId - 1}_${cbUserId}`, style: "danger" }, { text: `${companyId}/3`, callback_data: "ignore" }, { text: "▶️", callback_data: `stock_company_${companyId + 1}_${cbUserId}`, style: "success" }], [{ text: "🛒 خرید سهام", callback_data: `stock_buy_start_${companyId}_${cbUserId}`, style: "success" }]] };
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageMedia`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, media: { type: "photo", media: company.photo, caption: company.caption, parse_mode: "HTML" }, reply_markup: keyboard }) });
          return await answerCb(env, cb.id, company.name);
        }
        if (cbAction.startsWith("stock_buy_start_")) {
          const companyId = parseInt(cbAction.replace("stock_buy_start_", ""));
          await setStockState(env, cbUserId, "choosing_employee", companyId, null);
          const emp = STOCK_EMPLOYEES[1];
          const keyboard = { inline_keyboard: [[{ text: "◀️", callback_data: `stock_emp_0_${cbUserId}`, style: "danger" }, { text: `1/6`, callback_data: "ignore" }, { text: "▶️", callback_data: `stock_emp_2_${cbUserId}`, style: "success" }], [{ text: "👔 استخدام", callback_data: `stock_hire_1_${cbUserId}`, style: "primary" }]] };
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageMedia`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, media: { type: "photo", media: emp.photo, caption: emp.caption, parse_mode: "HTML" }, reply_markup: keyboard }) });
          return await answerCb(env, cb.id, "👥 لیست کارمندان");
        }
        if (cbAction.startsWith("stock_emp_")) {
          let empId = parseInt(cbAction.replace("stock_emp_", ""));
          if (empId < 1) empId = 6;
          if (empId > 6) empId = 1;
          const emp = STOCK_EMPLOYEES[empId];
          const keyboard = { inline_keyboard: [[{ text: "◀️", callback_data: `stock_emp_${empId - 1}_${cbUserId}`, style: "danger" }, { text: `${empId}/6`, callback_data: "ignore" }, { text: "▶️", callback_data: `stock_emp_${empId + 1}_${cbUserId}`, style: "success" }], [{ text: "👔 استخدام", callback_data: `stock_hire_${empId}_${cbUserId}`, style: emp.premium ? "danger" : "primary" }]] };
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageMedia`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, media: { type: "photo", media: emp.photo, caption: emp.caption, parse_mode: "HTML" }, reply_markup: keyboard }) });
          return await answerCb(env, cb.id, `👤 کارمند ${empId}`);
        }
        if (cbAction.startsWith("stock_hire_")) {
          const empId = parseInt(cbAction.replace("stock_hire_", ""));
          const emp = STOCK_EMPLOYEES[empId];
          if (emp.premium) {
            await answerCb(env, cb.id, "⭐️ این شخصیت پولی است!");
            await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, text: "⭐️ <b>این شخصیت ویژه است!</b>\n\nبرای خرید این شخصیت به /shop بروید.", parse_mode: "HTML", reply_to_message_id: cbMsg.message_id }) });
            return new Response("OK");
          }
          const state = await getStockState(env, cbUserId);
          if (!state || state.state !== "choosing_employee") { await answerCb(env, cb.id, "❌ اول یه شرکت انتخاب کن!"); return new Response("OK"); }
          await setStockState(env, cbUserId, "choosing_amount", state.company_id, empId);
          const amountButtons = [];
          for (let i = 0; i < STOCK_INVEST_OPTIONS.length; i += 3) amountButtons.push(STOCK_INVEST_OPTIONS.slice(i, i + 3).map(v => ({ text: `${v} سانت`, callback_data: `stock_invest_${v}_${cbUserId}`, style: "primary" })));
          const user = await getUser(env, cbUserId);
          const textMsg = `✅ <b>کارمند انتخاب شد!</b>\n\n👤 کارمند شماره: ${empId}\n💰 <b>سرمایه‌گذاری خود را انتخاب کنید:</b>\n\n📏 سایز فعلی شما: ${(user?.size || 0).toFixed(1)} سانت\n\n⚠️ توجه: مبلغ انتخابی از سایز شما کم شده و به عنوان سهام سرمایه‌گذاری می‌شود.`;
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, photo: emp.photo, caption: textMsg, parse_mode: "HTML", reply_to_message_id: cbMsg.message_id, reply_markup: { inline_keyboard: amountButtons } }) });
          return await answerCb(env, cb.id, "💰 مبلغ رو انتخاب کن");
        }
        if (cbAction.startsWith("stock_invest_")) {
          const buttonOwner = Number(cbData.split("_").at(-1));
          if (buttonOwner !== Number(cbUserId)) { await answerCb(env, cb.id, "❌ این دکمه برای صاحب سرمایه‌گذاری است."); return new Response("OK"); }
          const amount = parseInt(cbAction.replace("stock_invest_", ""));
          if (!STOCK_INVEST_OPTIONS.includes(amount)) { await answerCb(env, cb.id, "❌ مبلغ نامعتبر!"); return new Response("OK"); }
          const state = await getStockState(env, cbUserId);
          if (!state || state.state !== "choosing_amount") { await answerCb(env, cb.id, "❌ جلسه منقضی شده!"); return new Response("OK"); }
          const lockState = await env.DB.prepare("UPDATE stock_states SET state = 'processing' WHERE user_id = ? AND state = 'choosing_amount'").bind(cbUserId).run();
          if (!lockState.meta?.changes) { await answerCb(env, cb.id, "❌ این درخواست قبلاً پردازش شده است."); return new Response("OK"); }
          const user = await getUser(env, cbUserId);
          const userSize = user?.size || 0;
          const debited = await deductUserSize(env, cbUserId, amount);
          if (!debited) { await env.DB.prepare("UPDATE stock_states SET state = 'choosing_amount' WHERE user_id = ? AND state = 'processing'").bind(cbUserId).run(); await answerCb(env, cb.id, `❌ سایز کافی نداری! (${userSize.toFixed(1)} سانت)`); return new Response("OK"); }
          const invested = await createStockInvestment(env, cbUserId, state.company_id, state.employee_id, amount);
          if (!invested) { await addUserSize(env, cbUserId, amount); await clearStockState(env, cbUserId); await answerCb(env, cb.id, "❌ سرمایه‌گذاری فعلی هنوز فعال است؛ مبلغ به حسابت برگشت."); return new Response("OK"); }
          await clearStockState(env, cbUserId);
          const company = STOCK_COMPANIES[state.company_id];
          const emp = STOCK_EMPLOYEES[state.employee_id];
          const textMsg = `✅ <b>سرمایه‌گذاری موفق!</b>\n\n🏢 شرکت: ${company.name}\n👤 کارمند شماره: ${state.employee_id}\n💰 سرمایه‌گذاری: ${amount} سانت\n📊 سهام فعلی: ${amount} سانت\n\n⏳ هر ۲۴ ساعت با /stock سهام خود را چک کنید.`;
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, photo: emp.photo, caption: textMsg, parse_mode: "HTML", reply_to_message_id: cbMsg.message_id }) });
          return await answerCb(env, cb.id, "✅ سرمایه‌گذاری انجام شد!");
        }
        if (cbAction === "stock_withdraw") {
          const buttonOwner = Number(cbData.split("_").at(-1));
          if (buttonOwner !== Number(cbUserId)) { await answerCb(env, cb.id, "❌ این دکمه برای صاحب سهام است."); return new Response("OK"); }
          const inv = await getStockInvestment(env, cbUserId);
          if (!inv || inv.current_value <= 0) { await answerCb(env, cb.id, "❌ سهامی برای برداشت نداری!"); return new Response("OK"); }
          const user = await getUser(env, cbUserId);
          const withdrawAmount = Math.round(inv.current_value);
          const claimed = await withdrawStock(env, cbUserId, inv.current_value);
          if (!claimed) { await answerCb(env, cb.id, "❌ این سهام قبلاً برداشت شده است."); return new Response("OK"); }
          await addUserSize(env, cbUserId, withdrawAmount);
          const textMsg = `💳 <b>برداشت انجام شد!</b>\n\n💰 مبلغ برداشت: <b>${withdrawAmount} سانت</b>\n📏 سایز جدید شما: ${((user?.size || 0) + withdrawAmount).toFixed(1)} سانت\n\n🏢 شرکت و کارمند شما حفظ شد.\n💎 برای سرمایه‌گذاری مجدد /stock بزنید.`;
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageCaption`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, caption: textMsg, parse_mode: "HTML", reply_markup: { inline_keyboard: [] } }) });
          return await answerCb(env, cb.id, "💳 برداشت انجام شد!");
        }
        if (cbAction === "stock_continue") {
          const buttonOwner = Number(cbData.split("_").at(-1));
          if (buttonOwner !== Number(cbUserId)) { await answerCb(env, cb.id, "❌ این دکمه برای صاحب سهام است."); return new Response("OK"); }
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageCaption`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, caption: "⏳ سرمایه‌گذاری شما ادامه دارد...\n\n📊 تا چک بعدی ۲۴ ساعت دیگه فرصت دارید.", parse_mode: "HTML", reply_markup: { inline_keyboard: [] } }) });
          return await answerCb(env, cb.id, "🔄 سرمایه‌گذاری ادامه پیدا کرد");
        }
        // ===== کلن و جنگ =====
        await env.DB.prepare("CREATE TABLE IF NOT EXISTS clan_war_requests (id INTEGER PRIMARY KEY AUTOINCREMENT, attacker_id INTEGER NOT NULL, defender_id INTEGER NOT NULL, capacity INTEGER NOT NULL, created_at INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending')").run();
        await env.DB.prepare("CREATE TABLE IF NOT EXISTS clan_war_sessions (id INTEGER PRIMARY KEY AUTOINCREMENT, clan1_id INTEGER NOT NULL, clan2_id INTEGER NOT NULL, capacity INTEGER NOT NULL, ready1 INTEGER NOT NULL DEFAULT 0, ready2 INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL)").run();
        await env.DB.prepare("DELETE FROM clan_war_requests WHERE status = 'pending' AND created_at <= ?").bind(Date.now() - 2 * 60 * 1000).run();
        if (cbData.startsWith("clan_war_size_")) {
          const parts = cbData.split("_");
          const clanId = Number(parts[3]);
          const leaderId = Number(parts[4]);
          const capacity = Number(parts[5]);
          const clan = await env.DB.prepare("SELECT * FROM clans WHERE id = ?").bind(clanId).first();
          if (!clan || Number(clan.leader_id) !== Number(cbUserId) || Number(cbUserId) !== leaderId || Number(clan.chat_id) !== Number(cbMsg.chat.id) || ![5,10].includes(capacity)) return await answerCb(env, cb.id, "❌ درخواست نامعتبر یا منقضی شده است.");
          const stateCount = await getClanMembersCount(env, clanId);
          if (stateCount !== capacity) return await answerCb(env, cb.id, `❌ تعداد اعضای کلن باید دقیقاً ${capacity} نفر باشد.`);
          await env.DB.prepare("INSERT OR REPLACE INTO clan_action_states (user_id, chat_id, clan_id, action, message_id, created_at) VALUES (?, ?, ?, ?, ?, ?)").bind(cbUserId, cbMsg.chat.id, clanId, `war${capacity}`, cbMsg.message_id, Date.now()).run();
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageCaption`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, caption: `⚔️ <b>اعلام جنگ ${capacity} نفره</b>\n\nکد کلن مقصد را ارسال کن.`, parse_mode: "HTML", reply_markup: { inline_keyboard: [[{ text: "🔙 لغو و بازگشت", callback_data: `clan_action_cancel_${clanId}_${cbUserId}` }]] } }) });
          return await answerCb(env, cb.id, `ظرفیت جنگ ${capacity} نفره انتخاب شد.`);
        }
        if (cbData.startsWith("clan_inv_")) {
          const clanId = parseInt(cbData.split("_")[2]);
          const targetUserId = parseInt(cbData.split("_")[3]);
          if (cbUserId !== targetUserId) { await answerCb(env, cb.id, "❌ این دکمه برای تو نیست!"); return new Response("OK"); }
          const inventory = await getClanInventory(env, clanId);
          let textMsg = "📦 <b>انبار کلن</b>\n\n";
          let hasItems = false;
          if (inventory.results) {
            inventory.results.forEach(item => {
              if (item.quantity > 0) {
                let itemName = item.item_type;
                if (item.item_type === "bomb") itemName = "💣 بمب";
                if (item.item_type === "shield") itemName = "🛡️ سپر";
                if (item.item_type === "spray") itemName = "🧪 تاخیری جنگی";
                if (item.item_type === "gum") itemName = "🍬 آدامس";
                textMsg += `${itemName} : ${item.quantity} عدد\n`;
                hasItems = true;
              }
            });
          }
          if (!hasItems) textMsg += "❌ انبار خالیه!\n\n🛒 برای خرید آیتم به /shop مراجعه کنید.";
          else textMsg += "\n🛒 برای خرید آیتم بیشتر به /shop مراجعه کنید.";
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageMedia`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, media: { type: "photo", media: CLAN_INVENTORY_PHOTO_ID, caption: textMsg, parse_mode: "HTML" }, reply_markup: { inline_keyboard: [[{ text: "🔙 بازگشت به پروفایل", callback_data: `clan_back_${clanId}_${targetUserId}` }]] } }) });
          return await answerCb(env, cb.id, "📦 انبار کلن");
        }
        if (cbData.startsWith("clan_back_")) {
          const clanId = parseInt(cbData.split("_")[2]);
          const targetUserId = parseInt(cbData.split("_")[3]);
          if (cbUserId !== targetUserId) { await answerCb(env, cb.id, "❌ این دکمه برای تو نیست!"); return new Response("OK"); }
          const clan = await getClanByChatId(env, cbMsg.chat.id);
          if (!clan) return await answerCb(env, cb.id, "❌ خطا");
          const memberCount = await getClanMembersCount(env, clan.id);
          const capacityText = memberCount >= 10 ? "🔒 (تکمیل)" : `(${memberCount}/10)`;
          const textMsg = MESSAGES.clanProfile.replace("{name}", clan.name).replace("{code}", clan.code).replace("{member_count}", memberCount + " " + capacityText).replace("{wins}", clan.wins).replace("{losses}", clan.losses);
          const keyboard = { inline_keyboard: [[{ text: "📦 انبار کلن", callback_data: `clan_inv_${clan.id}_${targetUserId}`, style: "primary" }], [{ text: "🚪 خروج از کلن", callback_data: `clan_leave_${clan.id}_${targetUserId}`, style: "danger" }]] };
          if (memberCount < 10) keyboard.inline_keyboard.push([{ text: "➕ عضویت در کلن", callback_data: `clan_join_${clan.id}`, style: "success" }]);
          keyboard.inline_keyboard.push([{ text: "🏆 برترین کلن‌ها", callback_data: `clan_top_${clan.id}`, style: "primary" }]);
          if (Number(clan.leader_id) === Number(cbUserId)) {
            keyboard.inline_keyboard.push([{ text: "⚔️ اعلام جنگ", callback_data: `clan_action_war_${clan.id}_${cbUserId}`, style: "danger" }, { text: "🚷 اخراج عضو", callback_data: `clan_action_kick_${clan.id}_${cbUserId}`, style: "danger" }]);
          }
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageMedia`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, media: { type: "photo", media: clan.photo_id, caption: textMsg, parse_mode: "HTML" }, reply_markup: keyboard }) });
          return await answerCb(env, cb.id, "🏰 پروفایل کلن");
        }
        if (cbData.startsWith("clan_top_") && !cbData.startsWith("clan_top_page_") && !cbData.startsWith("clan_top_back_")) {
          const clanId = parseInt(cbData.split("_")[2]);
          const { results, total } = await getClansPaginated(env, ITEMS_PER_PAGE, 0);
          if (!results || results.length === 0) return await answerCb(env, cb.id, "❌ هنوز کلنی ثبت نشده!");
          const totalPages = Math.ceil(total / ITEMS_PER_PAGE);
          let textMsg = `🏆 <b>برترین کلن‌ها</b>\n\n📄 صفحه 1 از ${totalPages}\n\n`;
          const medals = ["🥇", "🥈", "🥉", "4️⃣", "5️⃣", "6️⃣", "7️⃣", "8️⃣", "9️⃣", "🔟"];
          results.forEach((c, i) => { textMsg += `${medals[i] || i + 1} <b>${c.name}</b>\n🆔 کد: <code>${c.code}</code> | 🏆 برد: ${c.wins}\n\n`; });
          const keyboard = { inline_keyboard: [] };
          if (totalPages > 1) keyboard.inline_keyboard.push([{ text: "◀️", callback_data: `clan_top_page_${totalPages}_${clanId}`, style: "danger" }, { text: `1/${totalPages}`, callback_data: "ignore" }, { text: "▶️", callback_data: `clan_top_page_2_${clanId}`, style: "success" }]);
          keyboard.inline_keyboard.push([{ text: "🔙 بازگشت به پروفایل کلن", callback_data: `clan_top_back_${clanId}` }]);
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageMedia`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, media: { type: "photo", media: TOP_CLAN_PHOTO_ID, caption: textMsg, parse_mode: "HTML" }, reply_markup: keyboard }) });
          return await answerCb(env, cb.id, "🏆 برترین کلن‌ها");
        }
        if (cbData.startsWith("clan_top_page_")) {
          const parts = cbData.split("_");
          const page = parseInt(parts[3]);
          const clanId = parseInt(parts[4]);
          const limit = ITEMS_PER_PAGE;
          const offset = (page - 1) * limit;
          const { results, total } = await getClansPaginated(env, limit, offset);
          const totalPages = Math.ceil(total / limit);
          if (page < 1 || page > totalPages) return await answerCb(env, cb.id, "❌ صفحه نامعتبر");
          let textMsg = `🏆 <b>برترین کلن‌ها</b>\n\n📄 صفحه ${page} از ${totalPages}\n\n`;
          const medals = ["🥇", "🥈", "🥉", "4️⃣", "5️⃣", "6️⃣", "7️⃣", "8️⃣", "9️⃣", "🔟"];
          results.forEach((c, i) => { textMsg += `${medals[offset + i] || offset + i + 1} <b>${c.name}</b>\n🆔 کد: <code>${c.code}</code> | 🏆 برد: ${c.wins}\n\n`; });
          const keyboard = { inline_keyboard: [] };
          if (totalPages > 1) keyboard.inline_keyboard.push([{ text: "◀️", callback_data: `clan_top_page_${page === 1 ? totalPages : page - 1}_${clanId}`, style: "danger" }, { text: `${page}/${totalPages}`, callback_data: "ignore" }, { text: "▶️", callback_data: `clan_top_page_${page === totalPages ? 1 : page + 1}_${clanId}`, style: "success" }]);
          keyboard.inline_keyboard.push([{ text: "🔙 بازگشت به پروفایل کلن", callback_data: `clan_top_back_${clanId}` }]);
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageMedia`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, media: { type: "photo", media: TOP_CLAN_PHOTO_ID, caption: textMsg, parse_mode: "HTML" }, reply_markup: keyboard }) });
          return await answerCb(env, cb.id, `📄 صفحه ${page}`);
        }
        if (cbData.startsWith("clan_top_back_")) {
          const clanId = parseInt(cbData.split("_")[3]);
          const clan = await env.DB.prepare("SELECT * FROM clans WHERE id = ?").bind(clanId).first();
          if (!clan) return await answerCb(env, cb.id, "❌ کلن پیدا نشد!");
          const memberCount = await getClanMembersCount(env, clan.id);
          const capacityText = (memberCount === 5 || memberCount === 10) ? "🔒 (تکمیل)" : `(${memberCount}/5 یا 10)`;
          const textMsg = MESSAGES.clanProfile.replace("{name}", clan.name).replace("{code}", clan.code).replace("{member_count}", memberCount + " " + capacityText).replace("{wins}", clan.wins).replace("{losses}", clan.losses);
          const keyboard = { inline_keyboard: [[{ text: "📦 انبار کلن", callback_data: `clan_inv_${clan.id}_${cbUserId}`, style: "primary" }], [{ text: "🚪 خروج از کلن", callback_data: `clan_leave_${clan.id}_${cbUserId}`, style: "danger" }]] };
          if (memberCount < 10) keyboard.inline_keyboard.push([{ text: "➕ عضویت در کلن", callback_data: `clan_join_${clan.id}`, style: "success" }]);
          keyboard.inline_keyboard.push([{ text: "🏆 برترین کلن‌ها", callback_data: `clan_top_${clan.id}`, style: "primary" }]);
          if (Number(clan.leader_id) === Number(cbUserId)) keyboard.inline_keyboard.push([{ text: "⚔️ اعلام جنگ", callback_data: `clan_action_war_${clan.id}_${cbUserId}`, style: "danger" }, { text: "🚷 اخراج عضو", callback_data: `clan_action_kick_${clan.id}_${cbUserId}`, style: "danger" }]);
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageMedia`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, media: { type: "photo", media: clan.photo_id, caption: textMsg, parse_mode: "HTML" }, reply_markup: keyboard }) });
          return await answerCb(env, cb.id, "🏰 پروفایل کلن");
        }
        if (cbData.startsWith("clan_action_cancel_")) {
          const parts = cbData.split("_");
          const clanId = parseInt(parts[3]);
          const ownerId = parseInt(parts[4]);
          await env.DB.prepare("DELETE FROM clan_action_states WHERE user_id = ? AND chat_id = ? AND clan_id = ?").bind(cbUserId, cbMsg.chat.id, clanId).run();
          const clan = await env.DB.prepare("SELECT * FROM clans WHERE id = ?").bind(clanId).first();
          if (!clan) return await answerCb(env, cb.id, "❌ کلن پیدا نشد!");
          const memberCount = await getClanMembersCount(env, clan.id);
          const capacityText = (memberCount === 5 || memberCount === 10) ? "🔒 (تکمیل)" : `(${memberCount}/5 یا 10)`;
          const caption = MESSAGES.clanProfile.replace("{name}", clan.name).replace("{code}", clan.code).replace("{member_count}", memberCount + " " + capacityText).replace("{wins}", clan.wins).replace("{losses}", clan.losses);
          const keyboard = { inline_keyboard: [[{ text: "📦 انبار کلن", callback_data: `clan_inv_${clan.id}_${cbUserId}`, style: "primary" }], [{ text: "🚪 خروج از کلن", callback_data: `clan_leave_${clan.id}_${cbUserId}`, style: "danger" }]] };
          if (memberCount < 10) keyboard.inline_keyboard.push([{ text: "➕ عضویت در کلن", callback_data: `clan_join_${clan.id}`, style: "success" }]);
          keyboard.inline_keyboard.push([{ text: "🏆 برترین کلن‌ها", callback_data: `clan_top_${clan.id}`, style: "primary" }]);
          if (Number(clan.leader_id) === Number(cbUserId)) keyboard.inline_keyboard.push([{ text: "⚔️ اعلام جنگ", callback_data: `clan_action_war_${clan.id}_${cbUserId}`, style: "danger" }, { text: "🚷 اخراج عضو", callback_data: `clan_action_kick_${clan.id}_${cbUserId}`, style: "danger" }]);
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageMedia`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, media: { type: "photo", media: clan.photo_id, caption, parse_mode: "HTML" }, reply_markup: keyboard }) });
          return await answerCb(env, cb.id, "لغو شد");
        }
        if (cbData.startsWith("clan_action_kick_") || cbData.startsWith("clan_action_war_")) {
          const parts = cbData.split("_");
          const action = parts[2];
          const clanId = parseInt(parts[3]);
          await env.DB.prepare("CREATE TABLE IF NOT EXISTS clan_action_states (user_id INTEGER PRIMARY KEY, chat_id INTEGER NOT NULL, clan_id INTEGER NOT NULL, action TEXT NOT NULL, message_id INTEGER NOT NULL, created_at INTEGER NOT NULL)").run();
          const clan = await env.DB.prepare("SELECT * FROM clans WHERE id = ?").bind(clanId).first();
          if (!clan || Number(clan.leader_id) !== Number(cbUserId) || clan.chat_id !== cbMsg.chat.id) return await answerCb(env, cb.id, "❌ فقط رهبر همین کلن می‌تواند این کار را انجام دهد!");
          if (action === "war") {
            const count = await getClanMembersCount(env, clanId);
            if (count < 5) return await answerCb(env, cb.id, "❌ کلن باید حداقل ۵ عضو داشته باشد.");
            const keyboard = { inline_keyboard: [[{ text: "⚔️ جنگ ۵ نفره", callback_data: `clan_war_size_${clanId}_${cbUserId}_5`, style: "primary" }], [{ text: "⚔️ جنگ ۱۰ نفره", callback_data: `clan_war_size_${clanId}_${cbUserId}_10`, style: "danger" }], [{ text: "🔙 لغو و بازگشت", callback_data: `clan_action_cancel_${clanId}_${cbUserId}` }]] };
            await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageCaption`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, caption: "⚔️ <b>ظرفیت جنگ را انتخاب کن</b>", parse_mode: "HTML", reply_markup: keyboard }) });
            return await answerCb(env, cb.id, "ظرفیت جنگ را انتخاب کن.");
          }
          await env.DB.prepare("INSERT OR REPLACE INTO clan_action_states (user_id, chat_id, clan_id, action, message_id, created_at) VALUES (?, ?, ?, ?, ?, ?)").bind(cbUserId, cbMsg.chat.id, clanId, action, cbMsg.message_id, Date.now()).run();
          const prompt = "🚷 <b>اخراج عضو</b>\n\nیوزرنیم تلگرام عضو را با @ ارسال کن.\nمثال: <code>@username</code>";
          const keyboard = { inline_keyboard: [[{ text: "🔙 لغو و بازگشت", callback_data: `clan_action_cancel_${clanId}_${cbUserId}` }]] };
          if (action === "kick") {
            await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageMedia`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, media: { type: "photo", media: CLAN_KICK_PHOTO_ID, caption: prompt, parse_mode: "HTML" }, reply_markup: keyboard }) });
          } else {
            await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageCaption`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, caption: prompt, parse_mode: "HTML", reply_markup: keyboard }) });
          }
          return await answerCb(env, cb.id, action === "kick" ? "یوزرنیم عضو را بفرست" : "کد کلن مقصد را بفرست");
        }
        if (cbData.startsWith("clan_join_")) {
          const clanId = parseInt(cbData.replace("clan_join_", ""));
          if (await getUserClan(env, cbUserId)) { await answerCb(env, cb.id, "❌ تو قبلاً عضو یه کلن هستی!"); return new Response("OK"); }
          const memberCount = await getClanMembersCount(env, clanId);
          if (memberCount >= 10) { await answerCb(env, cb.id, "❌ ظرفیت کلن پر شده! تیم باید ۵ یا ۱۰ نفره باشه."); return new Response("OK"); }
          const joined = await addClanMember(env, clanId, cbUserId);
          if (!joined) { await answerCb(env, cb.id, "❌ عضویت انجام نشد؛ احتمالاً قبلاً عضو کلن دیگری هستی یا درخواست تکراری بوده."); return new Response("OK"); }
          const clanInfo = await env.DB.prepare("SELECT * FROM clans WHERE id = ?").bind(clanId).first();
          if (clanInfo && (!clanInfo.leader_id || clanInfo.leader_id === 0)) await env.DB.prepare("UPDATE clans SET leader_id = ? WHERE id = ?").bind(cbUserId, clanId).run();
          return await answerCb(env, cb.id, MESSAGES.clanJoinSuccess);
        }
        if (cbData.startsWith("clan_leave_")) {
          const clanId = parseInt(cbData.split("_")[2]);
          const targetUserId = parseInt(cbData.split("_")[3]);
          if (cbUserId !== targetUserId) { await answerCb(env, cb.id, "❌ این دکمه برای تو نیست!"); return new Response("OK"); }
          const clan = await env.DB.prepare("SELECT * FROM clans WHERE id = ?").bind(clanId).first();
          const isMember = await env.DB.prepare("SELECT * FROM clan_members WHERE clan_id = ? AND user_id = ?").bind(clanId, cbUserId).first();
          if (!clan || (!isMember && Number(clan.leader_id) !== Number(cbUserId))) { await answerCb(env, cb.id, "❌ خطا!"); return new Response("OK"); }
          if (Number(clan.leader_id) === Number(cbUserId)) {
            const nextMember = await env.DB.prepare("SELECT user_id FROM clan_members WHERE clan_id = ? AND user_id != ? ORDER BY joined_at ASC LIMIT 1").bind(clanId, cbUserId).first();
            if (nextMember) {
              await env.DB.prepare("UPDATE clans SET leader_id = ? WHERE id = ?").bind(nextMember.user_id, clanId).run();
              await env.DB.prepare("DELETE FROM clan_members WHERE clan_id = ? AND user_id = ?").bind(clanId, cbUserId).run();
              await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, text: `🚪 رهبر از کلن خارج شد!\n👑 مدیریت به نفر بعدی (آیدی: ${nextMember.user_id}) منتقل شد.`, parse_mode: "HTML" }) });
            } else {
              await env.DB.prepare("DELETE FROM clan_members WHERE clan_id = ? AND user_id = ?").bind(clanId, cbUserId).run();
              await env.DB.prepare("UPDATE clans SET leader_id = 0 WHERE id = ?").bind(clanId).run();
              await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, text: `🚪 رهبر از کلن خارج شد!\n⚠️ کلن حالا بدون رهبر و رها شده است.`, parse_mode: "HTML" }) });
            }
          } else {
            await env.DB.prepare("DELETE FROM clan_members WHERE clan_id = ? AND user_id = ?").bind(clanId, cbUserId).run();
            await answerCb(env, cb.id, "✅ از کلن خارج شدی!");
          }
          await env.DB.prepare("DELETE FROM clan_action_states WHERE user_id = ? AND clan_id = ?").bind(cbUserId, clanId).run();
          await env.DB.prepare("UPDATE clan_war_requests SET status = 'invalid' WHERE status = 'pending' AND (attacker_id = ? OR defender_id = ?)").bind(clanId, clanId).run();
          return new Response("OK");
        }
        if (cbData.startsWith("topclan_page_")) {
          const page = parseInt(cbData.replace("topclan_page_", ""));
          const limit = ITEMS_PER_PAGE;
          const offset = (page - 1) * limit;
          const { results, total } = await getClansPaginated(env, limit, offset);
          const totalPages = Math.ceil(total / limit);
          if (page < 1 || page > totalPages) return await answerCb(env, cb.id, "❌ صفحه نامعتبر");
          let textMsg = `🏆 <b>برترین کلن‌ها</b>\n\n📄 صفحه ${page} از ${totalPages}\n\n`;
          const medals = ["🥇", "🥈", "🥉", "4️⃣", "5️⃣", "6️⃣", "7️⃣", "8️⃣", "9️⃣", "🔟"];
          results.forEach((c, i) => { textMsg += `${medals[offset + i] || offset + i + 1} <b>${c.name}</b>\n🆔 کد: <code>${c.code}</code> | 🏆 برد: ${c.wins}\n\n`; });
          const keyboard = { inline_keyboard: [] };
          if (totalPages > 1) keyboard.inline_keyboard.push([{ text: "◀️", callback_data: `topclan_page_${page - 1}`, style: "danger" }, { text: `${page}/${totalPages}`, callback_data: "ignore" }, { text: "▶️", callback_data: `topclan_page_${page + 1}`, style: "success" }]);
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageCaption`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, caption: textMsg, parse_mode: "HTML", reply_markup: keyboard }) });
          return await answerCb(env, cb.id, `📄 صفحه ${page}`);
        }
        if (cbData.startsWith("war_accept_") || cbData.startsWith("war_reject_")) {
          const action = cbData.startsWith("war_accept_") ? "accept" : "reject";
          const requestId = Number(cbData.split("_")[2]);
          const request = await env.DB.prepare("SELECT * FROM clan_war_requests WHERE id = ? AND status = 'pending'").bind(requestId).first();
          if (!request || Date.now() - request.created_at > 2 * 60 * 1000) {
            if (request) await env.DB.prepare("UPDATE clan_war_requests SET status = 'expired' WHERE id = ? AND status = 'pending'").bind(requestId).run();
            await answerCb(env, cb.id, "⌛ درخواست جنگ منقضی شده است.");
            return new Response("OK");
          }
          const attackerClan = await env.DB.prepare("SELECT * FROM clans WHERE id = ?").bind(request.attacker_id).first();
          const defenderClan = await env.DB.prepare("SELECT * FROM clans WHERE id = ?").bind(request.defender_id).first();
          if (!attackerClan || !defenderClan || Number(cbUserId) !== Number(defenderClan.leader_id) || Number(cbMsg.chat.id) !== Number(defenderClan.chat_id)) {
            await answerCb(env, cb.id, MESSAGES.warNotLeader);
            return new Response("OK");
          }
          if (action === "reject") {
            await env.DB.prepare("UPDATE clan_war_requests SET status = 'rejected' WHERE id = ? AND status = 'pending'").bind(requestId).run();
            await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageCaption`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, caption: MESSAGES.warDeclined.replace("{defender}", defenderClan.name), parse_mode: "HTML", reply_markup: { inline_keyboard: [] } }) });
            return await answerCb(env, cb.id, "❌ جنگ رد شد");
          }
          const countA = await getClanMembersCount(env, attackerClan.id);
          const countB = await getClanMembersCount(env, defenderClan.id);
          if (countA !== request.capacity || countB !== request.capacity || attackerClan.is_at_war || defenderClan.is_at_war) {
            await env.DB.prepare("UPDATE clan_war_requests SET status = 'invalid' WHERE id = ?").bind(requestId).run();
            await answerCb(env, cb.id, "❌ تعداد اعضا یا وضعیت کلن‌ها تغییر کرده؛ درخواست دیگر معتبر نیست.");
            return new Response("OK");
          }
          const leaderA = await getUser(env, attackerClan.leader_id);
          if (!leaderA) { await answerCb(env, cb.id, "❌ رهبر کلن درخواست‌دهنده معتبر نیست."); return new Response("OK"); }
          if (Number(leaderA.duel_count || 0) >= 5) { await answerCb(env, cb.id, "⏳ سهمیه دوئل امروز رهبر کلن درخواست‌دهنده تمام شده است."); return new Response("OK"); }
          await env.DB.prepare("UPDATE clan_war_requests SET status = 'accepted' WHERE id = ? AND status = 'pending'").bind(requestId).run();
          await env.DB.prepare("INSERT INTO clan_war_sessions (clan1_id, clan2_id, capacity, ready1, ready2, created_at) VALUES (?, ?, ?, 0, 0, ?)").bind(attackerClan.id, defenderClan.id, request.capacity, Date.now()).run();
          await setClanWarStatus(env, attackerClan.id, 1);
          await setClanWarStatus(env, defenderClan.id, 1);
          await env.DB.prepare("UPDATE clans SET war_spray_used = 0 WHERE id IN (?, ?)").bind(attackerClan.id, defenderClan.id).run();
          const makePrep = id => ({ inline_keyboard: [[{ text: "💣 بمب", callback_data: `war_item_${id}_bomb`, style: "danger" }], [{ text: "🛡️ سپر", callback_data: `war_item_${id}_shield`, style: "primary" }], [{ text: "🧪 تاخیری جنگی", callback_data: `war_item_${id}_spray`, style: "success" }], [{ text: "✅ پایان آماده‌سازی", callback_data: `war_ready_${id}`, style: "primary" }]] });
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageCaption`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, caption: MESSAGES.warPrepMenu.replace("{clan_name}", defenderClan.name), parse_mode: "HTML", reply_markup: makePrep(defenderClan.id) }) });
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: attackerClan.chat_id, text: MESSAGES.warPrepMenu.replace("{clan_name}", attackerClan.name), parse_mode: "HTML", reply_markup: makePrep(attackerClan.id) }) });
          return await answerCb(env, cb.id, "⚔️ جنگ شروع شد!");
        }
        if (cbData.startsWith("war_item_")) {
          const clanId = parseInt(cbData.split("_")[2]);
          const itemType = cbData.split("_")[3];
          const clan = await env.DB.prepare("SELECT * FROM clans WHERE id = ?").bind(clanId).first();
          if (Number(cbUserId) !== Number(clan?.leader_id)) { await answerCb(env, cb.id, "❌ فقط رهبر!"); return new Response("OK"); }
          const inv = await env.DB.prepare("SELECT * FROM clan_inventory WHERE clan_id = ? AND item_type = ? AND quantity > 0").bind(clanId, itemType).first();
          if (!inv) { await answerCb(env, cb.id, MESSAGES.warNoItem); return new Response("OK"); }
          await removeClanItem(env, clanId, itemType, 1);
          if (itemType === "spray") await env.DB.prepare("UPDATE clans SET war_spray_used = 1 WHERE id = ?").bind(clanId).run();
          await answerCb(env, cb.id, MESSAGES.warItemUsed.replace("{item}", { bomb: "💣 بمب", shield: "🛡️ سپر", spray: "🧪 تاخیری جنگی" }[itemType] || itemType));
          return new Response("OK");
        }
        if (cbData.startsWith("war_ready_")) {
          const clanId = parseInt(cbData.replace("war_ready_", ""));
          const clan = await env.DB.prepare("SELECT * FROM clans WHERE id = ?").bind(clanId).first();
          if (Number(cbUserId) !== Number(clan?.leader_id)) { await answerCb(env, cb.id, "❌ فقط رهبر!"); return new Response("OK"); }
          const session = await env.DB.prepare("SELECT * FROM clan_war_sessions WHERE (clan1_id = ? OR clan2_id = ?) ORDER BY id DESC LIMIT 1").bind(clanId, clanId).first();
          if (!session) { await answerCb(env, cb.id, "❌ جنگ فعالی برای این کلن پیدا نشد."); return new Response("OK"); }
          const side = Number(session.clan1_id) === Number(clanId) ? 1 : 2;
          const readyColumn = side === 1 ? "ready1" : "ready2";
          await env.DB.prepare(`UPDATE clan_war_sessions SET ${readyColumn} = 1 WHERE id = ?`).bind(session.id).run();
          await answerCb(env, cb.id, MESSAGES.warReady);
          const updatedSession = await env.DB.prepare("SELECT * FROM clan_war_sessions WHERE id = ?").bind(session.id).first();
          if (!updatedSession.ready1 || !updatedSession.ready2) return new Response("OK");
          const enemyId = Number(session.clan1_id) === Number(clanId) ? session.clan2_id : session.clan1_id;
          const enemyClan = await env.DB.prepare("SELECT * FROM clans WHERE id = ?").bind(enemyId).first();
          if (!enemyClan) return new Response("OK");
          const countA = await getClanMembersCount(env, clan.id);
          const countB = await getClanMembersCount(env, enemyClan.id);
          if (countA !== session.capacity || countB !== session.capacity) {
            await setClanWarStatus(env, clan.id, 0); await setClanWarStatus(env, enemyClan.id, 0);
            await env.DB.prepare("DELETE FROM clan_war_sessions WHERE id = ?").bind(session.id).run();
            await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: clan.chat_id, text: "❌ جنگ لغو شد؛ تعداد اعضای لازم تغییر کرده است." }) });
            await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: enemyClan.chat_id, text: "❌ جنگ لغو شد؛ تعداد اعضای لازم تغییر کرده است." }) });
            return new Response("OK");
          }
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageText`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cbMsg.chat.id, message_id: cbMsg.message_id, text: MESSAGES.warBothReady, parse_mode: "HTML", reply_markup: { inline_keyboard: [] } }) });
          const membersA = await env.DB.prepare("SELECT u.size FROM users u JOIN clan_members cm ON u.id = cm.user_id WHERE cm.clan_id = ?").bind(clan.id).all();
          const membersB = await env.DB.prepare("SELECT u.size FROM users u JOIN clan_members cm ON u.id = cm.user_id WHERE cm.clan_id = ?").bind(enemyClan.id).all();
          let sizeA = membersA.results.reduce((acc, m) => acc + (m.size || 0), 0);
          let sizeB = membersB.results.reduce((acc, m) => acc + (m.size || 0), 0);
          if (clan.war_spray_used === 1 && membersB.results.length > 0) { const sh = [...membersB.results].sort(() => 0.5 - Math.random()); let rs = 0; for (const pm of sh.slice(0, 2)) rs += (pm.size || 0); sizeB -= rs; }
          if (enemyClan.war_spray_used === 1 && membersA.results.length > 0) { const sh = [...membersA.results].sort(() => 0.5 - Math.random()); let rs = 0; for (const pm of sh.slice(0, 2)) rs += (pm.size || 0); sizeA -= rs; }
          const siegeText = `💥 هر دو کلن ضربات سنگینی به هم وارد کردن...\n📏 سایز اولیه کلن ${clan.name}: ${sizeA.toFixed(1)}\n📏 سایز اولیه کلن ${enemyClan.name}: ${sizeB.toFixed(1)}`;
          let finalText = "";
          if (sizeA > sizeB) {
            finalText = MESSAGES.warResultWin.replace(/{siege_text}/g, siegeText).replace(/{winner_name}/g, clan.name).replace(/{loser_name}/g, enemyClan.name).replace(/{winner_size}/g, sizeA.toFixed(1)).replace(/{loser_size}/g, sizeB.toFixed(1)) + `\n\n🎁 <b>جایزه:</b> به هر عضو کلن برنده <b>+۲ سانت</b> هدیه داده شد!`;
            await updateClanStats(env, clan.id, true); await updateClanStats(env, enemyClan.id, false);
            const w = await env.DB.prepare("SELECT user_id FROM clan_members WHERE clan_id = ?").bind(clan.id).all();
            for (const m of w.results) await env.DB.prepare("UPDATE users SET size = size + 2 WHERE id = ?").bind(m.user_id).run();
          } else if (sizeB > sizeA) {
            finalText = MESSAGES.warResultWin.replace(/{siege_text}/g, siegeText).replace(/{winner_name}/g, enemyClan.name).replace(/{loser_name}/g, clan.name).replace(/{winner_size}/g, sizeB.toFixed(1)).replace(/{loser_size}/g, sizeA.toFixed(1)) + `\n\n🎁 <b>جایزه:</b> به هر عضو کلن برنده <b>+۲ سانت</b> هدیه داده شد!`;
            await updateClanStats(env, enemyClan.id, true); await updateClanStats(env, clan.id, false);
            const w = await env.DB.prepare("SELECT user_id FROM clan_members WHERE clan_id = ?").bind(enemyClan.id).all();
            for (const m of w.results) await env.DB.prepare("UPDATE users SET size = size + 2 WHERE id = ?").bind(m.user_id).run();
          } else {
            finalText = MESSAGES.warResultDraw.replace(/{siege_text}/g, siegeText).replace(/{size}/g, sizeA.toFixed(1));
          }
          await recordWar(env, clan.id, enemyClan.id, sizeA > sizeB ? clan.id : (sizeB > sizeA ? enemyClan.id : 0));
          await setClanWarStatus(env, clan.id, 0); await setClanWarStatus(env, enemyClan.id, 0);
          await env.DB.prepare("DELETE FROM clan_war_sessions WHERE id = ?").bind(session.id).run();
          const a = await env.DB.prepare("SELECT user_id FROM clan_members WHERE clan_id = ? OR clan_id = ?").bind(clan.id, enemyClan.id).all();
          for (const m of a.results) await incrementDuelCount(env, m.user_id);
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: clan.chat_id, text: finalText, parse_mode: "HTML" }) });
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: enemyClan.chat_id, text: finalText, parse_mode: "HTML" }) });
          return new Response("OK");
        }
      }

      if (!update.message) return new Response("OK");

      const msg = update.message;
      const userId = msg.from.id;
      const username = msg.from.username || "user";
      const text = msg.text || "";
      const command = text.split(" ")[0].split("@")[0];
      const isGroup = msg.chat.type === "group" || msg.chat.type === "supergroup";

      if (isGroup) await registerUserToGroup(env, userId, msg.chat.id);
      if (isGroup) await checkExpiredBombs(env, msg.chat.id);

      if (msg.photo) {
        const fileId = msg.photo[msg.photo.length - 1].file_id;
        await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: msg.chat.id, text: `🖼️ File ID:\n\n<code>${fileId}</code>`, parse_mode: "HTML" }) });
        return new Response("OK");
      }

      await env.DB.prepare("CREATE TABLE IF NOT EXISTS clan_action_states (user_id INTEGER PRIMARY KEY, chat_id INTEGER NOT NULL, clan_id INTEGER NOT NULL, action TEXT NOT NULL, message_id INTEGER NOT NULL, created_at INTEGER NOT NULL)").run();
      const clanActionState = await env.DB.prepare("SELECT * FROM clan_action_states WHERE user_id = ? AND chat_id = ?").bind(userId, msg.chat.id).first();
      if (clanActionState && !text.startsWith("/")) {
        if (Date.now() - clanActionState.created_at > 2 * 60 * 1000) {
          await env.DB.prepare("DELETE FROM clan_action_states WHERE user_id = ?").bind(userId).run();
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: msg.chat.id, text: "⌛ زمان درخواست تمام شد؛ دوباره از بخش کلن اقدام کن.", reply_to_message_id: msg.message_id }) });
          return new Response("OK");
        }
        const stateClan = await env.DB.prepare("SELECT * FROM clans WHERE id = ? AND chat_id = ?").bind(clanActionState.clan_id, msg.chat.id).first();
        if (!stateClan || stateClan.leader_id !== userId || !isGroup) {
          await env.DB.prepare("DELETE FROM clan_action_states WHERE user_id = ?").bind(userId).run();
          return new Response("OK");
        }
        const input = text.trim();
        await env.DB.prepare("DELETE FROM clan_action_states WHERE user_id = ?").bind(userId).run();
        let resultCaption = "";
        if (clanActionState.action === "war5" || clanActionState.action === "war10") {
          const capacity = clanActionState.action === "war5" ? 5 : 10;
          const memberCount = await getClanMembersCount(env, stateClan.id);
          if (memberCount !== capacity) resultCaption = `❌ تعداد اعضای کلن باید دقیقاً ${capacity} نفر باشد تا جنگ ${capacity} نفره برگزار شود.`;
          else {
            const defenderClan = await getClanByCode(env, input);
            if (!defenderClan || defenderClan.id === stateClan.id) resultCaption = "❌ کد کلن مقصد نامعتبر است.";
            else {
              const defenderCount = await getClanMembersCount(env, defenderClan.id);
              if (defenderCount !== capacity) resultCaption = `❌ تعداد اعضای کلن مقصد باید دقیقاً ${capacity} نفر باشد.`;
              else if (stateClan.is_at_war || defenderClan.is_at_war) resultCaption = MESSAGES.warAlreadyInWar;
              else {
                const pending = await env.DB.prepare("SELECT * FROM clan_war_requests WHERE status = 'pending' AND (attacker_id = ? OR defender_id = ?) AND created_at > ?").bind(stateClan.id, stateClan.id, Date.now() - 2 * 60 * 1000).first();
                if (pending) resultCaption = "❌ برای این کلن درخواست جنگ فعال وجود دارد.";
                else {
                  const ins = await env.DB.prepare("INSERT INTO clan_war_requests (attacker_id, defender_id, capacity, created_at, status) VALUES (?, ?, ?, ?, 'pending')").bind(stateClan.id, defenderClan.id, capacity, Date.now()).run();
                  const requestId = ins.meta.last_row_id;
                  const warText = `⚔️ <b>اعلام جنگ ${capacity} نفره!</b>\n\nکلن <b>${stateClan.name}</b> با کد <code>${stateClan.code}</code> به کلن شما اعلام جنگ کرده!\n\nآیا قبول می‌کنی؟\n⏳ این درخواست فقط ۲ دقیقه اعتبار دارد.`;
                  const warKeyboard = { inline_keyboard: [[{ text: "✅ قبول", callback_data: `war_accept_${requestId}`, style: "success" }, { text: "❌ رد", callback_data: `war_reject_${requestId}`, style: "danger" }]] };
                  await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: defenderClan.chat_id, photo: CLAN_WAR_PHOTO_ID, caption: warText, parse_mode: "HTML", reply_markup: warKeyboard }) });
                  resultCaption = `✅ درخواست جنگ ${capacity} نفره برای کلن <b>${defenderClan.name}</b> ارسال شد.`;
                }
              }
            }
          }
        } else if (clanActionState.action === "kick") {
          const wantedUsername = input.replace(/^@/, "").toLowerCase();
          if (!/^[a-z0-9_]{5,32}$/i.test(wantedUsername)) resultCaption = "❌ یوزرنیم معتبر نیست. آن را به شکل <code>@username</code> ارسال کن.";
          else {
            const members = await env.DB.prepare("SELECT user_id FROM clan_members WHERE clan_id = ? AND user_id != ?").bind(stateClan.id, userId).all();
            let targetId = null;
            for (const member of (members.results || [])) {
              try {
                const response = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/getChatMember?chat_id=${encodeURIComponent(msg.chat.id)}&user_id=${member.user_id}`);
                const data = await response.json();
                const foundUsername = data?.result?.user?.username;
                if (foundUsername && foundUsername.toLowerCase() === wantedUsername) { targetId = member.user_id; break; }
              } catch (_) {}
            }
            if (!targetId) resultCaption = "❌ این یوزرنیم بین اعضای کلن پیدا نشد. مطمئن شو عضو کلن است و یوزرنیمش عمومی است.";
            else {
              const removal = await env.DB.prepare("DELETE FROM clan_members WHERE clan_id = ? AND user_id = ?").bind(stateClan.id, targetId).run();
              resultCaption = removal.meta.changes > 0 ? `✅ عضو <b>@${wantedUsername}</b> از کلن اخراج شد.` : "❌ اخراج عضو انجام نشد.";
            }
          }
        }
        const countNow = await getClanMembersCount(env, stateClan.id);
        const capacityNow = countNow >= 10 ? "🔒 (تکمیل)" : `(${countNow}/10)`;
        const profileCaption = MESSAGES.clanProfile.replace("{name}", stateClan.name).replace("{code}", stateClan.code).replace("{member_count}", countNow + " " + capacityNow).replace("{wins}", stateClan.wins).replace("{losses}", stateClan.losses);
        const backKeyboard = { inline_keyboard: [[{ text: "🔙 بازگشت به پروفایل کلن", callback_data: `clan_top_back_${stateClan.id}` }]] };
        await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/editMessageMedia`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: msg.chat.id, message_id: clanActionState.message_id, media: { type: "photo", media: CLAN_KICK_PHOTO_ID, caption: `${resultCaption}\n\n${profileCaption}`, parse_mode: "HTML" }, reply_markup: backKeyboard }) });
        return new Response("OK");
      }
      if (clanActionState && text.startsWith("/cancel")) {
        await env.DB.prepare("DELETE FROM clan_action_states WHERE user_id = ?").bind(userId).run();
        return new Response("OK");
      }

      if (command === "/start") {
        await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/setMyCommands`, { 
          method: "POST", headers: { "content-type": "application/json" }, 
          body: JSON.stringify({ commands: [
            { command: "start", description: "شروع🏁" },
            { command: "grow", description: "رشد روزانه🌱" },
            { command: "duel", description: "دول بازی⚔️" },
            { command: "myprofile", description: "پروفایل👤" },
            { command: "help", description: "راهنما☎️" },
            { command: "stock", description: "سهام📈" },
            { command: "top", description: "برترین‌ها🏆" },
            { command: "shop", description: "فروشگاه🛍️" },
            { command: "backpack", description: "کوله‌پشتی🎒" },
            { command: "league", description: "لیگ دول‌بازان🪎" },
            { command: "clan", description: "ساخت / اطلاعات کلن🏰" },
          ] }) 
        });
        let user = await getUser(env, userId);
        if (!user) { await createUser(env, userId, username); user = await getUser(env, userId); }
        await ensureBombInventory(env, userId);
        const startPayload = { chat_id: msg.chat.id, photo: START_PHOTO_ID, caption: MESSAGES.start.replace("{size}", (user?.size || 0).toFixed(1)), parse_mode: "HTML", reply_markup: { inline_keyboard: [[{ text: "➕ افزودن به گروه", url: `https://t.me/${env.BOT_USERNAME || "dollbaz_bot"}?startgroup=true`, style: "success" }]] } };
        if (isGroup) startPayload.reply_to_message_id = msg.message_id;
        await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(startPayload) });
      } else if (command === "/help") {
        const keyboard = { inline_keyboard: [[{ text: "◀️", callback_data: `help_slide_0_${userId}`, style: "danger" }, { text: `1/11`, callback_data: "ignore" }, { text: "▶️", callback_data: `help_slide_2_${userId}`, style: "success" }]] };
        const p = { chat_id: msg.chat.id, photo: HELP_MAIN_PHOTO_ID, caption: `☎️ دستور /help\nبه بخش راهنما خوش اومدی، بریم کوتاه و مختصر تمامی آپشن های مهم و کاربردی ربات رو برات توضیح بدم`, parse_mode: "HTML", reply_markup: keyboard };
        if (isGroup) p.reply_to_message_id = msg.message_id;
        await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(p) });
      } else if (command === "/grow") {
        let user = await getUser(env, userId);
        if (!user) { await createUser(env, userId, username); user = await getUser(env, userId); }
        const paralysis = await isParalyzed(env, userId);
        if (paralysis) {
          const remaining = paralysis.paralyzed_until - Date.now();
          const timeStr = `${String(Math.floor(remaining / 3600000)).padStart(2, "0")}:${String(Math.floor((remaining % 3600000) / 60000)).padStart(2, "0")}:${String(Math.floor((remaining % 60000) / 1000)).padStart(2, "0")}`;
          const p = { chat_id: msg.chat.id, text: MESSAGES.paralyzed.replace("{time}", timeStr), parse_mode: "HTML" };
          if (isGroup) p.reply_to_message_id = msg.message_id;
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(p) });
          return new Response("OK");
        }
        const now = Date.now();
        const claimed = await claimDailyGrow(env, userId, now);
        if (claimed) {
          const newSize = (user?.size || 0) + 0.5;
          const newTitle = getTitle(newSize);
          const oldTitle = getTitle(user?.size || 0);
          if (newTitle.title !== oldTitle.title && newTitle.photoId) {
            await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: msg.chat.id, photo: newTitle.photoId, caption: MESSAGES.titleChange.replace("{old_title}", oldTitle.title).replace("{new_title}", newTitle.title), parse_mode: "HTML" }) });
          }
          const p = { chat_id: msg.chat.id, photo: GROW_SUCCESS_PHOTO_ID, caption: MESSAGES.growSuccess.replace("{size}", newSize.toFixed(1)).replace("{time}", "24:00:00"), parse_mode: "HTML" };
          if (isGroup) p.reply_to_message_id = msg.message_id;
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(p) });
        } else {
          const latest = await getUser(env, userId);
          const remaining = Math.max(0, 24 * 3600 * 1000 - (now - (latest?.last_grow || 0)));
          const timeStr = `${String(Math.floor(remaining / 3600000)).padStart(2, "0")}:${String(Math.floor((remaining % 3600000) / 60000)).padStart(2, "0")}:${String(Math.floor((remaining % 60000) / 1000)).padStart(2, "0")}`;
          const p = { chat_id: msg.chat.id, photo: GROW_WAIT_PHOTO_ID, caption: MESSAGES.growAlready.replace("{time}", timeStr), parse_mode: "HTML" };
          if (isGroup) p.reply_to_message_id = msg.message_id;
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(p) });
        }
      } else if (command === "/league") {
        const leagueKeyboard = { inline_keyboard: [
          [{ text: "رولت روسی🔫", callback_data: `league_soon_roulette_${userId}`, style: "primary" }, { text: "رینگ UFC🥊", callback_data: `league_ufc_${userId}`, style: "primary" }],
          [{ text: "سیرک🎪", callback_data: `league_circus_${userId}`, style: "primary" }, { text: "رابین‌دول💰", callback_data: `league_robindoll_${userId}`, style: "success" }],
          [{ text: "سنگ کاغذ قیچی✌🏻", callback_data: `league_soon_rps_${userId}`, style: "primary" }, { text: "بمب🧨", callback_data: `league_bomb_${userId}`, style: "danger" }]
        ] };
        const leaguePayload = { chat_id: msg.chat.id, photo: LEAGUE_MAIN_PHOTO_ID, caption: `<b>به لیگ «دول‌بازان» خوش اومدی.🏵️</b>\n\nمینی‌گیم‌های ( روزانه، ماهانه و هفتگی ) رو میتونی در اینجا به صورت گروهی یا انفرادی انجام بدی و لذت ببری.`, parse_mode: "HTML", reply_markup: leagueKeyboard };
        if (isGroup) leaguePayload.reply_to_message_id = msg.message_id;
        await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(leaguePayload) });
      } else if (command === "/bossfight") {
        const boss = await getBoss(env, msg.chat.id);
        if (!boss || Date.now() > boss.expires_at) {
          if (boss && Date.now() > boss.expires_at) await removeBoss(env, msg.chat.id);
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: msg.chat.id, text: "در حال حاضر باس فایت فعال وجود نداره🍆", reply_to_message_id: msg.message_id }) });
          return new Response("OK");
        }
        const alreadyFought = await env.DB.prepare("SELECT * FROM boss_fighters WHERE user_id = ? AND chat_id = ?").bind(userId, msg.chat.id).first();
        if (alreadyFought) {
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: msg.chat.id, photo: "AgACAgQAAxkBAAIHHmsgD1S90fECup7rRykcP-sSwulqAAJeF2sbDW0BUfDrEQ5yj8sWAQADAgADeQADPQQ", caption: "❌ تو قبلاً با این باس فایت جنگیدی! نمیتونی دو بار بجنگی.", reply_to_message_id: msg.message_id }) });
          return new Response("OK");
        }
        const user = await getUser(env, userId);
        const userSize = user?.size || 0;
        const won = userSize > boss.size;
        const claimedFight = await markBossFighter(env, userId, msg.chat.id, won);
        if (!claimedFight) {
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: msg.chat.id, text: "❌ تو قبلاً با این باس فایت جنگیدی!", reply_to_message_id: msg.message_id }) });
          return new Response("OK");
        }
        if (userSize > boss.size) {
          let rewardText = "";
          if (boss.reward_size > 0) { await addUserSize(env, userId, boss.reward_size); rewardText += `- +${boss.reward_size} سانت\n`; }
          if (boss.reward_condom > 0) { for (let i = 0; i < boss.reward_condom; i++) await addItem(env, userId, "condom"); rewardText += `- ${boss.reward_condom} کاندوم\n`; }
          if (boss.reward_spray > 0) { for (let i = 0; i < boss.reward_spray; i++) await addItem(env, userId, "spray"); rewardText += `- ${boss.reward_spray} اسپری تاخیری\n`; }
          if (boss.reward_ticket > 0) { for (let i = 0; i < boss.reward_ticket; i++) await addItem(env, userId, "ticket"); rewardText += `- ${boss.reward_ticket} تیکت سیرک\n`; }
          if (rewardText === "") rewardText = "هیچی!";
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: msg.chat.id, photo: BOSS_WIN_PHOTO_ID, caption: `🎉 <b>بردی!</b>\n\nسایز تو (${userSize}) از سایز باس (${boss.size}) بیشتر بود.\n\n🎁 <b>جوایز دریافتی:</b>\n${rewardText}`, parse_mode: "HTML", reply_to_message_id: msg.message_id }) });
        } else if (userSize < boss.size) {
          // باخت فقط حق شرکت در همین باس‌فایت را مصرف می‌کند؛ سایز کاربر تغییر نمی‌کند.
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: msg.chat.id, photo: BOSS_LOSE_PHOTO_ID, caption: `💔 <b>باختی!</b>\n\nسایز تو (${userSize}) از سایز باس (${boss.size}) کمتر بود.`, parse_mode: "HTML", reply_to_message_id: msg.message_id }) });
        } else {
          const keyboard = { inline_keyboard: [[{ text: "⚖️ مساوی", callback_data: "boss_tie", style: "primary" }]] };
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: msg.chat.id, text: `⚖️ سایز شما با باس برابر است!`, reply_markup: keyboard, parse_mode: "HTML", reply_to_message_id: msg.message_id }) });
        }
      } else if (command === "/spawnboss" || command === "/spawnboss_to") {
        if (userId.toString() !== env.ADMIN_ID.toString()) return new Response("OK");

        let args;
        let targetChatIds = null;
        if (command === "/spawnboss_to") {
          const sections = text.split("|");
          const targetParts = sections[0].trim().split(/\s+/).slice(1);
          args = sections.length === 2 ? sections[1].trim().split(/\s+/) : [];
          if (sections.length !== 2 || targetParts.length < 1 || targetParts.length > 2 || targetParts.some(id => !/^-?\d+$/.test(id)) || args.length < 8) {
            await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: msg.chat.id, text: `❌ فرمت اشتباه!\n\nفرمت ارسال به گروه مشخص:\n<code>/spawnboss_to [آیدی گروه ۱] [آیدی گروه ۲] | [اسم] [لینک عکس] [سایز] [تعداد روز] [جایزه سایز] [تعداد کاندوم] [تعداد اسپری] [تعداد تیکت]</code>\n\nبرای یک گروه فقط یک آیدی وارد کن.`, parse_mode: "HTML", reply_to_message_id: msg.message_id }) });
            return new Response("OK");
          }
          targetChatIds = targetParts.map(Number);
        } else {
          args = text.split(" ");
          if (args.length < 9) {
            await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: msg.chat.id, text: `❌ فرمت اشتباه!\n\nفرمت: \n<code>/spawnboss [اسم] [لینک عکس] [سایز] [تعداد روز] [جایزه سایز] [تعداد کاندوم] [تعداد اسپری] [تعداد تیکت]</code>`, parse_mode: "HTML", reply_to_message_id: msg.message_id }) });
            return new Response("OK");
          }
        }
        const offset = command === "/spawnboss_to" ? 0 : 1;
        const bossName = args[offset], bossPhoto = args[offset + 1], bossSize = parseFloat(args[offset + 2]), bossDays = parseInt(args[offset + 3]), rewardSize = parseFloat(args[offset + 4]), rewardCondom = parseInt(args[offset + 5]), rewardSpray = parseInt(args[offset + 6]), rewardTicket = parseInt(args[offset + 7]);
        if (isNaN(bossSize) || isNaN(bossDays) || isNaN(rewardSize) || isNaN(rewardCondom) || isNaN(rewardSpray) || isNaN(rewardTicket)) {
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: msg.chat.id, text: "❌ اعداد نامعتبر هستند!", reply_to_message_id: msg.message_id }) });
          return new Response("OK");
        }
        const expiresAt = Date.now() + (bossDays * 24 * 3600 * 1000);
        const groups = targetChatIds
          ? { results: targetChatIds.map(chat_id => ({ chat_id })) }
          : await getAllBotGroups(env);
        let successCount = 0;
        let sentCount = 0;
        const failedGroups = [];
        const activationErrors = [];

        for (const group of (groups.results || [])) {
          try {
            let rewardsText = "🔁هدایای دریافتی:\n";
            if (rewardSize > 0) rewardsText += `- ${rewardSize} سانت هدیه\n`;
            if (rewardCondom > 0) rewardsText += `- ${rewardCondom} کاندوم\n`;
            if (rewardSpray > 0) rewardsText += `- ${rewardSpray} اسپری تاخیری\n`;
            if (rewardTicket > 0) rewardsText += `- ${rewardTicket} تیکت سیرک\n`;
            const caption = `• <b>باس جدید🆕</b>\n\n↩️نام باس : <b>${bossName}</b>\n↪️هلث : <b>+${bossSize}</b>\n\n${rewardsText}\n\n👇 برای جنگیدن دستور /bossfight رو بزن.`;
            const keyboard = { inline_keyboard: [[{ text: "📖 راهنما", callback_data: "boss_help", style: "success" }]] };

            const response = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`, {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                chat_id: group.chat_id,
                photo: bossPhoto,
                caption,
                parse_mode: "HTML",
                reply_markup: keyboard
              })
            });

            const result = await response.json().catch(() => ({}));
            if (!response.ok || !result.ok) {
              failedGroups.push({
                chat_id: group.chat_id,
                reason: result.description || `HTTP ${response.status}`
              });
              continue;
            }

            sentCount++;
            try {
              await spawnBoss(env, group.chat_id, bossName, bossPhoto, bossSize, expiresAt, rewardSize, rewardCondom, rewardSpray, rewardTicket);
              successCount++;
            } catch (error) {
              activationErrors.push({
                chat_id: group.chat_id,
                reason: error?.message || String(error)
              });
            }
          } catch (error) {
            failedGroups.push({
              chat_id: group.chat_id,
              reason: error?.message || String(error)
            });
          }
        }

        let report = `📊 گزارش اجرای باس‌فایت${targetChatIds ? " (گروه‌های انتخابی)" : " (تمام گروه‌ها)"}\n\n✅ پیام ارسال‌شده: ${sentCount} گروه\n✅ باس ثبت‌شده در دیتابیس: ${successCount} گروه\n❌ خطای ارسال پیام: ${failedGroups.length} گروه\n⚠️ ارسال موفق، ثبت ناموفق: ${activationErrors.length} گروه`;

        if (failedGroups.length > 0) {
          report += `\n\n❌ جزئیات خطای ارسال:`;
          for (const item of failedGroups.slice(0, 10)) {
            report += `\n• ${item.chat_id}: ${item.reason}`;
          }
        }

        if (activationErrors.length > 0) {
          report += `\n\n⚠️ جزئیات خطای ثبت:`;
          for (const item of activationErrors.slice(0, 10)) {
            report += `\n• ${item.chat_id}: ${item.reason}`;
          }
        }

        if (failedGroups.length + activationErrors.length > 20) {
          report += `\n\n... فقط ۱۰ مورد اول هر بخش نمایش داده شده است.`;
        }

        await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            chat_id: msg.chat.id,
            text: report,
            reply_to_message_id: msg.message_id
          })
        });
      } else if (command === "/despawnboss") {
        if (userId.toString() !== env.ADMIN_ID.toString()) return new Response("OK");
        await despawnAllBosses(env);
        await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: msg.chat.id, text: "✅ تمام باس‌فایت‌ها با موفقیت از دیتابیس حذف شدند.", reply_to_message_id: msg.message_id }) });
      } else if (command === "/stock") {
        const existing = await getStockInvestment(env, userId);
        if (!existing) {
          const keyboard = { inline_keyboard: [[{ text: "◀️", callback_data: `stock_company_0_${userId}`, style: "danger" }, { text: "1/3", callback_data: "ignore" }, { text: "▶️", callback_data: `stock_company_2_${userId}`, style: "success" }], [{ text: "🛒 خرید سهام", callback_data: `stock_buy_start_1_${userId}`, style: "success" }]] };
          const p = { chat_id: msg.chat.id, photo: STOCK_COMPANIES[1].photo, caption: STOCK_COMPANIES[1].caption, parse_mode: "HTML", reply_markup: keyboard };
          if (isGroup) p.reply_to_message_id = msg.message_id;
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(p) });
          return new Response("OK");
        }
        if (existing.current_value <= 0) {
          const amountButtons = [];
          for (let i = 0; i < STOCK_INVEST_OPTIONS.length; i += 3) amountButtons.push(STOCK_INVEST_OPTIONS.slice(i, i + 3).map(v => ({ text: `${v} سانت`, callback_data: `stock_invest_${v}_${userId}`, style: "primary" })));
          await setStockState(env, userId, "choosing_amount", existing.company_id, existing.employee_id);
          const user = await getUser(env, userId);
          const emp = STOCK_EMPLOYEES[existing.employee_id];
          const p = { chat_id: msg.chat.id, photo: emp.photo, caption: `🏢 <b>${STOCK_COMPANIES[existing.company_id].name}</b>\n\n👤 کارمند: ${existing.employee_id}\n📏 سایز فعلی شما: ${(user?.size || 0).toFixed(1)} سانت\n\n💰 <b>سرمایه‌گذاری خود را انتخاب کنید:</b>\n\n⚠️ مبلغ انتخابی از سایز شما کم شده و به عنوان سهام سرمایه‌گذاری می‌شود.`, parse_mode: "HTML", reply_markup: { inline_keyboard: amountButtons } };
          if (isGroup) p.reply_to_message_id = msg.message_id;
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(p) });
          return new Response("OK");
        }
        const elapsed = Date.now() - (existing.last_check || 0);
        if (elapsed < 24 * 3600 * 1000) {
          const remaining = 24 * 3600 * 1000 - elapsed;
          const emp = STOCK_EMPLOYEES[existing.employee_id];
          const p = { chat_id: msg.chat.id, photo: emp.photo, caption: `⏳ <b>هنوز زود است!</b>\n\n🕐 زمان باقی‌مونده تا چک بعدی: <b>${Math.floor(remaining / 3600000)} ساعت و ${Math.floor((remaining % 3600000) / 60000)} دقیقه</b>\n\n📊 سهام فعلی شما: ${Math.round(existing.current_value)} سانت`, parse_mode: "HTML" };
          if (isGroup) p.reply_to_message_id = msg.message_id;
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(p) });
          return new Response("OK");
        }
        const change = calcStockChange(existing.current_value, existing.invested);
        const checked = await updateStockValue(env, userId, change.newValue, existing.last_check || 0);
        if (!checked) {
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: msg.chat.id, text: "⏳ بررسی سهام شما همین الان انجام شده؛ برای جلوگیری از محاسبه‌ی تکراری، دوباره ثبت نشد.", reply_to_message_id: msg.message_id }) });
          return new Response("OK");
        }
        const emp = STOCK_EMPLOYEES[existing.employee_id];
        const userLinkStr = `<a href="tg://user?id=${userId}">${msg.from.first_name || username}</a>`;
        const captionText = change.increase ? `سلام ${userLinkStr} تو این مدتی که نبودین سخت مشغول کار بودم و خوشبختانه سهام حدود +${change.delta} افزایش کرد` : `سلام ${userLinkStr} تو این مدتی که نبودین سخت مشغول کار بودم ولی متاسفانه سهام حدود -${change.delta} ریزش کرد`;
        const p = { chat_id: msg.chat.id, photo: emp.photo, caption: `${captionText}\n\n📊 <b>سهام فعلی:</b> ${change.newValue} سانت`, parse_mode: "HTML", reply_markup: { inline_keyboard: [[{ text: "💳 برداشت", callback_data: `stock_withdraw_${userId}`, style: "success" }], [{ text: "🔄 ادامه سهام", callback_data: `stock_continue_${userId}`, style: "primary" }]] } };
        if (isGroup) p.reply_to_message_id = msg.message_id;
        await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(p) });
      } else if (command === "/duel") {
        if (!isGroup) { await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: msg.chat.id, text: "⚔️ دول‌بازی فقط در گروه انجام میشه!" }) }); return new Response("OK"); }
        let user = await getUser(env, userId);
        if (!user) { await createUser(env, userId, username); user = await getUser(env, userId); }
        if (await isParalyzed(env, userId)) { await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: msg.chat.id, text: MESSAGES.paralyzed, parse_mode: "HTML", reply_to_message_id: msg.message_id }) }); return new Response("OK"); }
        const now = Date.now();
        if (now - (user.duel_window_start || 0) >= DUEL_WINDOW_MS) { await resetDuelWindow(env, userId); user.duel_count = 0; user.duel_window_start = now; }
        if ((user.duel_count || 0) >= 5) { await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: msg.chat.id, text: "⏳ سهمیه دوئل امروزت تموم شده!", reply_to_message_id: msg.message_id }) }); return new Response("OK"); }
        if (await getPendingRequest(env, userId)) { await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: msg.chat.id, text: "⏳ یه درخواست دول‌بازی فعال داری!", reply_to_message_id: msg.message_id }) }); return new Response("OK"); }
        const rawArgs = text.split(" ");
        const args = [rawArgs[0].split("@")[0]];
        if (rawArgs.length > 1) args.push(rawArgs[1]);
        if (args.length === 1) {
          if (!msg.reply_to_message) { await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: msg.chat.id, text: MESSAGES.duelMustReply, reply_to_message_id: msg.message_id }) }); return new Response("OK"); }
          const targetId = msg.reply_to_message.from.id;
          if (targetId === userId || msg.reply_to_message.from.is_bot) { await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: msg.chat.id, text: "❌ نمیتونی با این کاربر دوئل کنی!", reply_to_message_id: msg.message_id }) }); return new Response("OK"); }
          const keyboard = { inline_keyboard: [[{ text: "کاساخاراکی💪🏻", callback_data: `duel_mode_kasa_${targetId}_${userId}`, style: "success" }, { text: "توافقی🤝🏻", callback_data: `duel_mode_agreed_${targetId}_${userId}`, style: "primary" }]] };
          const p = { chat_id: msg.chat.id, photo: DUEL_MODE_PHOTO_ID, caption: MESSAGES.duelChooseMode, reply_markup: keyboard, parse_mode: "HTML" };
          if (isGroup) p.reply_to_message_id = msg.message_id;
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(p) });
          return new Response("OK");
        }
        if (!/^\d+(\.\d+)?$/.test(args[1]) || parseFloat(args[1]) <= 0) { await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: msg.chat.id, text: MESSAGES.duelInvalidSize, reply_to_message_id: msg.message_id }) }); return new Response("OK"); }
        const amount = parseFloat(args[1]);
        if (!msg.reply_to_message) { await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: msg.chat.id, text: MESSAGES.duelMustReply, reply_to_message_id: msg.message_id }) }); return new Response("OK"); }
        const replyFrom = msg.reply_to_message.from;
        if (!replyFrom || replyFrom.is_bot || replyFrom.id === userId) { await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: msg.chat.id, text: "❌ نمیتونی با این پیام دوئل کنی!", reply_to_message_id: msg.message_id }) }); return new Response("OK"); }
        if (amount > (user.size || 0)) { await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: msg.chat.id, text: `${amount} سانت نداری کسگم، الکی وقتمونو نگیر.`, reply_to_message_id: msg.message_id }) }); return new Response("OK"); }
        if (!(await getUser(env, replyFrom.id))) await createUser(env, replyFrom.id, replyFrom.username || replyFrom.first_name || "user");
        if (await isParalyzed(env, replyFrom.id)) { await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: msg.chat.id, text: MESSAGES.opponentParalyzed, reply_to_message_id: msg.message_id }) }); return new Response("OK"); }
        const requestId = await createDuelRequest(env, userId, replyFrom.id, msg.chat.id, 'agreed', amount);
        const keyboard = { inline_keyboard: [[{ text: "آره", callback_data: `duel_agreed_accept_${requestId}_${replyFrom.id}`, style: "success" }, { text: "نه", callback_data: `duel_agreed_reject_${requestId}_${replyFrom.id}`, style: "danger" }]] };
        const p = { chat_id: msg.chat.id, photo: DUEL_AGREED_PHOTO_ID, caption: `ظاهرا ${userLink(userId, msg.from.first_name || username)} میخاد باهات یه دوئل توافق ببنده!\n\n- سایز پیشنهادیش : ${amount}\nدرخواستشو قبول میکنی کَسَگم ؟`, reply_markup: keyboard, parse_mode: "HTML" };
        if (isGroup) p.reply_to_message_id = msg.message_id;
        await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(p) });
      } else if (command === "/backpack") {
        const items = await getUserItems(env, userId);
        let textMsg = "🎒 <b>کوله‌پشتی تو</b>\n\n";
        if (items.length === 0) textMsg += "📦 خالیه!\n\n💎 برای خرید آیتم به /shop برو.";
        else {
          textMsg += "📦 <b>آیتم‌های موجود:</b>\n\n";
          let total = 0;
          for (const item of items) {
            let emoji = "", name = "";
            if (item.item_type === "condom") { emoji = "🎈"; name = "کاندوم"; }
            else if (item.item_type === "condom_active") { emoji = "🛡️"; name = "کاندوم فعال"; }
            else if (item.item_type === "spray") { emoji = "🫟"; name = "اسپری تاخیری"; }
            else if (item.item_type === "ticket") { emoji = "🎟️"; name = "تیکت سیرک"; }
            textMsg += `${emoji} ${name}: ${item.count} عدد\n`;
            total += item.count;
          }
          textMsg += `\n📊 مجموع: ${total} آیتم`;
        }
        const p = { chat_id: msg.chat.id, photo: BACKPACK_PHOTO_ID, caption: textMsg, parse_mode: "HTML", reply_markup: { inline_keyboard: [[{ text: "کاندوم🎈", callback_data: `item_info_condom_${userId}`, style: "primary" }, { text: "تاخیری🫟", callback_data: `item_info_spray_${userId}`, style: "primary" }, { text: "تیکت🎟️", callback_data: `item_info_ticket_${userId}`, style: "primary" }], [{ text: "بمب💣", callback_data: `item_info_bomb_${userId}`, style: "success" }, { text: "تاخیری جنگی🧪", callback_data: `item_info_war_spray_${userId}`, style: "success" }, { text: "سپر🛡️", callback_data: `item_info_shield_${userId}`, style: "success" }]] } };
        if (isGroup) p.reply_to_message_id = msg.message_id;
        await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(p) });
      } else if (command === "/usecondom") {
        const activeCondom = await getItem(env, userId, "condom_active");
        if (activeCondom) {
          const p = { chat_id: msg.chat.id, text: "🎈 کاندومت از قبل فعاله و برای اولین باخت بعدی در دوئل مصرف میشه.", parse_mode: "HTML" };
          if (isGroup) p.reply_to_message_id = msg.message_id;
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(p) });
          return new Response("OK");
        }
        const condom = await getItem(env, userId, "condom");
        if (!condom) { const p = { chat_id: msg.chat.id, text: MESSAGES.noCondom }; if (isGroup) p.reply_to_message_id = msg.message_id; await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(p) }); return new Response("OK"); }
        await useItem(env, condom.id);
        await addItem(env, userId, "condom_active");
        const p = { chat_id: msg.chat.id, photo: CONDOM_PHOTO_ID, caption: "🎈 <b>کاندوم با موفقیت فعال شد!</b>\n\nدر اولین دوئلی که بازنده بشی، سایزت حفظ میشه و کاندوم مصرف میشه.\n\n⚠️ این محافظت فقط برای یک بار فعاله.", parse_mode: "HTML" };
        if (isGroup) p.reply_to_message_id = msg.message_id;
        await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(p) });
      } else if (command === "/usespray") {
        if (!isGroup) return new Response("OK");
        const spray = await getItem(env, userId, "spray");
        if (!spray) { await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: msg.chat.id, text: MESSAGES.noSpray, reply_to_message_id: msg.message_id }) }); return new Response("OK"); }
        if (!msg.reply_to_message) { await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: msg.chat.id, text: "❌ روی پیام حریف ریپلای کن و بزن /usespray", reply_to_message_id: msg.message_id }) }); return new Response("OK"); }
        if (msg.reply_to_message.from.id === userId) { await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: msg.chat.id, text: "😅 نمیتونی روی خودت اسپری استفاده کنی!", reply_to_message_id: msg.message_id }) }); return new Response("OK"); }
        await paralyzeUser(env, msg.reply_to_message.from.id, userId);
        await useItem(env, spray.id);
        const p = { chat_id: msg.chat.id, photo: SPRAY_PHOTO_ID, caption: MESSAGES.sprayActivatedGroup.replace("{opponent}", msg.reply_to_message.from.username || "user"), parse_mode: "HTML" };
        if (isGroup) p.reply_to_message_id = msg.message_id;
        await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(p) });
      } else if (command === "/myprofile") {
        const user = await getUser(env, userId) || { size: 0, last_grow: 0, duel_count: 0 };
        if (!(await getUser(env, userId))) await createUser(env, userId, username);
        const title = getTitle(user.size || 0).title;
        const remaining = 24 * 3600 * 1000 - (Date.now() - (user.last_grow || 0));
        const timeStr = `${String(Math.floor(remaining / 3600000)).padStart(2, "0")}:${String(Math.floor((remaining % 3600000) / 60000)).padStart(2, "0")}:${String(Math.floor((remaining % 60000) / 1000)).padStart(2, "0")}`;
        const p = { chat_id: msg.chat.id, photo: PROFILE_PHOTO_ID, caption: MESSAGES.profile.replace("{size}", (user.size || 0).toFixed(1)).replace("{title}", title).replace("{duel_count}", user.duel_count || 0).replace("{time}", timeStr), parse_mode: "HTML", reply_markup: { inline_keyboard: [[{ text: "🏅 مشاهده لقب", callback_data: `next_title_${userId}`, style: "success" }]] } };
        if (isGroup) p.reply_to_message_id = msg.message_id;
        await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(p) });
      } else if (command === "/top") {
        const users = await getAllUsers(env);
        const medals = ["🥇", "🥈", "🥉", "4️⃣", "5️⃣", "6️⃣", "7️⃣", "8️⃣", "9️⃣", "🔟"];
        let textMsg = "👑 برترین‌های هفته:\n";
        users.results.forEach((user, index) => { textMsg += `${medals[index] || `${index + 1}.`} ${user.username} - ${getTitle(user.size).title}\n`; });
        const p = { chat_id: msg.chat.id, photo: TOP_PHOTO_ID, caption: textMsg, reply_markup: { inline_keyboard: [[{ text: "🏆 برترین‌های گروه", callback_data: `group_top_${userId}`, style: "success" }]] }, parse_mode: "HTML" };
        if (isGroup) p.reply_to_message_id = msg.message_id;
        await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(p) });
      } else if (command === "/shop") {
        const p = { chat_id: msg.chat.id, photo: CONDOM_PHOTO_ID, caption: `🎈 <b>کاندوم</b>\n\nبا دستور /usecondom فعالش کن؛ در اولین باخت دوئل سایزت حفظ میشه و کاندوم یک‌بار مصرف میشه.\n\n◀️ دستور فعالسازی : <code>/usecondom</code>`, reply_markup: { inline_keyboard: [[{ text: "👤 ارتباط با ادمین", url: "tg://user?id=6928024160", style: "primary" }], [{ text: "◀️", callback_data: `shop_slide_0_${userId}`, style: "danger" }, { text: "1/3", callback_data: "ignore" }, { text: "▶️", callback_data: `shop_slide_2_${userId}`, style: "success" }]] }, parse_mode: "HTML" };
        if (isGroup) p.reply_to_message_id = msg.message_id;
        await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(p) });
      } else if (command === "/bomb") {
        if (!isGroup) return new Response("OK");
        await registerUserToGroup(env, userId, msg.chat.id);
        await env.DB.prepare("CREATE TABLE IF NOT EXISTS group_bombs (id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER NOT NULL, bomber_id INTEGER NOT NULL, bomber_name TEXT, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'active', defuser_id INTEGER, safe_wire TEXT)").run();
        const activeBomb = await getActiveBomb(env, msg.chat.id);
        if (activeBomb) { await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: msg.chat.id, text: "❌ در این گروه از قبل یک بمب فعال وجود داره.", reply_to_message_id: msg.message_id }) }); return new Response("OK"); }
        const inv = await ensureBombInventory(env, userId);
        if (!inv || inv.bombs < 1) { await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: msg.chat.id, photo: BOMB_PHOTO_ID, caption: "<b>❌ بمب نداری! برای دریافت بمب به /shop مراجعه کن.</b>", parse_mode: "HTML", reply_to_message_id: msg.message_id }) }); return new Response("OK"); }
        const bombClaim = await env.DB.prepare("UPDATE bomb_inventory SET bombs = bombs - 1 WHERE user_id = ? AND bombs > 0").bind(userId).run();
        if (!bombClaim.meta?.changes) { await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: msg.chat.id, text: "❌ موجودی بمب کافی نیست.", reply_to_message_id: msg.message_id }) }); return new Response("OK"); }
        const now = Date.now();
        let insert;
        try {
          insert = await env.DB.prepare("INSERT INTO group_bombs (chat_id,bomber_id,bomber_name,created_at,expires_at,status) SELECT ?,?,?,?,?, 'active' WHERE NOT EXISTS (SELECT 1 FROM group_bombs WHERE chat_id = ? AND status IN ('active','attempting'))").bind(msg.chat.id,userId,msg.from.first_name || msg.from.username || String(userId),now,now+24*3600*1000,msg.chat.id).run();
        } catch (e) {
          await env.DB.prepare("UPDATE bomb_inventory SET bombs = bombs + 1 WHERE user_id = ?").bind(userId).run();
          // A concurrent /bomb request may win the unique active-bomb index.
          if (String(e?.message || e).toLowerCase().includes("unique")) {
            await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: msg.chat.id, text: "❌ در این گروه از قبل یک بمب فعال وجود داره.", reply_to_message_id: msg.message_id }) });
            return new Response("OK");
          }
          throw e;
        }
        if (!insert.meta?.changes) { await env.DB.prepare("UPDATE bomb_inventory SET bombs = bombs + 1 WHERE user_id = ?").bind(userId).run(); await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: msg.chat.id, text: "❌ در این گروه از قبل یک بمب فعال وجود داره.", reply_to_message_id: msg.message_id }) }); return new Response("OK"); }
        const bombId = insert.meta.last_row_id;
        const keyboard = { inline_keyboard: [[{ text: "اطلاعات بمب✳️", callback_data: `bomb_info_${bombId}`, style: "success" }, { text: "خنثی❗️", callback_data: `bomb_defuse_${bombId}`, style: "danger" }]] };
        await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: msg.chat.id, photo: BOMB_PHOTO_ID, caption: `<b>🚨 یک بمب در گروه فعال شد!\n\n👤 بمب‌گذار: ${msg.from.first_name || userId}\n\n⏳ زمان باقی‌مانده: ۲۴ ساعت\n\n✂️ فقط یک نفر فرصت داره بمب رو خنثی کنه!\n\n⚠️ انتخاب سیم اشتباه باعث انفجار می‌شه.</b>`, parse_mode: "HTML", reply_markup: keyboard, reply_to_message_id: msg.message_id }) });
      } else if (command === "/givebomb") {
        if (userId.toString() !== env.ADMIN_ID.toString()) return new Response("OK");
        const args = text.trim().split(/\s+/); const targetId = Number(args[1]); const bombs = Number(args[2] || 0); const cutters = Number(args[3] || 0);
        if (!Number.isSafeInteger(targetId) || targetId <= 0 || !Number.isSafeInteger(bombs) || bombs < 0 || !Number.isSafeInteger(cutters) || cutters < 0) { await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: msg.chat.id, text: "فرمت: /givebomb user_id bomb_count cutter_count", reply_to_message_id: msg.message_id }) }); return new Response("OK"); }
        const inv = await ensureBombInventory(env, targetId);
        await env.DB.prepare("UPDATE bomb_inventory SET bombs = bombs + ?, cutters = cutters + ? WHERE user_id = ?").bind(bombs,cutters,targetId).run();
        await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: msg.chat.id, text: `✅ ${bombs} بمب و ${cutters} سیم‌چین به کاربر ${targetId} اضافه شد.`, reply_to_message_id: msg.message_id }) });
      } else if (command === "/robin") {
        if (!isGroup) return new Response("OK");
        if (!msg.reply_to_message || !msg.reply_to_message.from) {
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: msg.chat.id, text: "<b>❌ روی پیام کاربر موردنظر ریپلای کن و دستور /robin رو بفرست.</b>", parse_mode: "HTML", reply_to_message_id: msg.message_id }) });
          return new Response("OK");
        }
        const target = msg.reply_to_message.from;
        const targetId = target.id;
        if (target.is_bot || targetId === userId) {
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: msg.chat.id, text: "<b>❌ نمی‌تونی روی خودت یا ربات رابین‌دول بزنی!</b>", parse_mode: "HTML", reply_to_message_id: msg.message_id }) });
          return new Response("OK");
        }
        const thief = await getUser(env, userId);
        const victim = await getUser(env, targetId);
        if (!thief || !victim) {
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: msg.chat.id, text: "<b>❌ اطلاعات یکی از کاربران در دیتابیس پیدا نشد.</b>", parse_mode:

          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              chat_id: msg.chat.id,
              text: "❌ اطلاعات یکی از کاربران در دیتابیس پیدا نشد.",
              parse_mode: "HTML",
              reply_to_message_id: msg.message_id
            })
          });
          return new Response("OK");
        }

        // ادامه منطق /robin در نسخه ZIP موجود نبود؛ برای جلوگیری از تغییر
        // ناخواسته موجودی کاربران، اجرای این دستور موقتاً متوقف می‌شود.
        await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            chat_id: msg.chat.id,
            text: "⚠️ دستور رابین‌دول در حال حاضر موقتاً غیرفعال است.",
            reply_to_message_id: msg.message_id
          })
        });
      }

      return new Response("OK");
    } catch (error) {
      console.error("Webhook error:", error);
      return new Response("Internal Server Error", { status: 500 });
    }
  }
};
