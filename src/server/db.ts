import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const dataDir = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'royallife.db');
export const db = new DatabaseSync(dbPath);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      is_suspended INTEGER NOT NULL DEFAULT 0,
      suspended_reason TEXT,
      coins INTEGER NOT NULL DEFAULT 1500,
      xp INTEGER NOT NULL DEFAULT 0,
      level INTEGER NOT NULL DEFAULT 1,
      login_streak INTEGER NOT NULL DEFAULT 0,
      last_daily_claim TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS profiles (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      display_name TEXT NOT NULL,
      avatar_url TEXT NOT NULL,
      avatar_frame TEXT NOT NULL DEFAULT 'obsidian',
      bio TEXT NOT NULL DEFAULT '',
      badges_json TEXT NOT NULL DEFAULT '["Pioneer"]',
      voice_status TEXT NOT NULL DEFAULT 'Ready to talk',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rooms (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'Chill & Talk',
      owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      is_private INTEGER NOT NULL DEFAULT 0,
      password_hash TEXT,
      background_key TEXT NOT NULL DEFAULT 'throne',
      seat_count INTEGER NOT NULL DEFAULT 8,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS room_members (
      room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL DEFAULT 'member',
      seat_index INTEGER,
      is_muted INTEGER NOT NULL DEFAULT 0,
      mic_requested INTEGER NOT NULL DEFAULT 0,
      joined_at TEXT NOT NULL,
      PRIMARY KEY (room_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      channel_type TEXT NOT NULL,
      channel_id TEXT NOT NULL,
      sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      recipient_id TEXT,
      content TEXT NOT NULL,
      message_type TEXT NOT NULL DEFAULT 'text',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_messages_channel ON messages(channel_type, channel_id, created_at);

    CREATE TABLE IF NOT EXISTS friends (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      friend_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL,
      UNIQUE(user_id, friend_id)
    );

    CREATE TABLE IF NOT EXISTS follows (
      follower_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      following_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      PRIMARY KEY (follower_id, following_id)
    );

    CREATE TABLE IF NOT EXISTS blocks (
      blocker_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      blocked_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      PRIMARY KEY (blocker_id, blocked_id)
    );

    CREATE TABLE IF NOT EXISTS gifts (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      price INTEGER NOT NULL,
      category TEXT NOT NULL,
      animation_type TEXT NOT NULL,
      icon_key TEXT NOT NULL,
      image_url TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS gift_transactions (
      id TEXT PRIMARY KEY,
      gift_id TEXT NOT NULL REFERENCES gifts(id) ON DELETE CASCADE,
      sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      recipient_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      room_id TEXT,
      battle_id TEXT,
      quantity INTEGER NOT NULL DEFAULT 1,
      total_coins INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS gift_inventory (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      gift_id TEXT NOT NULL REFERENCES gifts(id) ON DELETE CASCADE,
      quantity INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, gift_id)
    );

    CREATE TABLE IF NOT EXISTS coin_transactions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      amount INTEGER NOT NULL,
      type TEXT NOT NULL,
      description TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS games (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL,
      min_players INTEGER NOT NULL,
      max_players INTEGER NOT NULL,
      reward_coins INTEGER NOT NULL,
      is_enabled INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS game_results (
      id TEXT PRIMARY KEY,
      game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
      room_id TEXT,
      players_json TEXT NOT NULL,
      winner_id TEXT,
      scores_json TEXT NOT NULL,
      duration_sec INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pk_battles (
      id TEXT PRIMARY KEY,
      room_id TEXT,
      title TEXT NOT NULL,
      challenger_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      opponent_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      challenger_score INTEGER NOT NULL DEFAULT 0,
      opponent_score INTEGER NOT NULL DEFAULT 0,
      duration_sec INTEGER NOT NULL DEFAULT 90,
      status TEXT NOT NULL DEFAULT 'pending',
      winner_id TEXT,
      started_at TEXT,
      ended_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      link_tab TEXT,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      resolved_by TEXT,
      resolution_note TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS announcements (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      created_by TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL,
      action TEXT NOT NULL,
      target TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_missions (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      mission_key TEXT NOT NULL,
      date_key TEXT NOT NULL,
      progress INTEGER NOT NULL DEFAULT 0,
      target INTEGER NOT NULL,
      claimed INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, mission_key, date_key)
    );

    CREATE TABLE IF NOT EXISTS user_achievements (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      achievement_key TEXT NOT NULL,
      unlocked_at TEXT NOT NULL,
      PRIMARY KEY (user_id, achievement_key)
    );

    CREATE TABLE IF NOT EXISTS shop_items (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      type TEXT NOT NULL,
      price INTEGER NOT NULL,
      asset_key TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_purchases (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      item_id TEXT NOT NULL REFERENCES shop_items(id) ON DELETE CASCADE,
      purchased_at TEXT NOT NULL,
      PRIMARY KEY (user_id, item_id)
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  // Ensure image_url column exists on pre-existing databases
  const giftCols = db.prepare('PRAGMA table_info(gifts)').all() as { name: string }[];
  if (!giftCols.some((c) => c.name === 'image_url')) {
    db.exec("ALTER TABLE gifts ADD COLUMN image_url TEXT NOT NULL DEFAULT ''");
  }

  seedSystemCatalogs();
}

function seedSystemCatalogs() {
  // Deactivate legacy non-animal gift IDs safely without breaking historical foreign keys
  db.prepare(
    "UPDATE gifts SET is_active = 0 WHERE id IN ('gift_rose', 'gift_mic', 'gift_gem', 'gift_sword', 'gift_crown')"
  ).run();

  const upsertAnimalGift = db.prepare(
    `INSERT INTO gifts (id, name, description, price, category, animation_type, icon_key, image_url, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       description = excluded.description,
       price = excluded.price,
       category = excluded.category,
       animation_type = excluded.animation_type,
       icon_key = excluded.icon_key,
       image_url = excluded.image_url,
       is_active = 1`
  );

  const animalGifts = [
    [
      'gift_swan',
      'Velvet Swan',
      '3D crystal pearl & amethyst swan gracefully gliding across the stage.',
      25,
      'classic',
      'float',
      'swan',
      '/src/assets/images/gift_3d_swan_1796745255115.jpg',
    ],
    [
      'gift_owl',
      'Astral Owl',
      '3D midnight sapphire & silver owl perched on a royal amethyst prism.',
      75,
      'classic',
      'burst',
      'owl',
      '/src/assets/images/gift_3d_owl_1796745253522.jpg',
    ],
    [
      'gift_peacock',
      'Amethyst Peacock',
      '3D iridescent violet & gold peacock fanning jeweled tail feathers.',
      150,
      'royal',
      'burst',
      'peacock',
      '/src/assets/images/gift_3d_peacock_1796745255430.jpg',
    ],
    [
      'gift_eagle',
      'Sovereign Eagle',
      '3D brushed gold & obsidian golden eagle soaring for PK champions.',
      300,
      'battle',
      'comet',
      'eagle',
      '/src/assets/images/gift_3d_eagle_1796745255401.jpg',
    ],
    [
      'gift_lion',
      'Imperial Lion',
      '3D crowned obsidian & gold royal lion symbolizing unmatched prestige.',
      650,
      'luxury',
      'crown',
      'lion',
      '/src/assets/images/gift_3d_lion_1796745256352.jpg',
    ],
    [
      'gift_phoenix',
      'Royal Phoenix',
      '3D mythical amethyst & molten gold phoenix rising across the hall.',
      1200,
      'luxury',
      'comet',
      'phoenix',
      '/src/assets/images/gift_3d_phoenix_1796745255189.jpg',
    ],
  ];

  for (const g of animalGifts) {
    upsertAnimalGift.run(...g);
  }

  const upsertGame = db.prepare(
    `INSERT INTO games (id, name, description, category, min_players, max_players, reward_coins, is_enabled)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       description = excluded.description,
       category = excluded.category,
       min_players = excluded.min_players,
       max_players = excluded.max_players,
       reward_coins = excluded.reward_coins`
  );
  const games = [
    ['astra', 'ASTRA Grid', 'Cosmic 5x5 star-grid capture and tactical territory duel.', 'Strategy', 1, 4, 180],
    ['chess', 'Royal Chess', 'Full legal chess with clocks, algebraic history, and live play.', 'Board', 1, 2, 220],
    ['royal_cards', 'Crown Card Duel', '3-round tactical card battle against players or the Royal Dealer.', 'Card', 1, 4, 190],
    ['royal_dice', 'Crown Dice Roll', 'High-stakes obsidian dice arena with lucky 7/11 & doubles bonuses.', 'Dice', 1, 6, 160],
    ['lucky_catch', 'Lucky Catch', 'High-tempo falling star & relic catcher with live leaderboard.', 'Arcade', 1, 8, 150],
    ['mic_grab', 'Mic Grab', 'Voice-stage speed reflex challenge to claim the golden mic.', 'Party', 1, 8, 160],
    ['memory_vault', 'Rune Memory', '4x4 royal rune matching puzzle race with streak combos.', 'Puzzle', 1, 4, 170],
    ['word_blitz', 'Royal Quiz Blitz', 'Rapid-fire 5-round trivia duel where speed & accuracy win.', 'Trivia', 1, 8, 175],
  ];
  for (const g of games) {
    upsertGame.run(...g);
  }

  const shopCount = (db.prepare('SELECT COUNT(*) as c FROM shop_items').get() as { c: number }).c;
  if (shopCount === 0) {
    const insertShop = db.prepare(
      'INSERT INTO shop_items (id, name, description, type, price, asset_key) VALUES (?, ?, ?, ?, ?, ?)'
    );
    const items = [
      ['frame_amethyst', 'Amethyst Halo Frame', 'Deep violet metallic ring around your avatar.', 'frame', 400, 'amethyst'],
      ['frame_gold', 'Sovereign Gold Frame', 'Imperial brushed gold crest border.', 'frame', 900, 'gold'],
      ['frame_astral', 'Astral Eclipse Frame', 'Midnight prism aura for top-tier players.', 'frame', 1500, 'astral'],
      ['badge_strategist', 'Grand Strategist Badge', 'Display tactical mastery on your profile.', 'badge', 500, 'Strategist'],
      ['badge_maestro', 'Voice Maestro Badge', 'Recognized host of Royal Life voice lounges.', 'badge', 600, 'Voice Maestro'],
      ['theme_aurora', 'Starlight Terrace Theme', 'Unlock the nocturnal rooftop backdrop for your rooms.', 'room_theme', 750, 'aurora'],
    ];
    for (const item of items) {
      insertShop.run(...item);
    }
  }

  // System host user strictly used as structural owner for the 2 initial empty public halls (never marked online)
  const systemUser = db.prepare('SELECT id FROM users WHERE id = ?').get('RL-SYSTEM');
  if (!systemUser) {
    const now = new Date().toISOString();
    const unreachableHash = `disabled:${crypto.randomBytes(16).toString('hex')}`;
    db.prepare(
      `INSERT INTO users (id, username, email, password_hash, role, coins, xp, level, created_at)
       VALUES ('RL-SYSTEM', 'royallife_host', 'host@royallife.local', ?, 'system', 0, 0, 99, ?)`
    ).run(unreachableHash, now);
    db.prepare(
      `INSERT INTO profiles (user_id, display_name, avatar_url, avatar_frame, bio, badges_json, voice_status, updated_at)
       VALUES ('RL-SYSTEM', 'Royal Life', '', 'gold', 'Official Royal Life Lounge Concierge', '["Official"]', 'Open 24/7', ?)`
    ).run(now);
  }

  const roomCount = (db.prepare('SELECT COUNT(*) as c FROM rooms').get() as { c: number }).c;
  if (roomCount === 0) {
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO rooms (id, title, description, category, owner_id, is_private, background_key, seat_count, is_active, created_at)
       VALUES (?, ?, ?, ?, 'RL-SYSTEM', 0, ?, 8, 1, ?)`
    ).run('room-imperial-hall', 'Imperial Velvet Hall', 'Open flagship voice lounge for music, conversation, and PK challenges.', 'Chill & Talk', 'throne', now);

    db.prepare(
      `INSERT INTO rooms (id, title, description, category, owner_id, is_private, background_key, seat_count, is_active, created_at)
       VALUES (?, ?, ?, ?, 'RL-SYSTEM', 0, ?, 8, 1, ?)`
    ).run('room-astra-arena', 'Starlight Strategy Lounge', 'Squad up for ASTRA, Royal Chess, and Mic Grab tournaments.', 'Gaming', 'aurora', now);
  }

  const annCount = (db.prepare('SELECT COUNT(*) as c FROM announcements').get() as { c: number }).c;
  if (annCount === 0) {
    db.prepare(
      `INSERT INTO announcements (id, title, content, created_by, is_active, created_at)
       VALUES (?, ?, ?, 'RL-SYSTEM', 1, ?)`
    ).run(
      'ann-welcome',
      'Welcome to Royal Life',
      'Claim your daily login coins, join a live WebRTC voice room, or challenge players in ASTRA, Chess, Lucky Catch, and Mic Grab.',
      new Date().toISOString()
    );
  }
}

export function uid(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

export function generateUserCode(): string {
  const num = Math.floor(100000 + crypto.randomInt(899999));
  return `RL-${num}`;
}

export function recordActivity(actorId: string, action: string, target: string, details = '') {
  try {
    db.prepare(
      'INSERT INTO activity_logs (id, actor_id, action, target, details, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(uid('act'), actorId, action, target, details, new Date().toISOString());
  } catch {
    // non-fatal
  }
}

export function addCoins(userId: string, amount: number, type: string, description: string) {
  const now = new Date().toISOString();
  db.prepare('UPDATE users SET coins = MAX(0, coins + ?) WHERE id = ?').run(amount, userId);
  db.prepare(
    'INSERT INTO coin_transactions (id, user_id, amount, type, description, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(uid('coin'), userId, amount, type, description, now);
}

export function addXp(userId: string, xpGain: number) {
  const row = db.prepare('SELECT xp, level FROM users WHERE id = ?').get(userId) as { xp: number; level: number } | undefined;
  if (!row) return;
  const newXp = row.xp + xpGain;
  const newLevel = Math.max(1, Math.floor(Math.sqrt(newXp / 100)) + 1);
  db.prepare('UPDATE users SET xp = ?, level = ? WHERE id = ?').run(newXp, newLevel, userId);
}

export function createNotification(userId: string, type: string, title: string, body: string, linkTab?: string) {
  db.prepare(
    'INSERT INTO notifications (id, user_id, type, title, body, link_tab, is_read, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)'
  ).run(uid('notif'), userId, type, title, body, linkTab ?? null, new Date().toISOString());
}

export function incrementMissionProgress(userId: string, missionKey: string, target: number, delta = 1) {
  const dateKey = new Date().toISOString().slice(0, 10);
  const existing = db
    .prepare('SELECT progress, target, claimed FROM user_missions WHERE user_id = ? AND mission_key = ? AND date_key = ?')
    .get(userId, missionKey, dateKey) as { progress: number; target: number; claimed: number } | undefined;
  if (!existing) {
    db.prepare(
      'INSERT INTO user_missions (user_id, mission_key, date_key, progress, target, claimed) VALUES (?, ?, ?, ?, ?, 0)'
    ).run(userId, missionKey, dateKey, Math.min(target, delta), target);
  } else if (!existing.claimed) {
    db.prepare(
      'UPDATE user_missions SET progress = MIN(target, progress + ?) WHERE user_id = ? AND mission_key = ? AND date_key = ?'
    ).run(delta, userId, missionKey, dateKey);
  }
}

export function unlockAchievement(userId: string, achievementKey: string, rewardCoins: number, title: string) {
  const existing = db
    .prepare('SELECT 1 FROM user_achievements WHERE user_id = ? AND achievement_key = ?')
    .get(userId, achievementKey);
  if (!existing) {
    db.prepare(
      'INSERT INTO user_achievements (user_id, achievement_key, unlocked_at) VALUES (?, ?, ?)'
    ).run(userId, achievementKey, new Date().toISOString());
    addCoins(userId, rewardCoins, 'mission', `Achievement unlocked: ${title}`);
    createNotification(userId, 'achievement', 'Achievement Unlocked', `Earned ${rewardCoins} coins for ${title}`, 'rewards');
  }
}
