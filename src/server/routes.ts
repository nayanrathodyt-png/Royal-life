import { Router } from 'express';
import {
  db,
  uid,
  generateUserCode,
  addCoins,
  addXp,
  createNotification,
  incrementMissionProgress,
  unlockAchievement,
  recordActivity,
} from './db.ts';
import { ANIMAL_GIFT_MEDIA } from '../shared/types.ts';
import {
  hashPassword,
  verifyPassword,
  signToken,
  getPublicUserById,
  requireAuth,
  optionalAuth,
  requireAdmin,
  getAdminClaimStatus,
  verifyAdminPasscode,
  type AuthedRequest,
} from './auth.ts';
import {
  getOnlineUserIds,
  buildRoomDetail,
  listPublicMatches,
  getIO,
  emitToUser,
} from './realtime.ts';

export const apiRouter = Router();

const DAILY_MISSIONS = [
  { key: 'join_room', title: 'Voice Sanctuary', description: 'Join any live voice room today', rewardCoins: 80, rewardXp: 40, target: 1 },
  { key: 'send_chat', title: 'Social Spark', description: 'Send 3 messages in rooms or chats', rewardCoins: 100, rewardXp: 50, target: 3 },
  { key: 'send_gift', title: 'Royal Patron', description: 'Send a virtual gift to another player', rewardCoins: 150, rewardXp: 75, target: 1 },
  { key: 'play_game', title: 'Arena Contender', description: 'Complete 2 multiplayer mini-games', rewardCoins: 180, rewardXp: 90, target: 2 },
];

const ACHIEVEMENTS = [
  { key: 'first_gift', title: 'Generous Noble', description: 'Send your first virtual gift', rewardCoins: 150 },
  { key: 'first_room', title: 'Lounge Architect', description: 'Create your own voice room', rewardCoins: 200 },
  { key: 'pk_challenger', title: 'Duelist', description: 'Initiate a PK Battle challenge', rewardCoins: 200 },
  { key: 'streak_3', title: 'Loyal Sovereign', description: 'Reach a 3-day login streak', rewardCoins: 300 },
];

function isSafeImageUrl(url: string): boolean {
  if (!url) return true;
  if (url.startsWith('/src/assets/')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

// =========================
// AUTH ROUTES
// =========================
apiRouter.post('/auth/register', (req, res) => {
  const { username, email, password, displayName } = req.body ?? {};
  const cleanUser = String(username || '').trim().replace(/[^a-zA-Z0-9_]/g, '').slice(0, 24);
  const cleanEmail = String(email || '').trim().toLowerCase();
  const rawPass = String(password || '');
  const cleanDisplay = String(displayName || cleanUser).trim().slice(0, 32);

  if (cleanUser.length < 3) {
    return res.status(400).json({ error: 'Username must be at least 3 alphanumeric characters.' });
  }
  if (!cleanEmail.includes('@') || cleanEmail.length < 5) {
    return res.status(400).json({ error: 'Please provide a valid email address.' });
  }
  if (rawPass.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }

  const existing = db
    .prepare('SELECT id FROM users WHERE username = ? OR email = ?')
    .get(cleanUser, cleanEmail);
  if (existing) {
    return res.status(409).json({ error: 'Username or email is already registered.' });
  }

  let userId = generateUserCode();
  while (db.prepare('SELECT 1 FROM users WHERE id = ?').get(userId)) {
    userId = generateUserCode();
  }

  const humanCount = (db.prepare("SELECT COUNT(*) as c FROM users WHERE role != 'system'").get() as { c: number }).c;
  const assignedRole = humanCount === 0 ? 'admin' : 'user';
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO users (id, username, email, password_hash, role, coins, xp, level, login_streak, created_at)
     VALUES (?, ?, ?, ?, ?, 1500, 50, 1, 1, ?)`
  ).run(userId, cleanUser, cleanEmail, hashPassword(rawPass), assignedRole, now);

  db.prepare(
    `INSERT INTO profiles (user_id, display_name, avatar_url, avatar_frame, bio, badges_json, voice_status, updated_at)
     VALUES (?, ?, '', 'obsidian', 'New Royal Life challenger.', '["Pioneer"]', 'Ready to play', ?)`
  ).run(userId, cleanDisplay || cleanUser, now);

  db.prepare(
    'INSERT INTO coin_transactions (id, user_id, amount, type, description, created_at) VALUES (?, ?, 1500, ?, ?, ?)'
  ).run(uid('coin'), userId, 'welcome_bonus', 'Welcome to Royal Life bonus', now);

  createNotification(
    userId,
    'welcome',
    'Welcome to Royal Life',
    'You received 1,500 Royal Coins to explore voice rooms, gifts, and games.',
    'rewards'
  );
  recordActivity(userId, 'register', userId, `${cleanUser} joined Royal Life`);

  const token = signToken(userId, assignedRole);
  const user = getPublicUserById(userId, getOnlineUserIds(), true);
  res.status(201).json({ token, user });
});

apiRouter.post('/auth/login', (req, res) => {
  const { identifier, password } = req.body ?? {};
  const cleanId = String(identifier || '').trim();
  const rawPass = String(password || '');

  if (!cleanId || !rawPass) {
    return res.status(400).json({ error: 'Username/email and password are required.' });
  }

  const row = db
    .prepare("SELECT id, password_hash, role, is_suspended, suspended_reason FROM users WHERE (username = ? OR email = ?) AND role != 'system'")
    .get(cleanId, cleanId.toLowerCase()) as
    | { id: string; password_hash: string; role: 'user' | 'moderator' | 'admin'; is_suspended: number; suspended_reason: string | null }
    | undefined;

  if (!row || !verifyPassword(rawPass, row.password_hash)) {
    return res.status(401).json({ error: 'Invalid credentials.' });
  }
  if (row.is_suspended) {
    return res.status(403).json({ error: `Account suspended: ${row.suspended_reason || 'Contact support'}` });
  }

  const token = signToken(row.id, row.role);
  const user = getPublicUserById(row.id, getOnlineUserIds(), true);
  recordActivity(row.id, 'login', row.id, 'Signed in');
  res.json({ token, user });
});

apiRouter.get('/auth/me', requireAuth, (req: AuthedRequest, res) => {
  const fresh = getPublicUserById(req.authUser!.id, getOnlineUserIds(), true);
  res.json({ user: fresh });
});

// =========================
// HOME DASHBOARD & PRESENCE
// =========================
apiRouter.get('/home', optionalAuth, (req: AuthedRequest, res) => {
  const onlineIds = getOnlineUserIds();
  const onlineUsers = Array.from(onlineIds)
    .map((id) => getPublicUserById(id, onlineIds))
    .filter((u): u is NonNullable<typeof u> => u !== null);

  const roomRows = db
    .prepare(
      `SELECT r.*, p.display_name as owner_name, p.avatar_url as owner_avatar
       FROM rooms r
       JOIN profiles p ON p.user_id = r.owner_id
       WHERE r.is_active = 1
       ORDER BY r.created_at DESC`
    )
    .all() as any[];

  const rooms = roomRows.map((r) => {
    const detail = buildRoomDetail(r.id);
    return {
      id: r.id,
      title: r.title,
      description: r.description,
      category: r.category,
      ownerId: r.owner_id,
      ownerName: r.owner_name,
      ownerAvatar: r.owner_avatar,
      isPrivate: Boolean(r.is_private),
      hasPassword: Boolean(r.password_hash),
      backgroundKey: r.background_key,
      seatCount: r.seat_count,
      isActive: Boolean(r.is_active),
      onlineCount: detail?.onlineCount ?? 0,
      speakersCount: detail?.speakersCount ?? 0,
      createdAt: r.created_at,
    };
  });

  const games = db
    .prepare('SELECT id, name, description, category, min_players as minPlayers, max_players as maxPlayers, reward_coins as rewardCoins, is_enabled as isEnabled FROM games WHERE is_enabled = 1')
    .all()
    .map((g: any) => ({ ...g, isEnabled: Boolean(g.isEnabled) }));

  const announcements = db
    .prepare('SELECT id, title, content, created_by as createdBy, is_active as isActive, created_at as createdAt FROM announcements WHERE is_active = 1 ORDER BY created_at DESC LIMIT 5')
    .all()
    .map((a: any) => ({ ...a, isActive: Boolean(a.isActive) }));

  const recentActivities = db
    .prepare(
      `SELECT a.id, a.actor_id as actorId, COALESCE(p.display_name, a.actor_id) as actorName, a.action, a.target, a.details, a.created_at as createdAt
       FROM activity_logs a
       LEFT JOIN profiles p ON p.user_id = a.actor_id
       ORDER BY a.created_at DESC
       LIMIT 12`
    )
    .all();

  const recentGifts = db
    .prepare(
      `SELECT gt.id, gt.gift_id as giftId, g.name as giftName, g.icon_key as iconKey, g.image_url as imageUrl, g.animation_type as animationType,
              gt.sender_id as senderId, ps.display_name as senderName, ps.avatar_url as senderAvatar,
              gt.recipient_id as recipientId, pr.display_name as recipientName,
              gt.room_id as roomId, gt.battle_id as battleId, gt.quantity, gt.total_coins as totalCoins, gt.created_at as createdAt
       FROM gift_transactions gt
       JOIN gifts g ON g.id = gt.gift_id
       JOIN profiles ps ON ps.user_id = gt.sender_id
       JOIN profiles pr ON pr.user_id = gt.recipient_id
       ORDER BY gt.created_at DESC
       LIMIT 8`
    )
    .all();

  const topPlayerRow = db
    .prepare(
      `SELECT u.id, p.display_name as displayName, u.level, u.xp
       FROM users u
       JOIN profiles p ON p.user_id = u.id
       WHERE u.role != 'system' AND u.is_suspended = 0
       ORDER BY u.xp DESC, u.level DESC
       LIMIT 1`
    )
    .get() as { id: string; displayName: string; level: number; xp: number } | undefined;

  let pendingFriendRequests = 0;
  let readyTasksCount = 0;
  if (req.authUser) {
    pendingFriendRequests = (
      db
        .prepare("SELECT COUNT(*) as c FROM friends WHERE friend_id = ? AND status = 'pending'")
        .get(req.authUser.id) as { c: number }
    ).c;

    const today = new Date().toISOString().slice(0, 10);
    const userDaily = db.prepare('SELECT last_daily_claim FROM users WHERE id = ?').get(req.authUser.id) as
      | { last_daily_claim: string | null }
      | undefined;
    if (userDaily && userDaily.last_daily_claim !== today) readyTasksCount += 1;
    const readyMissions = (
      db
        .prepare(
          'SELECT COUNT(*) as c FROM user_missions WHERE user_id = ? AND date_key = ? AND progress >= target AND claimed = 0'
        )
        .get(req.authUser.id, today) as { c: number }
    ).c;
    readyTasksCount += readyMissions;
  }

  res.json({
    onlineUsers,
    rooms,
    games,
    announcements,
    recentActivities,
    recentGifts,
    liveMatches: listPublicMatches(),
    hubMeta: {
      topPlayerName: topPlayerRow?.displayName || null,
      topPlayerLevel: topPlayerRow?.level || null,
      pendingFriendRequests,
      readyTasksCount,
      shopItemsCount: (db.prepare('SELECT COUNT(*) as c FROM shop_items').get() as { c: number }).c,
    },
  });
});

// =========================
// RANKINGS & LEADERBOARDS
// =========================
apiRouter.get('/rankings', optionalAuth, (_req, res) => {
  const onlineIds = getOnlineUserIds();

  const mapRows = (rows: any[], metricLabel: string) =>
    rows.map((r, idx) => ({
      rank: idx + 1,
      userId: r.id,
      username: r.username,
      displayName: r.displayName,
      avatarUrl: r.avatarUrl,
      avatarFrame: r.avatarFrame,
      level: r.level,
      xp: r.xp,
      coins: r.coins,
      metricValue: Number(r.metricValue || 0),
      metricLabel,
      isOnline: onlineIds.has(r.id),
    }));

  const topPlayersRaw = db
    .prepare(
      `SELECT u.id, u.username, p.display_name as displayName, p.avatar_url as avatarUrl, p.avatar_frame as avatarFrame,
              u.level, u.xp, u.coins, u.xp as metricValue
       FROM users u
       JOIN profiles p ON p.user_id = u.id
       WHERE u.role != 'system' AND u.is_suspended = 0
       ORDER BY u.xp DESC, u.level DESC
       LIMIT 25`
    )
    .all();

  const topGiftersRaw = db
    .prepare(
      `SELECT u.id, u.username, p.display_name as displayName, p.avatar_url as avatarUrl, p.avatar_frame as avatarFrame,
              u.level, u.xp, u.coins, COALESCE(SUM(gt.total_coins), 0) as metricValue
       FROM users u
       JOIN profiles p ON p.user_id = u.id
       LEFT JOIN gift_transactions gt ON gt.sender_id = u.id
       WHERE u.role != 'system' AND u.is_suspended = 0
       GROUP BY u.id
       ORDER BY metricValue DESC, u.xp DESC
       LIMIT 25`
    )
    .all();

  const topWinnersRaw = db
    .prepare(
      `SELECT u.id, u.username, p.display_name as displayName, p.avatar_url as avatarUrl, p.avatar_frame as avatarFrame,
              u.level, u.xp, u.coins, COUNT(gr.id) as metricValue
       FROM users u
       JOIN profiles p ON p.user_id = u.id
       LEFT JOIN game_results gr ON gr.winner_id = u.id
       WHERE u.role != 'system' AND u.is_suspended = 0
       GROUP BY u.id
       ORDER BY metricValue DESC, u.xp DESC
       LIMIT 25`
    )
    .all();

  const topWealthRaw = db
    .prepare(
      `SELECT u.id, u.username, p.display_name as displayName, p.avatar_url as avatarUrl, p.avatar_frame as avatarFrame,
              u.level, u.xp, u.coins, u.coins as metricValue
       FROM users u
       JOIN profiles p ON p.user_id = u.id
       WHERE u.role != 'system' AND u.is_suspended = 0
       ORDER BY u.coins DESC, u.xp DESC
       LIMIT 25`
    )
    .all();

  res.json({
    topPlayers: mapRows(topPlayersRaw, 'XP'),
    topGifters: mapRows(topGiftersRaw, 'Coins Gifted'),
    topWinners: mapRows(topWinnersRaw, 'Game Wins'),
    topWealth: mapRows(topWealthRaw, 'Royal Coins'),
  });
});

// =========================
// USERS & PROFILES
// =========================
apiRouter.get('/users/search', optionalAuth, (req, res) => {
  const q = String(req.query.q || '').trim();
  const onlineIds = getOnlineUserIds();
  const rows = (
    q
      ? db
          .prepare(
            `SELECT u.id FROM users u
             JOIN profiles p ON p.user_id = u.id
             WHERE u.role != 'system' AND u.is_suspended = 0
               AND (u.username LIKE ? OR p.display_name LIKE ? OR u.id LIKE ?)
             LIMIT 25`
          )
          .all(`%${q}%`, `%${q}%`, `%${q}%`)
      : db
          .prepare("SELECT id FROM users WHERE role != 'system' AND is_suspended = 0 ORDER BY created_at DESC LIMIT 25")
          .all()
  ) as { id: string }[];

  const users = rows
    .map((r) => getPublicUserById(r.id, onlineIds))
    .filter((u): u is NonNullable<typeof u> => u !== null);

  res.json({ users });
});

apiRouter.get('/users/:id', optionalAuth, (req: AuthedRequest, res) => {
  const targetId = String(req.params.id);
  const onlineIds = getOnlineUserIds();
  const profile = getPublicUserById(targetId, onlineIds, req.authUser?.id === targetId);
  if (!profile) return res.status(404).json({ error: 'User not found' });

  const giftCollection = db
    .prepare(
      `SELECT g.id, g.name, g.icon_key as iconKey, g.image_url as imageUrl, g.price, gi.quantity
       FROM gift_inventory gi
       JOIN gifts g ON g.id = gi.gift_id
       WHERE gi.user_id = ? AND gi.quantity > 0`
    )
    .all(targetId);

  let isFollowing = false;
  let isBlocked = false;
  let friendStatus: string | null = null;

  if (req.authUser) {
    isFollowing = Boolean(
      db.prepare('SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?').get(req.authUser.id, targetId)
    );
    isBlocked = Boolean(
      db.prepare('SELECT 1 FROM blocks WHERE blocker_id = ? AND blocked_id = ?').get(req.authUser.id, targetId)
    );
    const f = db
      .prepare(
        'SELECT status FROM friends WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)'
      )
      .get(req.authUser.id, targetId, targetId, req.authUser.id) as { status: string } | undefined;
    friendStatus = f?.status ?? null;
  }

  res.json({ profile, giftCollection, isFollowing, isBlocked, friendStatus });
});

apiRouter.patch('/profile', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const { displayName, bio, avatarUrl, avatarFrame, voiceStatus } = req.body ?? {};
  const cleanName = String(displayName ?? req.authUser!.displayName).trim().slice(0, 32);
  const cleanBio = String(bio ?? req.authUser!.bio).trim().slice(0, 240);
  const cleanAvatar = String(avatarUrl ?? req.authUser!.avatarUrl).trim().slice(0, 300);
  const cleanStatus = String(voiceStatus ?? req.authUser!.voiceStatus).trim().slice(0, 60);
  let cleanFrame = String(avatarFrame ?? req.authUser!.avatarFrame).trim();

  if (!isSafeImageUrl(cleanAvatar)) {
    return res.status(400).json({ error: 'Avatar URL must use http or https.' });
  }

  if (cleanFrame !== 'obsidian') {
    const owned = db
      .prepare(
        `SELECT 1 FROM user_purchases up
         JOIN shop_items si ON si.id = up.item_id
         WHERE up.user_id = ? AND si.type = 'frame' AND si.asset_key = ?`
      )
      .get(userId, cleanFrame);
    if (!owned) cleanFrame = req.authUser!.avatarFrame;
  }

  db.prepare(
    'UPDATE profiles SET display_name = ?, bio = ?, avatar_url = ?, avatar_frame = ?, voice_status = ?, updated_at = ? WHERE user_id = ?'
  ).run(cleanName || req.authUser!.username, cleanBio, cleanAvatar, cleanFrame, cleanStatus, new Date().toISOString(), userId);

  const user = getPublicUserById(userId, getOnlineUserIds(), true);
  res.json({ user });
});

// =========================
// VOICE ROOMS
// =========================
apiRouter.get('/rooms', optionalAuth, (_req, res) => {
  const rows = db
    .prepare(
      `SELECT r.*, p.display_name as owner_name, p.avatar_url as owner_avatar
       FROM rooms r
       JOIN profiles p ON p.user_id = r.owner_id
       WHERE r.is_active = 1
       ORDER BY r.created_at DESC`
    )
    .all() as any[];

  const rooms = rows.map((r) => {
    const detail = buildRoomDetail(r.id);
    return {
      id: r.id,
      title: r.title,
      description: r.description,
      category: r.category,
      ownerId: r.owner_id,
      ownerName: r.owner_name,
      ownerAvatar: r.owner_avatar,
      isPrivate: Boolean(r.is_private),
      hasPassword: Boolean(r.password_hash),
      backgroundKey: r.background_key,
      seatCount: r.seat_count,
      isActive: Boolean(r.is_active),
      onlineCount: detail?.onlineCount ?? 0,
      speakersCount: detail?.speakersCount ?? 0,
      createdAt: r.created_at,
    };
  });

  res.json({ rooms });
});

apiRouter.post('/rooms', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const { title, description, category, isPrivate, password, backgroundKey, seatCount } = req.body ?? {};
  const cleanTitle = String(title || '').trim().slice(0, 60);
  if (cleanTitle.length < 2) {
    return res.status(400).json({ error: 'Room title must be at least 2 characters.' });
  }
  const cleanDesc = String(description || '').trim().slice(0, 200);
  const cleanCat = String(category || 'Chill & Talk').trim().slice(0, 32);
  const priv = Boolean(isPrivate);
  const rawPass = String(password || '').trim();
  const seats = Math.min(12, Math.max(4, Number(seatCount) || 8));
  const bg = String(backgroundKey || 'throne');

  const roomId = uid('room');
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO rooms (id, title, description, category, owner_id, is_private, password_hash, background_key, seat_count, is_active, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
  ).run(roomId, cleanTitle, cleanDesc, cleanCat, userId, priv ? 1 : 0, rawPass ? hashPassword(rawPass) : null, bg, seats, now);

  db.prepare(
    'INSERT INTO room_members (room_id, user_id, role, seat_index, is_muted, mic_requested, joined_at) VALUES (?, ?, ?, 0, 0, 0, ?)'
  ).run(roomId, userId, 'owner', now);

  unlockAchievement(userId, 'first_room', 200, 'Lounge Architect');
  recordActivity(userId, 'create_room', roomId, cleanTitle);
  getIO()?.emit('rooms:list:dirty');

  const detail = buildRoomDetail(roomId);
  res.status(201).json({ room: detail });
});

apiRouter.post('/rooms/:id/join', requireAuth, (req: AuthedRequest, res) => {
  const roomId = String(req.params.id);
  const { password } = req.body ?? {};
  const room = db.prepare('SELECT * FROM rooms WHERE id = ? AND is_active = 1').get(roomId) as any;
  if (!room) return res.status(404).json({ error: 'Voice room not found or closed.' });

  if (room.is_private && room.password_hash && room.owner_id !== req.authUser!.id && req.authUser!.role !== 'admin') {
    if (!password || !verifyPassword(String(password), room.password_hash)) {
      return res.status(403).json({ error: 'Incorrect room password.' });
    }
  }

  const existing = db
    .prepare('SELECT 1 FROM room_members WHERE room_id = ? AND user_id = ?')
    .get(roomId, req.authUser!.id);
  if (!existing) {
    const role = room.owner_id === req.authUser!.id ? 'owner' : 'member';
    db.prepare(
      'INSERT INTO room_members (room_id, user_id, role, seat_index, is_muted, mic_requested, joined_at) VALUES (?, ?, ?, NULL, 0, 0, ?)'
    ).run(roomId, req.authUser!.id, role, new Date().toISOString());
  }

  const detail = buildRoomDetail(roomId);
  res.json({ room: detail });
});

apiRouter.get('/rooms/:id/messages', requireAuth, (req, res) => {
  const roomId = String(req.params.id);
  const rows = db
    .prepare(
      `SELECT m.id, m.channel_type as channelType, m.channel_id as channelId, m.sender_id as senderId,
              p.display_name as senderName, p.avatar_url as senderAvatar, u.level as senderLevel,
              m.recipient_id as recipientId, m.content, m.message_type as messageType, m.created_at as createdAt
       FROM messages m
       JOIN users u ON u.id = m.sender_id
       JOIN profiles p ON p.user_id = m.sender_id
       WHERE m.channel_type = 'room' AND m.channel_id = ?
       ORDER BY m.created_at DESC
       LIMIT 60`
    )
    .all(roomId)
    .reverse();
  res.json({ messages: rows });
});

// =========================
// GIFTS & INVENTORY
// =========================
apiRouter.get('/gifts', optionalAuth, (req: AuthedRequest, res) => {
  const catalog = db
    .prepare('SELECT id, name, description, price, category, animation_type as animationType, icon_key as iconKey, image_url as imageUrl, is_active as isActive FROM gifts WHERE is_active = 1 ORDER BY price ASC')
    .all()
    .map((g: any) => ({ ...g, isActive: Boolean(g.isActive) }));

  const history = db
    .prepare(
      `SELECT gt.id, gt.gift_id as giftId, g.name as giftName, g.icon_key as iconKey, g.image_url as imageUrl, g.animation_type as animationType,
              gt.sender_id as senderId, ps.display_name as senderName, ps.avatar_url as senderAvatar,
              gt.recipient_id as recipientId, pr.display_name as recipientName,
              gt.room_id as roomId, gt.battle_id as battleId, gt.quantity, gt.total_coins as totalCoins, gt.created_at as createdAt
       FROM gift_transactions gt
       JOIN gifts g ON g.id = gt.gift_id
       JOIN profiles ps ON ps.user_id = gt.sender_id
       JOIN profiles pr ON pr.user_id = gt.recipient_id
       ORDER BY gt.created_at DESC
       LIMIT 30`
    )
    .all();

  let inventory: any[] = [];
  if (req.authUser) {
    inventory = db
      .prepare(
        `SELECT g.id, g.name, g.icon_key as iconKey, g.image_url as imageUrl, g.price, gi.quantity
         FROM gift_inventory gi
         JOIN gifts g ON g.id = gi.gift_id
         WHERE gi.user_id = ? AND gi.quantity > 0`
      )
      .all(req.authUser.id);
  }

  res.json({ catalog, history, inventory });
});

apiRouter.post('/gifts/send', requireAuth, (req: AuthedRequest, res) => {
  const senderId = req.authUser!.id;
  const { giftId, recipientId, roomId, battleId, quantity } = req.body ?? {};
  const qty = Math.max(1, Math.min(99, Number(quantity) || 1));

  if (!giftId || !recipientId) {
    return res.status(400).json({ error: 'Gift and recipient are required.' });
  }
  if (recipientId === senderId) {
    return res.status(400).json({ error: 'You cannot send gifts to yourself.' });
  }

  const gift = db.prepare('SELECT * FROM gifts WHERE id = ? AND is_active = 1').get(String(giftId)) as any;
  if (!gift) return res.status(404).json({ error: 'Gift not found.' });

  const recipient = getPublicUserById(String(recipientId));
  if (!recipient) return res.status(404).json({ error: 'Recipient not found.' });

  const totalCoins = gift.price * qty;
  const senderRow = db.prepare('SELECT coins FROM users WHERE id = ?').get(senderId) as { coins: number };
  if (senderRow.coins < totalCoins) {
    return res.status(400).json({ error: `Not enough Royal Coins. Need ${totalCoins}, have ${senderRow.coins}.` });
  }

  const now = new Date().toISOString();
  addCoins(senderId, -totalCoins, 'gift_sent', `Sent ${qty}x ${gift.name} to ${recipient.displayName}`);
  const creatorGain = Math.max(1, Math.round(totalCoins * 0.7));
  addCoins(recipient.id, creatorGain, 'gift_received', `Received ${qty}x ${gift.name} from ${req.authUser!.displayName}`);
  addXp(senderId, Math.round(totalCoins * 0.2));
  addXp(recipient.id, Math.round(totalCoins * 0.15));

  db.prepare(
    `INSERT INTO gift_inventory (user_id, gift_id, quantity) VALUES (?, ?, ?)
     ON CONFLICT(user_id, gift_id) DO UPDATE SET quantity = quantity + excluded.quantity`
  ).run(recipient.id, gift.id, qty);

  const txId = uid('gtx');
  db.prepare(
    `INSERT INTO gift_transactions (id, gift_id, sender_id, recipient_id, room_id, battle_id, quantity, total_coins, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(txId, gift.id, senderId, recipient.id, roomId ?? null, battleId ?? null, qty, totalCoins, now);

  incrementMissionProgress(senderId, 'send_gift', 1, 1);
  unlockAchievement(senderId, 'first_gift', 150, 'Generous Noble');
  createNotification(
    recipient.id,
    'gift',
    'Gift Received',
    `${req.authUser!.displayName} sent you ${qty}x ${gift.name} (+${creatorGain} coins)`,
    roomId ? 'rooms' : 'profile'
  );
  recordActivity(senderId, 'send_gift', recipient.id, `${qty}x ${gift.name}`);

  const eventPayload = {
    id: txId,
    giftId: gift.id,
    giftName: gift.name,
    iconKey: gift.icon_key,
    imageUrl: gift.image_url,
    animationType: gift.animation_type,
    senderId,
    senderName: req.authUser!.displayName,
    senderAvatar: req.authUser!.avatarUrl,
    recipientId: recipient.id,
    recipientName: recipient.displayName,
    roomId: roomId ?? null,
    battleId: battleId ?? null,
    quantity: qty,
    totalCoins,
    createdAt: now,
  };

  const io = getIO();
  if (roomId && io) {
    const msgId = uid('msg');
    const content = `sent ${qty}x ${gift.name} to ${recipient.displayName}`;
    db.prepare(
      'INSERT INTO messages (id, channel_type, channel_id, sender_id, recipient_id, content, message_type, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(msgId, 'room', String(roomId), senderId, recipient.id, content, 'gift', now);
    io.to(`room:${roomId}`).emit('chat:message', {
      id: msgId,
      channelType: 'room',
      channelId: String(roomId),
      senderId,
      senderName: req.authUser!.displayName,
      senderAvatar: req.authUser!.avatarUrl,
      senderLevel: req.authUser!.level,
      recipientId: recipient.id,
      content,
      messageType: 'gift',
      createdAt: now,
    });
    io.to(`room:${roomId}`).emit('gift:received', eventPayload);
  } else if (io) {
    emitToUser(recipient.id, 'gift:received', eventPayload);
    emitToUser(senderId, 'gift:received', eventPayload);
  }

  // Update PK battle score if battleId provided OR recipient is in an active PK battle
  const battle = battleId
    ? (db.prepare("SELECT * FROM pk_battles WHERE id = ? AND status = 'active'").get(String(battleId)) as any)
    : (db
        .prepare("SELECT * FROM pk_battles WHERE (challenger_id = ? OR opponent_id = ?) AND status = 'active' LIMIT 1")
        .get(recipient.id, recipient.id) as any);

  if (battle) {
    if (battle.challenger_id === recipient.id) {
      db.prepare('UPDATE pk_battles SET challenger_score = challenger_score + ? WHERE id = ?').run(totalCoins, battle.id);
    } else if (battle.opponent_id === recipient.id) {
      db.prepare('UPDATE pk_battles SET opponent_score = opponent_score + ? WHERE id = ?').run(totalCoins, battle.id);
    }
    const updatedBattle = db
      .prepare(
        `SELECT b.id, b.room_id as roomId, b.title, b.challenger_id as challengerId, pc.display_name as challengerName, pc.avatar_url as challengerAvatar,
                b.opponent_id as opponentId, po.display_name as opponentName, po.avatar_url as opponentAvatar,
                b.challenger_score as challengerScore, b.opponent_score as opponentScore, b.duration_sec as durationSec,
                b.status, b.winner_id as winnerId, b.started_at as startedAt, b.ended_at as endedAt, b.created_at as createdAt
         FROM pk_battles b
         JOIN profiles pc ON pc.user_id = b.challenger_id
         JOIN profiles po ON po.user_id = b.opponent_id
         WHERE b.id = ?`
      )
      .get(battle.id);
    io?.emit('pk:updated', updatedBattle);
  }

  const updatedUser = getPublicUserById(senderId, getOnlineUserIds(), true);
  res.json({ transaction: eventPayload, user: updatedUser });
});

// =========================
// PK BATTLES
// =========================
apiRouter.get('/pk', optionalAuth, (_req, res) => {
  const battles = db
    .prepare(
      `SELECT b.id, b.room_id as roomId, b.title, b.challenger_id as challengerId, pc.display_name as challengerName, pc.avatar_url as challengerAvatar,
              b.opponent_id as opponentId, po.display_name as opponentName, po.avatar_url as opponentAvatar,
              b.challenger_score as challengerScore, b.opponent_score as opponentScore, b.duration_sec as durationSec,
              b.status, b.winner_id as winnerId, b.started_at as startedAt, b.ended_at as endedAt, b.created_at as createdAt
       FROM pk_battles b
       JOIN profiles pc ON pc.user_id = b.challenger_id
       JOIN profiles po ON po.user_id = b.opponent_id
       ORDER BY b.created_at DESC
       LIMIT 30`
    )
    .all();
  res.json({ battles });
});

apiRouter.post('/pk/create', requireAuth, (req: AuthedRequest, res) => {
  const challengerId = req.authUser!.id;
  const { opponentId, title, durationSec, roomId } = req.body ?? {};
  if (!opponentId || opponentId === challengerId) {
    return res.status(400).json({ error: 'Select a valid opponent for the PK battle.' });
  }
  const opponent = getPublicUserById(String(opponentId));
  if (!opponent) return res.status(404).json({ error: 'Opponent not found.' });

  const id = uid('pk');
  const cleanTitle = String(title || `${req.authUser!.displayName} vs ${opponent.displayName}`).trim().slice(0, 64);
  const dur = Math.min(300, Math.max(30, Number(durationSec) || 90));
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO pk_battles (id, room_id, title, challenger_id, opponent_id, duration_sec, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`
  ).run(id, roomId ?? null, cleanTitle, challengerId, opponent.id, dur, now);

  unlockAchievement(challengerId, 'pk_challenger', 200, 'Duelist');
  createNotification(opponent.id, 'pk', 'PK Battle Challenge', `${req.authUser!.displayName} challenged you to "${cleanTitle}"`, 'pk');
  emitToUser(opponent.id, 'notifications:dirty', {});

  const battle = db
    .prepare(
      `SELECT b.id, b.room_id as roomId, b.title, b.challenger_id as challengerId, pc.display_name as challengerName, pc.avatar_url as challengerAvatar,
              b.opponent_id as opponentId, po.display_name as opponentName, po.avatar_url as opponentAvatar,
              b.challenger_score as challengerScore, b.opponent_score as opponentScore, b.duration_sec as durationSec,
              b.status, b.winner_id as winnerId, b.started_at as startedAt, b.ended_at as endedAt, b.created_at as createdAt
       FROM pk_battles b
       JOIN profiles pc ON pc.user_id = b.challenger_id
       JOIN profiles po ON po.user_id = b.opponent_id
       WHERE b.id = ?`
    )
    .get(id);

  getIO()?.emit('pk:created', battle);
  res.status(201).json({ battle });
});

apiRouter.post('/pk/:id/respond', requireAuth, (req: AuthedRequest, res) => {
  const id = String(req.params.id);
  const { accept } = req.body ?? {};
  const battle = db.prepare('SELECT * FROM pk_battles WHERE id = ?').get(id) as any;
  if (!battle) return res.status(404).json({ error: 'PK Battle not found.' });
  if (battle.opponent_id !== req.authUser!.id && battle.challenger_id !== req.authUser!.id) {
    return res.status(403).json({ error: 'Only battle participants can update this challenge.' });
  }
  if (battle.status !== 'pending') {
    return res.status(400).json({ error: 'Battle is no longer pending.' });
  }

  if (accept) {
    if (battle.opponent_id !== req.authUser!.id) {
      return res.status(403).json({ error: 'Waiting for the challenged opponent to accept.' });
    }
    const startedAt = new Date().toISOString();
    db.prepare("UPDATE pk_battles SET status = 'active', started_at = ? WHERE id = ?").run(startedAt, id);
  } else {
    db.prepare("UPDATE pk_battles SET status = 'cancelled' WHERE id = ?").run(id);
  }

  const updated = db
    .prepare(
      `SELECT b.id, b.room_id as roomId, b.title, b.challenger_id as challengerId, pc.display_name as challengerName, pc.avatar_url as challengerAvatar,
              b.opponent_id as opponentId, po.display_name as opponentName, po.avatar_url as opponentAvatar,
              b.challenger_score as challengerScore, b.opponent_score as opponentScore, b.duration_sec as durationSec,
              b.status, b.winner_id as winnerId, b.started_at as startedAt, b.ended_at as endedAt, b.created_at as createdAt
       FROM pk_battles b
       JOIN profiles pc ON pc.user_id = b.challenger_id
       JOIN profiles po ON po.user_id = b.opponent_id
       WHERE b.id = ?`
    )
    .get(id);

  getIO()?.emit('pk:updated', updated);
  res.json({ battle: updated });
});

// =========================
// MINI GAMES CATALOG & RESULTS
// =========================
apiRouter.get('/games', optionalAuth, (_req, res) => {
  const games = db
    .prepare('SELECT id, name, description, category, min_players as minPlayers, max_players as maxPlayers, reward_coins as rewardCoins, is_enabled as isEnabled FROM games')
    .all()
    .map((g: any) => ({ ...g, isEnabled: Boolean(g.isEnabled) }));

  const resultsRaw = db
    .prepare(
      `SELECT gr.*, g.name as game_name, pw.display_name as winner_name
       FROM game_results gr
       JOIN games g ON g.id = gr.game_id
       LEFT JOIN profiles pw ON pw.user_id = gr.winner_id
       ORDER BY gr.created_at DESC
       LIMIT 25`
    )
    .all() as any[];

  const history = resultsRaw.map((r) => ({
    id: r.id,
    gameId: r.game_id,
    gameName: r.game_name,
    roomId: r.room_id,
    players: JSON.parse(r.players_json || '[]'),
    winnerId: r.winner_id,
    winnerName: r.winner_name,
    scores: JSON.parse(r.scores_json || '{}'),
    durationSec: r.duration_sec,
    createdAt: r.created_at,
  }));

  res.json({ games, history, liveMatches: listPublicMatches() });
});

// =========================
// CHAT SYSTEM
// =========================
apiRouter.get('/chat/conversations', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const onlineIds = getOnlineUserIds();

  // Accepted friends + anyone with existing DM history
  const peerRows = db
    .prepare(
      `SELECT DISTINCT peer_id FROM (
         SELECT CASE WHEN user_id = ? THEN friend_id ELSE user_id END as peer_id
         FROM friends WHERE (user_id = ? OR friend_id = ?) AND status = 'accepted'
         UNION
         SELECT CASE WHEN sender_id = ? THEN recipient_id ELSE sender_id END as peer_id
         FROM messages WHERE channel_type = 'dm' AND (sender_id = ? OR recipient_id = ?)
       ) WHERE peer_id IS NOT NULL AND peer_id != ?`
    )
    .all(userId, userId, userId, userId, userId, userId, userId) as { peer_id: string }[];

  const dmPeers = peerRows
    .map((r) => getPublicUserById(r.peer_id, onlineIds))
    .filter((u): u is NonNullable<typeof u> => u !== null);

  res.json({
    dmPeers,
    groupChannels: [
      { id: 'group_royal_plaza', name: 'Royal Plaza Global', description: 'Main community hangout chat' },
      { id: 'group_tournaments', name: 'Tournament Arena', description: 'Find Chess, ASTRA & Mic Grab squads' },
    ],
  });
});

apiRouter.get('/chat/messages', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const channelType = String(req.query.channelType || 'group');
  const rawChannelId = String(req.query.channelId || 'group_royal_plaza');
  const channelId = channelType === 'dm' ? [userId, rawChannelId].sort().join('__') : rawChannelId;

  const messages = db
    .prepare(
      `SELECT m.id, m.channel_type as channelType, m.channel_id as channelId, m.sender_id as senderId,
              p.display_name as senderName, p.avatar_url as senderAvatar, u.level as senderLevel,
              m.recipient_id as recipientId, m.content, m.message_type as messageType, m.created_at as createdAt
       FROM messages m
       JOIN users u ON u.id = m.sender_id
       JOIN profiles p ON p.user_id = m.sender_id
       WHERE m.channel_type = ? AND m.channel_id = ?
       ORDER BY m.created_at DESC
       LIMIT 80`
    )
    .all(channelType, channelId)
    .reverse();

  res.json({ messages });
});

// =========================
// FRIENDS, FOLLOWS, BLOCKS
// =========================
apiRouter.get('/friends', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const onlineIds = getOnlineUserIds();

  const rows = db
    .prepare('SELECT * FROM friends WHERE user_id = ? OR friend_id = ? ORDER BY created_at DESC')
    .all(userId, userId) as any[];

  const relations = rows
    .map((r) => {
      const peerId = r.user_id === userId ? r.friend_id : r.user_id;
      const peer = getPublicUserById(peerId, onlineIds);
      if (!peer) return null;
      return {
        id: r.id,
        userId: r.user_id,
        friendId: r.friend_id,
        status: r.status,
        createdAt: r.created_at,
        direction: r.user_id === userId ? 'outgoing' : 'incoming',
        peer: {
          id: peer.id,
          username: peer.username,
          displayName: peer.displayName,
          avatarUrl: peer.avatarUrl,
          avatarFrame: peer.avatarFrame,
          level: peer.level,
          voiceStatus: peer.voiceStatus,
          isOnline: Boolean(peer.isOnline),
        },
      };
    })
    .filter(Boolean);

  const blocked = (
    db.prepare('SELECT blocked_id FROM blocks WHERE blocker_id = ?').all(userId) as { blocked_id: string }[]
  )
    .map((b) => getPublicUserById(b.blocked_id, onlineIds))
    .filter(Boolean);

  res.json({ relations, blocked });
});

apiRouter.post('/friends/request', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const { targetUserId } = req.body ?? {};
  if (!targetUserId || targetUserId === userId) {
    return res.status(400).json({ error: 'Invalid target user.' });
  }
  const target = getPublicUserById(String(targetUserId));
  if (!target) return res.status(404).json({ error: 'User not found.' });

  const existing = db
    .prepare('SELECT id, status FROM friends WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)')
    .get(userId, target.id, target.id, userId) as { id: string; status: string } | undefined;

  if (existing) {
    if (existing.status === 'rejected') {
      db.prepare("UPDATE friends SET user_id = ?, friend_id = ?, status = 'pending', created_at = ? WHERE id = ?").run(
        userId,
        target.id,
        new Date().toISOString(),
        existing.id
      );
      return res.json({ ok: true, status: 'pending' });
    }
    return res.status(409).json({ error: `Friend request already ${existing.status}.` });
  }

  db.prepare('INSERT INTO friends (id, user_id, friend_id, status, created_at) VALUES (?, ?, ?, ?, ?)').run(
    uid('fr'),
    userId,
    target.id,
    'pending',
    new Date().toISOString()
  );
  createNotification(target.id, 'friend', 'Friend Request', `${req.authUser!.displayName} sent you a friend request`, 'friends');
  emitToUser(target.id, 'notifications:dirty', {});
  res.status(201).json({ ok: true, status: 'pending' });
});

apiRouter.post('/friends/:id/respond', requireAuth, (req: AuthedRequest, res) => {
  const id = String(req.params.id);
  const { accept } = req.body ?? {};
  const rel = db.prepare('SELECT * FROM friends WHERE id = ?').get(id) as any;
  if (!rel || rel.friend_id !== req.authUser!.id) {
    return res.status(404).json({ error: 'Friend request not found.' });
  }
  const newStatus = accept ? 'accepted' : 'rejected';
  db.prepare('UPDATE friends SET status = ? WHERE id = ?').run(newStatus, id);
  if (accept) {
    createNotification(rel.user_id, 'friend', 'Friend Accepted', `${req.authUser!.displayName} accepted your friend request`, 'friends');
    emitToUser(rel.user_id, 'notifications:dirty', {});
  }
  res.json({ ok: true, status: newStatus });
});

apiRouter.post('/users/:id/follow', requireAuth, (req: AuthedRequest, res) => {
  const targetId = String(req.params.id);
  const userId = req.authUser!.id;
  if (targetId === userId) return res.status(400).json({ error: 'Cannot follow yourself.' });
  const exists = db.prepare('SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?').get(userId, targetId);
  if (exists) {
    db.prepare('DELETE FROM follows WHERE follower_id = ? AND following_id = ?').run(userId, targetId);
    return res.json({ following: false });
  }
  db.prepare('INSERT INTO follows (follower_id, following_id, created_at) VALUES (?, ?, ?)').run(
    userId,
    targetId,
    new Date().toISOString()
  );
  res.json({ following: true });
});

apiRouter.post('/users/:id/block', requireAuth, (req: AuthedRequest, res) => {
  const targetId = String(req.params.id);
  const userId = req.authUser!.id;
  if (targetId === userId) return res.status(400).json({ error: 'Cannot block yourself.' });
  const exists = db.prepare('SELECT 1 FROM blocks WHERE blocker_id = ? AND blocked_id = ?').get(userId, targetId);
  if (exists) {
    db.prepare('DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?').run(userId, targetId);
    return res.json({ blocked: false });
  }
  db.prepare('INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)').run(
    userId,
    targetId,
    new Date().toISOString()
  );
  res.json({ blocked: true });
});

// =========================
// COINS, REWARDS, MISSIONS, SHOP
// =========================
apiRouter.get('/rewards', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const today = new Date().toISOString().slice(0, 10);
  const user = db.prepare('SELECT coins, login_streak, last_daily_claim FROM users WHERE id = ?').get(userId) as {
    coins: number;
    login_streak: number;
    last_daily_claim: string | null;
  };
  const canClaimDaily = user.last_daily_claim !== today;

  const missionProgressRows = db
    .prepare('SELECT mission_key, progress, claimed FROM user_missions WHERE user_id = ? AND date_key = ?')
    .all(userId, today) as { mission_key: string; progress: number; claimed: number }[];

  const missions = DAILY_MISSIONS.map((m) => {
    const row = missionProgressRows.find((r) => r.mission_key === m.key);
    return {
      ...m,
      progress: row?.progress ?? 0,
      claimed: Boolean(row?.claimed),
    };
  });

  const unlockedRows = db
    .prepare('SELECT achievement_key, unlocked_at FROM user_achievements WHERE user_id = ?')
    .all(userId) as { achievement_key: string; unlocked_at: string }[];

  const achievements = ACHIEVEMENTS.map((a) => {
    const found = unlockedRows.find((u) => u.achievement_key === a.key);
    return { ...a, unlocked: Boolean(found), unlockedAt: found?.unlocked_at ?? null };
  });

  const purchases = (
    db.prepare('SELECT item_id FROM user_purchases WHERE user_id = ?').all(userId) as { item_id: string }[]
  ).map((p) => p.item_id);

  const shopItems = (
    db.prepare('SELECT id, name, description, type, price, asset_key as assetKey FROM shop_items ORDER BY price ASC').all() as any[]
  ).map((item) => ({
    ...item,
    owned: purchases.includes(item.id),
  }));

  const transactions = db
    .prepare('SELECT id, user_id as userId, amount, type, description, created_at as createdAt FROM coin_transactions WHERE user_id = ? ORDER BY created_at DESC LIMIT 30')
    .all(userId);

  res.json({
    canClaimDaily,
    loginStreak: user.login_streak,
    missions,
    achievements,
    shopItems,
    transactions,
  });
});

apiRouter.post('/rewards/daily', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);

  const row = db.prepare('SELECT login_streak, last_daily_claim FROM users WHERE id = ?').get(userId) as {
    login_streak: number;
    last_daily_claim: string | null;
  };
  if (row.last_daily_claim === today) {
    return res.status(400).json({ error: 'Daily login reward already claimed today.' });
  }

  const nextStreak = row.last_daily_claim === yesterday ? row.login_streak + 1 : 1;
  const reward = Math.min(500, 150 + (nextStreak - 1) * 50);

  db.prepare('UPDATE users SET login_streak = ?, last_daily_claim = ? WHERE id = ?').run(nextStreak, today, userId);
  addCoins(userId, reward, 'daily_reward', `Day ${nextStreak} daily login bonus`);
  addXp(userId, 40);
  if (nextStreak >= 3) {
    unlockAchievement(userId, 'streak_3', 300, 'Loyal Sovereign');
  }

  const user = getPublicUserById(userId, getOnlineUserIds(), true);
  res.json({ reward, loginStreak: nextStreak, user });
});

apiRouter.post('/rewards/missions/:key/claim', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const key = String(req.params.key);
  const mission = DAILY_MISSIONS.find((m) => m.key === key);
  if (!mission) return res.status(404).json({ error: 'Mission not found.' });

  const today = new Date().toISOString().slice(0, 10);
  const row = db
    .prepare('SELECT progress, target, claimed FROM user_missions WHERE user_id = ? AND mission_key = ? AND date_key = ?')
    .get(userId, key, today) as { progress: number; target: number; claimed: number } | undefined;

  if (!row || row.progress < mission.target) {
    return res.status(400).json({ error: 'Mission not yet completed.' });
  }
  if (row.claimed) {
    return res.status(400).json({ error: 'Mission reward already claimed.' });
  }

  db.prepare('UPDATE user_missions SET claimed = 1 WHERE user_id = ? AND mission_key = ? AND date_key = ?').run(
    userId,
    key,
    today
  );
  addCoins(userId, mission.rewardCoins, 'mission', `Daily mission: ${mission.title}`);
  addXp(userId, mission.rewardXp);

  const user = getPublicUserById(userId, getOnlineUserIds(), true);
  res.json({ user, rewardCoins: mission.rewardCoins });
});

apiRouter.post('/shop/:id/buy', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const itemId = String(req.params.id);
  const item = db.prepare('SELECT * FROM shop_items WHERE id = ?').get(itemId) as any;
  if (!item) return res.status(404).json({ error: 'Item not found.' });

  const already = db.prepare('SELECT 1 FROM user_purchases WHERE user_id = ? AND item_id = ?').get(userId, itemId);
  if (already) {
    // Allow re-equipping owned frame
    if (item.type === 'frame') {
      db.prepare('UPDATE profiles SET avatar_frame = ? WHERE user_id = ?').run(item.asset_key, userId);
      return res.json({ user: getPublicUserById(userId, getOnlineUserIds(), true), equipped: true });
    }
    return res.status(400).json({ error: 'You already own this item.' });
  }

  const userRow = db.prepare('SELECT coins FROM users WHERE id = ?').get(userId) as { coins: number };
  if (userRow.coins < item.price) {
    return res.status(400).json({ error: 'Insufficient Royal Coins.' });
  }

  addCoins(userId, -item.price, 'shop_purchase', `Purchased ${item.name}`);
  db.prepare('INSERT INTO user_purchases (user_id, item_id, purchased_at) VALUES (?, ?, ?)').run(
    userId,
    itemId,
    new Date().toISOString()
  );

  if (item.type === 'frame') {
    db.prepare('UPDATE profiles SET avatar_frame = ? WHERE user_id = ?').run(item.asset_key, userId);
  } else if (item.type === 'badge') {
    const prof = db.prepare('SELECT badges_json FROM profiles WHERE user_id = ?').get(userId) as { badges_json: string };
    const badges: string[] = JSON.parse(prof.badges_json || '[]');
    if (!badges.includes(item.asset_key)) badges.push(item.asset_key);
    db.prepare('UPDATE profiles SET badges_json = ? WHERE user_id = ?').run(JSON.stringify(badges), userId);
  }

  const user = getPublicUserById(userId, getOnlineUserIds(), true);
  res.json({ user });
});

// =========================
// NOTIFICATIONS & REPORTS
// =========================
apiRouter.get('/notifications', requireAuth, (req: AuthedRequest, res) => {
  const items = db
    .prepare(
      'SELECT id, user_id as userId, type, title, body, link_tab as linkTab, is_read as isRead, created_at as createdAt FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30'
    )
    .all(req.authUser!.id)
    .map((n: any) => ({ ...n, isRead: Boolean(n.isRead) }));
  res.json({ notifications: items });
});

apiRouter.post('/notifications/read-all', requireAuth, (req: AuthedRequest, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.authUser!.id);
  res.json({ ok: true });
});

apiRouter.post('/reports', requireAuth, (req: AuthedRequest, res) => {
  const { targetType, targetId, reason } = req.body ?? {};
  const cleanReason = String(reason || '').trim().slice(0, 400);
  if (!targetType || !targetId || cleanReason.length < 4) {
    return res.status(400).json({ error: 'Please enter a valid report reason (at least 4 characters).' });
  }
  const id = uid('rep');
  db.prepare(
    'INSERT INTO reports (id, reporter_id, target_type, target_id, reason, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(id, req.authUser!.id, String(targetType), String(targetId), cleanReason, 'open', new Date().toISOString());
  recordActivity(req.authUser!.id, 'submit_report', String(targetId), cleanReason.slice(0, 60));
  res.status(201).json({ ok: true, id });
});

// =========================
// ADMIN DASHBOARD ROUTES
// =========================
apiRouter.get('/admin/status', requireAuth, (req: AuthedRequest, res) => {
  const status = getAdminClaimStatus();
  res.json({
    ...status,
    isAdmin: req.authUser!.role === 'admin',
  });
});

apiRouter.post('/admin/claim', requireAuth, (req: AuthedRequest, res) => {
  const { passcode } = req.body ?? {};
  const cleanPass = String(passcode || '').trim();
  if (cleanPass.length < 6) {
    return res.status(400).json({ error: 'Admin passcode must be at least 6 characters.' });
  }

  const status = getAdminClaimStatus();
  if (!status.configuredViaEnv && !status.claimedInDb) {
    // First-run atomic claim: hash & store passcode and elevate user to admin
    const hash = hashPassword(cleanPass);
    db.prepare("INSERT INTO app_settings (key, value) VALUES ('admin_passcode_hash', ?) ON CONFLICT(key) DO NOTHING").run(
      hash
    );
  }

  if (!verifyAdminPasscode(cleanPass)) {
    return res.status(403).json({ error: 'Invalid admin passcode.' });
  }

  db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(req.authUser!.id);
  recordActivity(req.authUser!.id, 'admin_claim', req.authUser!.id, 'Elevated to Admin');
  const user = getPublicUserById(req.authUser!.id, getOnlineUserIds(), true);
  const newToken = signToken(req.authUser!.id, 'admin');
  res.json({ user, token: newToken });
});

apiRouter.get('/admin/overview', requireAuth, requireAdmin, (_req, res) => {
  const onlineIds = getOnlineUserIds();
  const userRows = db
    .prepare("SELECT id FROM users WHERE role != 'system' ORDER BY created_at DESC LIMIT 100")
    .all() as { id: string }[];
  const users = userRows.map((u) => getPublicUserById(u.id, onlineIds, true)).filter(Boolean);

  const rooms = db
    .prepare(
      `SELECT r.id, r.title, r.description, r.category, r.owner_id as ownerId, p.display_name as ownerName,
              r.is_private as isPrivate, r.background_key as backgroundKey, r.seat_count as seatCount, r.is_active as isActive, r.created_at as createdAt
       FROM rooms r
       JOIN profiles p ON p.user_id = r.owner_id
       ORDER BY r.created_at DESC`
    )
    .all()
    .map((r: any) => ({ ...r, isPrivate: Boolean(r.isPrivate), isActive: Boolean(r.isActive) }));

  const gifts = db
    .prepare('SELECT id, name, description, price, category, animation_type as animationType, icon_key as iconKey, image_url as imageUrl, is_active as isActive FROM gifts ORDER BY price ASC')
    .all()
    .map((g: any) => ({ ...g, isActive: Boolean(g.isActive) }));

  const games = db
    .prepare('SELECT id, name, description, category, min_players as minPlayers, max_players as maxPlayers, reward_coins as rewardCoins, is_enabled as isEnabled FROM games')
    .all()
    .map((g: any) => ({ ...g, isEnabled: Boolean(g.isEnabled) }));

  const reports = db
    .prepare(
      `SELECT r.id, r.reporter_id as reporterId, p.display_name as reporterName, r.target_type as targetType,
              r.target_id as targetId, r.reason, r.status, r.resolved_by as resolvedBy, r.resolution_note as resolutionNote, r.created_at as createdAt
       FROM reports r
       JOIN profiles p ON p.user_id = r.reporter_id
       ORDER BY r.created_at DESC LIMIT 50`
    )
    .all();

  const announcements = db
    .prepare('SELECT id, title, content, created_by as createdBy, is_active as isActive, created_at as createdAt FROM announcements ORDER BY created_at DESC')
    .all()
    .map((a: any) => ({ ...a, isActive: Boolean(a.isActive) }));

  const activityLogs = db
    .prepare(
      `SELECT a.id, a.actor_id as actorId, COALESCE(p.display_name, a.actor_id) as actorName, a.action, a.target, a.details, a.created_at as createdAt
       FROM activity_logs a
       LEFT JOIN profiles p ON p.user_id = a.actor_id
       ORDER BY a.created_at DESC LIMIT 60`
    )
    .all();

  res.json({ users, rooms, gifts, games, reports, announcements, activityLogs });
});

apiRouter.patch('/admin/users/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const targetId = String(req.params.id);
  const { isSuspended, suspendedReason, role, coinDelta } = req.body ?? {};
  if (typeof isSuspended === 'boolean') {
    db.prepare('UPDATE users SET is_suspended = ?, suspended_reason = ? WHERE id = ?').run(
      isSuspended ? 1 : 0,
      suspendedReason ? String(suspendedReason).slice(0, 200) : null,
      targetId
    );
    recordActivity(req.authUser!.id, isSuspended ? 'suspend_user' : 'unsuspend_user', targetId, String(suspendedReason || ''));
  }
  if (role && ['user', 'moderator', 'admin'].includes(role)) {
    db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, targetId);
    recordActivity(req.authUser!.id, 'set_role', targetId, role);
  }
  if (typeof coinDelta === 'number' && coinDelta !== 0) {
    addCoins(targetId, Math.round(coinDelta), 'admin_adjust', `Admin adjustment by ${req.authUser!.username}`);
    recordActivity(req.authUser!.id, 'adjust_coins', targetId, `${coinDelta}`);
  }
  res.json({ user: getPublicUserById(targetId, getOnlineUserIds(), true) });
});

apiRouter.delete('/admin/rooms/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const roomId = String(req.params.id);
  db.prepare('UPDATE rooms SET is_active = 0 WHERE id = ?').run(roomId);
  recordActivity(req.authUser!.id, 'close_room', roomId, 'Closed by admin');
  getIO()?.emit('rooms:list:dirty');
  res.json({ ok: true });
});

apiRouter.post('/admin/gifts', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const { name, description, price, category, animationType, iconKey } = req.body ?? {};
  if (!name || !price) return res.status(400).json({ error: 'Name and price required.' });
  const key = String(iconKey || 'lion');
  const presetImage = ANIMAL_GIFT_MEDIA[key]?.imageUrl || ANIMAL_GIFT_MEDIA.lion.imageUrl;
  const id = uid('gift');
  db.prepare(
    'INSERT INTO gifts (id, name, description, price, category, animation_type, icon_key, image_url, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)'
  ).run(
    id,
    String(name).slice(0, 40),
    String(description || '').slice(0, 140),
    Math.max(1, Number(price)),
    String(category || 'royal'),
    String(animationType || 'burst'),
    key,
    presetImage
  );
  recordActivity(req.authUser!.id, 'create_gift', id, String(name));
  res.status(201).json({ ok: true, id });
});

apiRouter.patch('/admin/gifts/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const id = String(req.params.id);
  const { isActive, price } = req.body ?? {};
  if (typeof isActive === 'boolean') {
    db.prepare('UPDATE gifts SET is_active = ? WHERE id = ?').run(isActive ? 1 : 0, id);
  }
  if (typeof price === 'number' && price > 0) {
    db.prepare('UPDATE gifts SET price = ? WHERE id = ?').run(Math.round(price), id);
  }
  res.json({ ok: true });
});

apiRouter.patch('/admin/games/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const id = String(req.params.id);
  const { isEnabled, rewardCoins } = req.body ?? {};
  if (typeof isEnabled === 'boolean') {
    db.prepare('UPDATE games SET is_enabled = ? WHERE id = ?').run(isEnabled ? 1 : 0, id);
  }
  if (typeof rewardCoins === 'number' && rewardCoins >= 0) {
    db.prepare('UPDATE games SET reward_coins = ? WHERE id = ?').run(Math.round(rewardCoins), id);
  }
  recordActivity(req.authUser!.id, 'update_game', id, 'Updated game configuration');
  res.json({ ok: true });
});

apiRouter.patch('/admin/reports/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const id = String(req.params.id);
  const { status, resolutionNote } = req.body ?? {};
  if (!['resolved', 'dismissed'].includes(status)) {
    return res.status(400).json({ error: 'Invalid resolution status.' });
  }
  db.prepare('UPDATE reports SET status = ?, resolved_by = ?, resolution_note = ? WHERE id = ?').run(
    status,
    req.authUser!.id,
    String(resolutionNote || '').slice(0, 200),
    id
  );
  recordActivity(req.authUser!.id, 'resolve_report', id, status);
  res.json({ ok: true });
});

apiRouter.post('/admin/announcements', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const { title, content } = req.body ?? {};
  if (!title || !content) return res.status(400).json({ error: 'Title and content required.' });
  const id = uid('ann');
  db.prepare('INSERT INTO announcements (id, title, content, created_by, is_active, created_at) VALUES (?, ?, ?, ?, 1, ?)').run(
    id,
    String(title).slice(0, 80),
    String(content).slice(0, 400),
    req.authUser!.id,
    new Date().toISOString()
  );
  recordActivity(req.authUser!.id, 'create_announcement', id, String(title));
  getIO()?.emit('announcements:dirty');
  res.status(201).json({ ok: true, id });
});

apiRouter.delete('/admin/announcements/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  db.prepare('UPDATE announcements SET is_active = 0 WHERE id = ?').run(String(req.params.id));
  res.json({ ok: true });
});
