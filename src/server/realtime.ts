import type { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import { Chess } from 'chess.js';
import { db, uid, addCoins, addXp, createNotification, incrementMissionProgress, recordActivity } from './db.ts';
import { verifyToken, getPublicUserById } from './auth.ts';
import type { RoomDetail, RoomMemberInfo, RoomSeat } from '../shared/types.ts';

// Track real connected sockets per userId
export const onlineUserSockets = new Map<string, Set<string>>();
// Track which room each socket is currently viewing/joined in voice
const socketRoomMap = new Map<string, string>();
// Track live speaking state per roomId -> Set<userId>
const roomSpeakingMap = new Map<string, Set<string>>();

export function getOnlineUserIds(): Set<string> {
  const set = new Set<string>();
  for (const [userId, sockets] of onlineUserSockets.entries()) {
    if (sockets.size > 0) set.add(userId);
  }
  return set;
}

export function buildRoomDetail(roomId: string): RoomDetail | null {
  const room = db
    .prepare(
      `SELECT r.*, p.display_name as owner_name, p.avatar_url as owner_avatar
       FROM rooms r
       JOIN profiles p ON p.user_id = r.owner_id
       WHERE r.id = ?`
    )
    .get(roomId) as any;
  if (!room) return null;

  const memberRows = db
    .prepare(
      `SELECT rm.*, u.username, u.level, p.display_name, p.avatar_url, p.avatar_frame
       FROM room_members rm
       JOIN users u ON u.id = rm.user_id
       JOIN profiles p ON p.user_id = rm.user_id
       WHERE rm.room_id = ?
       ORDER BY rm.joined_at ASC`
    )
    .all(roomId) as any[];

  const speakingSet = roomSpeakingMap.get(roomId) ?? new Set<string>();
  const onlineSet = getOnlineUserIds();

  // Only keep members who are actually connected or seated recently, or show active members
  const members: RoomMemberInfo[] = memberRows
    .filter((m) => onlineSet.has(m.user_id))
    .map((m) => ({
      userId: m.user_id,
      username: m.username,
      displayName: m.display_name,
      avatarUrl: m.avatar_url,
      avatarFrame: m.avatar_frame,
      level: m.level,
      role: m.role,
      seatIndex: m.seat_index,
      isMuted: Boolean(m.is_muted),
      micRequested: Boolean(m.mic_requested),
      joinedAt: m.joined_at,
    }));

  const seatCount = room.seat_count || 8;
  const seats: RoomSeat[] = [];
  for (let i = 0; i < seatCount; i++) {
    const occupant = members.find((m) => m.seatIndex === i);
    if (occupant) {
      seats.push({
        seatIndex: i,
        userId: occupant.userId,
        username: occupant.username,
        displayName: occupant.displayName,
        avatarUrl: occupant.avatarUrl,
        avatarFrame: occupant.avatarFrame,
        role: occupant.role,
        isMuted: occupant.isMuted,
        isSpeaking: speakingSet.has(occupant.userId) && !occupant.isMuted,
        level: occupant.level,
      });
    } else {
      seats.push({ seatIndex: i, userId: null });
    }
  }

  return {
    id: room.id,
    title: room.title,
    description: room.description,
    category: room.category,
    ownerId: room.owner_id,
    ownerName: room.owner_name,
    ownerAvatar: room.owner_avatar,
    isPrivate: Boolean(room.is_private),
    hasPassword: Boolean(room.password_hash),
    backgroundKey: room.background_key,
    seatCount,
    isActive: Boolean(room.is_active),
    onlineCount: members.length,
    speakersCount: seats.filter((s) => s.userId !== null).length,
    createdAt: room.created_at,
    members,
    seats,
  };
}

// ==========================================
// SERVER-AUTHORITATIVE MULTIPLAYER GAME STATE
// ==========================================
type GameType =
  | 'astra'
  | 'chess'
  | 'lucky_catch'
  | 'mic_grab'
  | 'royal_cards'
  | 'royal_dice'
  | 'memory_vault'
  | 'word_blitz';

interface MatchPlayer {
  userId: string;
  displayName: string;
  avatarUrl: string;
  score: number;
  ready: boolean;
}

interface RoyalCard {
  id: string;
  rank: number; // 2..14 (14 = Ace)
  label: string;
  suit: 'spades' | 'hearts' | 'diamonds' | 'clubs';
}

interface LiveMatch {
  id: string;
  gameId: GameType;
  hostId: string;
  status: 'waiting' | 'playing' | 'finished';
  players: MatchPlayer[];
  maxPlayers: number;
  createdAt: string;
  startedAt?: number;
  winnerId?: string | null;
  // Game specific state
  astra?: {
    board: (string | null)[]; // 25 cells (5x5), holds userId
    turnIndex: number;
    turnsTaken: number;
    maxTurns: number;
  };
  chess?: {
    fen: string;
    whiteId: string;
    blackId: string | null;
    whiteTimeMs: number;
    blackTimeMs: number;
    lastMoveAt: number;
    moves: string[];
    resultReason?: string;
  };
  luckyCatch?: {
    endsAt: number;
    items: { id: string; x: number; kind: 'star' | 'gem' | 'crown' | 'bomb'; points: number }[];
  };
  micGrab?: {
    round: number;
    totalRounds: number;
    phase: 'countdown' | 'open' | 'round_end';
    promptOpenedAt: number;
    claimedBy: string | null;
    reactionMs: number | null;
  };
  royalCards?: {
    round: number;
    totalRounds: number;
    hands: Record<string, RoyalCard[]>;
    tablePlays: Record<string, RoyalCard>;
    dealerCard: RoyalCard | null;
    lastRoundSummary: string | null;
  };
  royalDice?: {
    round: number;
    totalRounds: number;
    rolls: Record<string, { dice: [number, number]; rerolled: boolean; locked: boolean; pointsAwarded: number }>;
    lastRoundSummary: string | null;
  };
  memoryVault?: {
    endsAt: number;
    cards: { index: number; rune: string; matchedBy: string | null }[];
    openIndices: number[];
    activePlayerIndex: number;
  };
  wordBlitz?: {
    questionIndex: number;
    totalQuestions: number;
    question: { prompt: string; options: string[]; category: string };
    correctIndex: number;
    questionOpenedAt: number;
    answers: Record<string, { choiceIndex: number; correct: boolean; points: number }>;
    phase: 'question' | 'reveal';
  };
  timerHandle?: NodeJS.Timeout;
}

const liveMatches = new Map<string, LiveMatch>();

export function listPublicMatches(gameId?: string) {
  const list: any[] = [];
  for (const m of liveMatches.values()) {
    if (m.status === 'finished') continue;
    if (gameId && m.gameId !== gameId) continue;
    list.push({
      id: m.id,
      gameId: m.gameId,
      hostId: m.hostId,
      status: m.status,
      players: m.players,
      maxPlayers: m.maxPlayers,
      createdAt: m.createdAt,
    });
  }
  return list;
}

function serializeMatchForClient(m: LiveMatch) {
  return {
    id: m.id,
    gameId: m.gameId,
    hostId: m.hostId,
    status: m.status,
    players: m.players,
    maxPlayers: m.maxPlayers,
    createdAt: m.createdAt,
    startedAt: m.startedAt,
    winnerId: m.winnerId,
    astra: m.astra,
    chess: m.chess
      ? {
          ...m.chess,
          turn: new Chess(m.chess.fen).turn(),
          isCheck: new Chess(m.chess.fen).isCheck(),
          isCheckmate: new Chess(m.chess.fen).isCheckmate(),
          isDraw: new Chess(m.chess.fen).isDraw(),
        }
      : undefined,
    luckyCatch: m.luckyCatch,
    micGrab: m.micGrab,
    royalCards: m.royalCards,
    royalDice: m.royalDice,
    memoryVault: m.memoryVault
      ? {
          endsAt: m.memoryVault.endsAt,
          openIndices: m.memoryVault.openIndices,
          activePlayerIndex: m.memoryVault.activePlayerIndex,
          cards: m.memoryVault.cards.map((c) => {
            const revealed = c.matchedBy !== null || m.memoryVault!.openIndices.includes(c.index);
            return {
              index: c.index,
              rune: revealed ? c.rune : null,
              matchedBy: c.matchedBy,
            };
          }),
        }
      : undefined,
    wordBlitz: m.wordBlitz
      ? {
          questionIndex: m.wordBlitz.questionIndex,
          totalQuestions: m.wordBlitz.totalQuestions,
          question: m.wordBlitz.question,
          correctIndex: m.wordBlitz.phase === 'reveal' ? m.wordBlitz.correctIndex : null,
          questionOpenedAt: m.wordBlitz.questionOpenedAt,
          answers: m.wordBlitz.answers,
          phase: m.wordBlitz.phase,
        }
      : undefined,
  };
}

let ioInstance: SocketIOServer | null = null;

export function getIO(): SocketIOServer | null {
  return ioInstance;
}

export function emitToUser(userId: string, event: string, payload: unknown) {
  if (!ioInstance) return;
  const sockets = onlineUserSockets.get(userId);
  if (!sockets) return;
  for (const sid of sockets) {
    ioInstance.to(sid).emit(event, payload);
  }
}

export function broadcastOnlinePresence() {
  if (!ioInstance) return;
  const ids = Array.from(getOnlineUserIds());
  const users = ids
    .map((id) => getPublicUserById(id, getOnlineUserIds()))
    .filter((u): u is NonNullable<typeof u> => u !== null);
  ioInstance.emit('presence:online', users);
}

function finalizeMatch(match: LiveMatch) {
  if (match.status === 'finished') return;
  match.status = 'finished';
  if (match.timerHandle) {
    clearInterval(match.timerHandle);
    clearTimeout(match.timerHandle);
    match.timerHandle = undefined;
  }

  // Determine winner if not already explicitly set
  if (match.winnerId === undefined) {
    const sorted = [...match.players].sort((a, b) => b.score - a.score);
    if (sorted.length > 0 && sorted[0].score > 0) {
      if (sorted.length > 1 && sorted[0].score === sorted[1].score) {
        match.winnerId = null; // tie
      } else {
        match.winnerId = sorted[0].userId;
      }
    } else {
      match.winnerId = null;
    }
  }

  const gameRow = db.prepare('SELECT reward_coins, name FROM games WHERE id = ?').get(match.gameId) as
    | { reward_coins: number; name: string }
    | undefined;
  const baseReward = gameRow?.reward_coins ?? 120;

  const scoresObj: Record<string, number> = {};
  for (const p of match.players) {
    scoresObj[p.userId] = p.score;
    const isWinner = match.winnerId === p.userId;
    const coinGain = isWinner ? baseReward : Math.round(baseReward * 0.35);
    addCoins(p.userId, coinGain, 'game_reward', `${gameRow?.name || match.gameId} match reward`);
    addXp(p.userId, isWinner ? 80 : 30);
    incrementMissionProgress(p.userId, 'play_game', 2, 1);
  }

  const durationSec = match.startedAt ? Math.max(1, Math.round((Date.now() - match.startedAt) / 1000)) : 0;
  db.prepare(
    'INSERT INTO game_results (id, game_id, room_id, players_json, winner_id, scores_json, duration_sec, created_at) VALUES (?, ?, NULL, ?, ?, ?, ?, ?)'
  ).run(
    uid('gres'),
    match.gameId,
    JSON.stringify(match.players.map((p) => ({ userId: p.userId, displayName: p.displayName, score: p.score }))),
    match.winnerId ?? null,
    JSON.stringify(scoresObj),
    durationSec,
    new Date().toISOString()
  );

  if (ioInstance) {
    ioInstance.to(`game:${match.id}`).emit('game:state', serializeMatchForClient(match));
    ioInstance.emit('game:lobby:updated', listPublicMatches());
  }
}

function evaluateAstraLineScore(board: (string | null)[], userId: string, cellIndex: number): number {
  const row = Math.floor(cellIndex / 5);
  const col = cellIndex % 5;
  let points = 10; // base claim
  // Row check
  let rowCount = 0;
  for (let c = 0; c < 5; c++) if (board[row * 5 + c] === userId) rowCount++;
  if (rowCount === 5) points += 50;
  else if (rowCount >= 3) points += 15;
  // Col check
  let colCount = 0;
  for (let r = 0; r < 5; r++) if (board[r * 5 + col] === userId) colCount++;
  if (colCount === 5) points += 50;
  else if (colCount >= 3) points += 15;
  // Center star bonus
  if (cellIndex === 12) points += 20;
  return points;
}

export function initRealtime(httpServer: HttpServer) {
  const io = new SocketIOServer(httpServer, {
    cors: { origin: false },
    pingInterval: 20000,
    pingTimeout: 25000,
  });
  ioInstance = io;

  // Periodic PK Battle expiry checker (every 1s for active battles)
  setInterval(() => {
    const now = Date.now();
    const activeBattles = db
      .prepare("SELECT * FROM pk_battles WHERE status = 'active'")
      .all() as any[];

    for (const b of activeBattles) {
      if (!b.started_at) continue;
      const elapsed = (now - new Date(b.started_at).getTime()) / 1000;
      if (elapsed >= b.duration_sec) {
        let winnerId: string | null = null;
        if (b.challenger_score > b.opponent_score) winnerId = b.challenger_id;
        else if (b.opponent_score > b.challenger_score) winnerId = b.opponent_id;

        const endedAt = new Date().toISOString();
        db.prepare("UPDATE pk_battles SET status = 'completed', winner_id = ?, ended_at = ? WHERE id = ?").run(
          winnerId,
          endedAt,
          b.id
        );
        if (winnerId) {
          addCoins(winnerId, 250, 'game_reward', `PK Battle victory: ${b.title}`);
          addXp(winnerId, 100);
        }
        const updated = db
          .prepare(
            `SELECT b.*, pc.display_name as challenger_name, pc.avatar_url as challenger_avatar,
                    po.display_name as opponent_name, po.avatar_url as opponent_avatar
             FROM pk_battles b
             JOIN profiles pc ON pc.user_id = b.challenger_id
             JOIN profiles po ON po.user_id = b.opponent_id
             WHERE b.id = ?`
          )
          .get(b.id);
        io.emit('pk:completed', updated);
      }
    }
  }, 1000);

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token as string | undefined;
    if (!token) return next(new Error('Authentication required'));
    const payload = verifyToken(token);
    if (!payload) return next(new Error('Invalid session'));
    const user = getPublicUserById(payload.userId, undefined, false);
    if (!user || user.isSuspended) return next(new Error('Account unavailable'));
    socket.data.userId = user.id;
    socket.data.username = user.username;
    socket.data.displayName = user.displayName;
    socket.data.avatarUrl = user.avatarUrl;
    next();
  });

  io.on('connection', (socket: Socket) => {
    const userId: string = socket.data.userId;

    let userSet = onlineUserSockets.get(userId);
    if (!userSet) {
      userSet = new Set();
      onlineUserSockets.set(userId, userSet);
    }
    userSet.add(socket.id);
    broadcastOnlinePresence();

    // ========================
    // VOICE ROOM HANDLERS
    // ========================
    socket.on('room:join', ({ roomId }: { roomId: string }) => {
      const prevRoom = socketRoomMap.get(socket.id);
      if (prevRoom && prevRoom !== roomId) {
        leaveRoomSocket(socket, prevRoom);
      }

      const roomRow = db.prepare('SELECT id, owner_id FROM rooms WHERE id = ? AND is_active = 1').get(roomId) as
        | { id: string; owner_id: string }
        | undefined;
      if (!roomRow) return;

      socket.join(`room:${roomId}`);
      socketRoomMap.set(socket.id, roomId);

      const existing = db
        .prepare('SELECT role FROM room_members WHERE room_id = ? AND user_id = ?')
        .get(roomId, userId) as { role: string } | undefined;

      const defaultRole = roomRow.owner_id === userId ? 'owner' : existing?.role || 'member';
      if (!existing) {
        db.prepare(
          'INSERT INTO room_members (room_id, user_id, role, seat_index, is_muted, mic_requested, joined_at) VALUES (?, ?, ?, NULL, 0, 0, ?)'
        ).run(roomId, userId, defaultRole, new Date().toISOString());
      }

      incrementMissionProgress(userId, 'join_room', 1, 1);
      const detail = buildRoomDetail(roomId);
      if (detail) {
        io.to(`room:${roomId}`).emit('room:state', detail);
        io.emit('rooms:list:dirty');
      }
    });

    socket.on('room:leave', ({ roomId }: { roomId: string }) => {
      leaveRoomSocket(socket, roomId);
    });

    socket.on('room:seat:take', ({ roomId, seatIndex }: { roomId: string; seatIndex: number }) => {
      const room = db.prepare('SELECT seat_count FROM rooms WHERE id = ?').get(roomId) as { seat_count: number } | undefined;
      if (!room || seatIndex < 0 || seatIndex >= room.seat_count) return;

      const occupied = db
        .prepare('SELECT user_id FROM room_members WHERE room_id = ? AND seat_index = ?')
        .get(roomId, seatIndex) as { user_id: string } | undefined;
      if (occupied && occupied.user_id !== userId) return;

      db.prepare('UPDATE room_members SET seat_index = ?, mic_requested = 0 WHERE room_id = ? AND user_id = ?').run(
        seatIndex,
        roomId,
        userId
      );
      const detail = buildRoomDetail(roomId);
      if (detail) io.to(`room:${roomId}`).emit('room:state', detail);
    });

    socket.on('room:seat:leave', ({ roomId }: { roomId: string }) => {
      db.prepare('UPDATE room_members SET seat_index = NULL WHERE room_id = ? AND user_id = ?').run(roomId, userId);
      roomSpeakingMap.get(roomId)?.delete(userId);
      const detail = buildRoomDetail(roomId);
      if (detail) io.to(`room:${roomId}`).emit('room:state', detail);
    });

    socket.on('room:mic:request', ({ roomId }: { roomId: string }) => {
      db.prepare('UPDATE room_members SET mic_requested = 1 WHERE room_id = ? AND user_id = ?').run(roomId, userId);
      const detail = buildRoomDetail(roomId);
      if (detail) io.to(`room:${roomId}`).emit('room:state', detail);
    });

    socket.on('room:mic:approve', ({ roomId, targetUserId }: { roomId: string; targetUserId: string }) => {
      if (!isRoomHostOrMod(roomId, userId)) return;
      const room = db.prepare('SELECT seat_count FROM rooms WHERE id = ?').get(roomId) as { seat_count: number } | undefined;
      if (!room) return;
      const takenSeats = (
        db.prepare('SELECT seat_index FROM room_members WHERE room_id = ? AND seat_index IS NOT NULL').all(roomId) as {
          seat_index: number;
        }[]
      ).map((r) => r.seat_index);

      let freeSeat: number | null = null;
      for (let i = 0; i < room.seat_count; i++) {
        if (!takenSeats.includes(i)) {
          freeSeat = i;
          break;
        }
      }
      db.prepare('UPDATE room_members SET mic_requested = 0, seat_index = ? WHERE room_id = ? AND user_id = ?').run(
        freeSeat,
        roomId,
        targetUserId
      );
      const detail = buildRoomDetail(roomId);
      if (detail) io.to(`room:${roomId}`).emit('room:state', detail);
      emitToUser(targetUserId, 'room:mic:approved', { roomId, seatIndex: freeSeat });
    });

    socket.on('room:mic:reject', ({ roomId, targetUserId }: { roomId: string; targetUserId: string }) => {
      if (!isRoomHostOrMod(roomId, userId)) return;
      db.prepare('UPDATE room_members SET mic_requested = 0 WHERE room_id = ? AND user_id = ?').run(roomId, targetUserId);
      const detail = buildRoomDetail(roomId);
      if (detail) io.to(`room:${roomId}`).emit('room:state', detail);
    });

    socket.on('room:mic:toggleMute', ({ roomId, targetUserId, muted }: { roomId: string; targetUserId?: string; muted: boolean }) => {
      const target = targetUserId || userId;
      if (target !== userId && !isRoomHostOrMod(roomId, userId)) return;
      db.prepare('UPDATE room_members SET is_muted = ? WHERE room_id = ? AND user_id = ?').run(muted ? 1 : 0, roomId, target);
      if (muted) roomSpeakingMap.get(roomId)?.delete(target);
      const detail = buildRoomDetail(roomId);
      if (detail) io.to(`room:${roomId}`).emit('room:state', detail);
    });

    socket.on('room:mic:kick', ({ roomId, targetUserId }: { roomId: string; targetUserId: string }) => {
      if (!isRoomHostOrMod(roomId, userId)) return;
      db.prepare('UPDATE room_members SET seat_index = NULL WHERE room_id = ? AND user_id = ?').run(roomId, targetUserId);
      roomSpeakingMap.get(roomId)?.delete(targetUserId);
      const detail = buildRoomDetail(roomId);
      if (detail) io.to(`room:${roomId}`).emit('room:state', detail);
    });

    socket.on('room:moderator:set', ({ roomId, targetUserId, isMod }: { roomId: string; targetUserId: string; isMod: boolean }) => {
      const room = db.prepare('SELECT owner_id FROM rooms WHERE id = ?').get(roomId) as { owner_id: string } | undefined;
      if (!room || room.owner_id !== userId) return;
      if (targetUserId === userId) return;
      db.prepare('UPDATE room_members SET role = ? WHERE room_id = ? AND user_id = ?').run(
        isMod ? 'moderator' : 'member',
        roomId,
        targetUserId
      );
      const detail = buildRoomDetail(roomId);
      if (detail) io.to(`room:${roomId}`).emit('room:state', detail);
    });

    socket.on('room:background:update', ({ roomId, backgroundKey }: { roomId: string; backgroundKey: string }) => {
      if (!isRoomHostOrMod(roomId, userId)) return;
      db.prepare('UPDATE rooms SET background_key = ? WHERE id = ?').run(backgroundKey, roomId);
      const detail = buildRoomDetail(roomId);
      if (detail) io.to(`room:${roomId}`).emit('room:state', detail);
    });

    socket.on('room:speaking', ({ roomId, speaking }: { roomId: string; speaking: boolean }) => {
      let set = roomSpeakingMap.get(roomId);
      if (!set) {
        set = new Set();
        roomSpeakingMap.set(roomId, set);
      }
      if (speaking) set.add(userId);
      else set.delete(userId);
      io.to(`room:${roomId}`).emit('room:speaking:update', { userId, speaking });
    });

    // ========================
    // WEBRTC SIGNALING
    // ========================
    socket.on('webrtc:ready', ({ roomId }: { roomId: string }) => {
      socket.to(`room:${roomId}`).emit('webrtc:peer-ready', { userId, socketId: socket.id });
    });

    socket.on('webrtc:offer', ({ roomId, targetSocketId, sdp }: { roomId: string; targetSocketId: string; sdp: unknown }) => {
      io.to(targetSocketId).emit('webrtc:offer', { roomId, fromSocketId: socket.id, fromUserId: userId, sdp });
    });

    socket.on('webrtc:answer', ({ roomId, targetSocketId, sdp }: { roomId: string; targetSocketId: string; sdp: unknown }) => {
      io.to(targetSocketId).emit('webrtc:answer', { roomId, fromSocketId: socket.id, fromUserId: userId, sdp });
    });

    socket.on('webrtc:ice', ({ roomId, targetSocketId, candidate }: { roomId: string; targetSocketId: string; candidate: unknown }) => {
      io.to(targetSocketId).emit('webrtc:ice', { roomId, fromSocketId: socket.id, fromUserId: userId, candidate });
    });

    // ========================
    // CHAT HANDLERS (ROOM / DM / GROUP)
    // ========================
    socket.on(
      'chat:send',
      ({
        channelType,
        channelId,
        recipientId,
        content,
        messageType = 'text',
      }: {
        channelType: 'room' | 'dm' | 'group';
        channelId: string;
        recipientId?: string;
        content: string;
        messageType?: 'text' | 'emoji';
      }) => {
        const clean = String(content || '').trim().slice(0, 800);
        if (!clean) return;

        if (channelType === 'dm' && recipientId) {
          const blocked = db
            .prepare('SELECT 1 FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)')
            .get(userId, recipientId, recipientId, userId);
          if (blocked) {
            socket.emit('chat:error', { error: 'Cannot message this user due to block settings.' });
            return;
          }
        }

        const msgId = uid('msg');
        const createdAt = new Date().toISOString();
        const sender = getPublicUserById(userId);
        if (!sender) return;

        const actualChannelId =
          channelType === 'dm' && recipientId ? [userId, recipientId].sort().join('__') : channelId;

        db.prepare(
          'INSERT INTO messages (id, channel_type, channel_id, sender_id, recipient_id, content, message_type, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        ).run(msgId, channelType, actualChannelId, userId, recipientId ?? null, clean, messageType, createdAt);

        incrementMissionProgress(userId, 'send_chat', 3, 1);

        const payload = {
          id: msgId,
          channelType,
          channelId: actualChannelId,
          senderId: userId,
          senderName: sender.displayName,
          senderAvatar: sender.avatarUrl,
          senderLevel: sender.level,
          recipientId: recipientId ?? null,
          content: clean,
          messageType,
          createdAt,
        };

        if (channelType === 'room') {
          io.to(`room:${actualChannelId}`).emit('chat:message', payload);
        } else if (channelType === 'dm' && recipientId) {
          emitToUser(recipientId, 'chat:message', payload);
          emitToUser(userId, 'chat:message', payload);
          createNotification(recipientId, 'message', `New message from ${sender.displayName}`, clean.slice(0, 80), 'chat');
          emitToUser(recipientId, 'notifications:dirty', {});
        } else if (channelType === 'group') {
          io.emit('chat:message', payload);
        }
      }
    );

    // ========================
    // PK BATTLE REACTIONS
    // ========================
    socket.on('pk:react', ({ battleId, side, emoji }: { battleId: string; side: 'challenger' | 'opponent'; emoji: string }) => {
      io.emit('pk:reaction', { battleId, side, emoji, senderName: socket.data.displayName, id: uid('rx') });
    });

    // ========================
    // MULTIPLAYER MINI-GAMES
    // ========================
    socket.on('game:create', ({ gameId }: { gameId: GameType }) => {
      const user = getPublicUserById(userId);
      if (!user) return;
      const gameRow = db.prepare('SELECT max_players, is_enabled FROM games WHERE id = ?').get(gameId) as
        | { max_players: number; is_enabled: number }
        | undefined;
      if (!gameRow || !gameRow.is_enabled) {
        socket.emit('game:error', { error: 'This game is currently unavailable.' });
        return;
      }

      const matchId = uid('gm');
      const match: LiveMatch = {
        id: matchId,
        gameId,
        hostId: userId,
        status: 'waiting',
        maxPlayers: gameRow.max_players,
        createdAt: new Date().toISOString(),
        players: [
          {
            userId,
            displayName: user.displayName,
            avatarUrl: user.avatarUrl,
            score: 0,
            ready: true,
          },
        ],
      };

      liveMatches.set(matchId, match);
      socket.join(`game:${matchId}`);
      socket.emit('game:joined', serializeMatchForClient(match));
      io.emit('game:lobby:updated', listPublicMatches());
      recordActivity(userId, 'create_game_match', gameId, matchId);
    });

    socket.on('game:join', ({ matchId }: { matchId: string }) => {
      const match = liveMatches.get(matchId);
      if (!match || match.status === 'finished') {
        socket.emit('game:error', { error: 'Match not found or already finished.' });
        return;
      }
      const user = getPublicUserById(userId);
      if (!user) return;

      if (!match.players.some((p) => p.userId === userId)) {
        if (match.status !== 'waiting' || match.players.length >= match.maxPlayers) {
          socket.emit('game:error', { error: 'Match is already full or in progress.' });
          return;
        }
        match.players.push({
          userId,
          displayName: user.displayName,
          avatarUrl: user.avatarUrl,
          score: 0,
          ready: true,
        });
      }

      socket.join(`game:${matchId}`);
      socket.emit('game:joined', serializeMatchForClient(match));
      io.to(`game:${matchId}`).emit('game:state', serializeMatchForClient(match));
      io.emit('game:lobby:updated', listPublicMatches());
    });

    socket.on('game:leave', ({ matchId }: { matchId: string }) => {
      socket.leave(`game:${matchId}`);
      const match = liveMatches.get(matchId);
      if (!match) return;
      if (match.status === 'waiting') {
        match.players = match.players.filter((p) => p.userId !== userId);
        if (match.players.length === 0) {
          liveMatches.delete(matchId);
        } else {
          if (match.hostId === userId) match.hostId = match.players[0].userId;
          io.to(`game:${matchId}`).emit('game:state', serializeMatchForClient(match));
        }
        io.emit('game:lobby:updated', listPublicMatches());
      }
    });

    socket.on('game:start', ({ matchId }: { matchId: string }) => {
      const match = liveMatches.get(matchId);
      if (!match || match.hostId !== userId || match.status !== 'waiting') return;

      match.status = 'playing';
      match.startedAt = Date.now();

      if (match.gameId === 'astra') {
        match.astra = {
          board: Array(25).fill(null),
          turnIndex: 0,
          turnsTaken: 0,
          maxTurns: Math.min(25, match.players.length * 6),
        };
      } else if (match.gameId === 'chess') {
        const chess = new Chess();
        const whiteId = match.players[0].userId;
        const blackId = match.players[1]?.userId ?? null;
        match.chess = {
          fen: chess.fen(),
          whiteId,
          blackId,
          whiteTimeMs: 5 * 60 * 1000,
          blackTimeMs: 5 * 60 * 1000,
          lastMoveAt: Date.now(),
          moves: [],
        };
      } else if (match.gameId === 'lucky_catch') {
        const spawnWave = () => {
          const kinds: Array<{ kind: 'star' | 'gem' | 'crown' | 'bomb'; points: number }> = [
            { kind: 'star', points: 15 },
            { kind: 'gem', points: 30 },
            { kind: 'crown', points: 60 },
            { kind: 'bomb', points: -25 },
          ];
          const items = Array.from({ length: 4 }, () => {
            const pick = kinds[Math.floor(Math.random() * kinds.length)];
            return {
              id: uid('lc'),
              x: Math.round(8 + Math.random() * 84),
              kind: pick.kind,
              points: pick.points,
            };
          });
          if (match.luckyCatch) {
            match.luckyCatch.items = items;
            io.to(`game:${matchId}`).emit('game:state', serializeMatchForClient(match));
          }
        };
        match.luckyCatch = { endsAt: Date.now() + 25000, items: [] };
        spawnWave();
        match.timerHandle = setInterval(() => {
          if (!match.luckyCatch || Date.now() >= match.luckyCatch.endsAt) {
            finalizeMatch(match);
            return;
          }
          spawnWave();
        }, 2000);
      } else if (match.gameId === 'mic_grab') {
        match.micGrab = {
          round: 1,
          totalRounds: 5,
          phase: 'countdown',
          promptOpenedAt: 0,
          claimedBy: null,
          reactionMs: null,
        };
        scheduleMicGrabRound(match);
      } else if (match.gameId === 'royal_cards') {
        const deck = buildShuffledDeck();
        const hands: Record<string, RoyalCard[]> = {};
        for (const p of match.players) {
          hands[p.userId] = deck.splice(0, 3);
        }
        match.royalCards = {
          round: 1,
          totalRounds: 3,
          hands,
          tablePlays: {},
          dealerCard: null,
          lastRoundSummary: null,
        };
      } else if (match.gameId === 'royal_dice') {
        match.royalDice = {
          round: 1,
          totalRounds: 3,
          rolls: {},
          lastRoundSummary: null,
        };
      } else if (match.gameId === 'memory_vault') {
        const runes = ['crown', 'gem', 'swan', 'owl', 'lion', 'eagle', 'star', 'flame'];
        const deck = [...runes, ...runes].sort(() => Math.random() - 0.5);
        match.memoryVault = {
          endsAt: Date.now() + 60000,
          cards: deck.map((rune, index) => ({ index, rune, matchedBy: null })),
          openIndices: [],
          activePlayerIndex: 0,
        };
        match.timerHandle = setInterval(() => {
          if (!match.memoryVault || Date.now() >= match.memoryVault.endsAt) {
            finalizeMatch(match);
          }
        }, 1000);
      } else if (match.gameId === 'word_blitz') {
        const q = QUIZ_BANK[0];
        match.wordBlitz = {
          questionIndex: 0,
          totalQuestions: 5,
          question: { prompt: q.prompt, options: q.options, category: q.category },
          correctIndex: q.correctIndex,
          questionOpenedAt: Date.now(),
          answers: {},
          phase: 'question',
        };
        scheduleQuizReveal(match);
      }

      io.to(`game:${matchId}`).emit('game:state', serializeMatchForClient(match));
      io.emit('game:lobby:updated', listPublicMatches());
    });

    // ASTRA move
    socket.on('game:astra:claim', ({ matchId, cellIndex }: { matchId: string; cellIndex: number }) => {
      const match = liveMatches.get(matchId);
      if (!match || match.status !== 'playing' || !match.astra) return;
      const currentPlayer = match.players[match.astra.turnIndex];
      if (!currentPlayer || currentPlayer.userId !== userId) return;
      if (cellIndex < 0 || cellIndex >= 25 || match.astra.board[cellIndex] !== null) return;

      match.astra.board[cellIndex] = userId;
      const pts = evaluateAstraLineScore(match.astra.board, userId, cellIndex);
      currentPlayer.score += pts;
      match.astra.turnsTaken += 1;
      match.astra.turnIndex = (match.astra.turnIndex + 1) % match.players.length;

      if (match.astra.turnsTaken >= match.astra.maxTurns || match.astra.board.every((c) => c !== null)) {
        finalizeMatch(match);
      } else {
        io.to(`game:${matchId}`).emit('game:state', serializeMatchForClient(match));
      }
    });

    // CHESS move
    socket.on('game:chess:move', ({ matchId, from, to, promotion }: { matchId: string; from: string; to: string; promotion?: string }) => {
      const match = liveMatches.get(matchId);
      if (!match || match.status !== 'playing' || !match.chess) return;

      const chess = new Chess(match.chess.fen);
      const turn = chess.turn(); // 'w' | 'b'
      // If playing 2-player online, enforce turn ownership; if solo practice (blackId === null), allow host to play both sides
      if (match.chess.blackId !== null) {
        if (turn === 'w' && userId !== match.chess.whiteId) return;
        if (turn === 'b' && userId !== match.chess.blackId) return;
      } else if (userId !== match.chess.whiteId) {
        return;
      }

      const now = Date.now();
      const elapsed = now - match.chess.lastMoveAt;
      if (turn === 'w') match.chess.whiteTimeMs = Math.max(0, match.chess.whiteTimeMs - elapsed);
      else match.chess.blackTimeMs = Math.max(0, match.chess.blackTimeMs - elapsed);
      match.chess.lastMoveAt = now;

      if (match.chess.whiteTimeMs <= 0 || match.chess.blackTimeMs <= 0) {
        match.winnerId = match.chess.whiteTimeMs <= 0 ? match.chess.blackId : match.chess.whiteId;
        match.chess.resultReason = 'Time expired';
        finalizeMatch(match);
        return;
      }

      try {
        const move = chess.move({ from, to, promotion: promotion || 'q' });
        if (!move) return;
        match.chess.fen = chess.fen();
        match.chess.moves.push(move.san);

        if (chess.isGameOver()) {
          if (chess.isCheckmate()) {
            const winnerColor = turn;
            match.winnerId = winnerColor === 'w' ? match.chess.whiteId : match.chess.blackId;
            match.chess.resultReason = 'Checkmate';
            const winnerPlayer = match.players.find((p) => p.userId === match.winnerId);
            if (winnerPlayer) winnerPlayer.score = 100;
          } else {
            match.winnerId = null;
            match.chess.resultReason = chess.isStalemate() ? 'Stalemate' : 'Draw';
          }
          finalizeMatch(match);
        } else {
          io.to(`game:${matchId}`).emit('game:state', serializeMatchForClient(match));
        }
      } catch {
        socket.emit('game:error', { error: 'Illegal chess move.' });
      }
    });

    socket.on('game:chess:resign', ({ matchId }: { matchId: string }) => {
      const match = liveMatches.get(matchId);
      if (!match || match.status !== 'playing' || !match.chess) return;
      const other = match.players.find((p) => p.userId !== userId);
      match.winnerId = other ? other.userId : null;
      match.chess.resultReason = 'Resignation';
      if (other) other.score = 100;
      finalizeMatch(match);
    });

    // LUCKY CATCH catch
    socket.on('game:lucky:catch', ({ matchId, itemId }: { matchId: string; itemId: string }) => {
      const match = liveMatches.get(matchId);
      if (!match || match.status !== 'playing' || !match.luckyCatch) return;
      const itemIdx = match.luckyCatch.items.findIndex((it) => it.id === itemId);
      if (itemIdx === -1) return;
      const item = match.luckyCatch.items[itemIdx];
      match.luckyCatch.items.splice(itemIdx, 1);

      const player = match.players.find((p) => p.userId === userId);
      if (player) {
        player.score = Math.max(0, player.score + item.points);
      }
      io.to(`game:${matchId}`).emit('game:state', serializeMatchForClient(match));
    });

    // MIC GRAB claim
    socket.on('game:micgrab:claim', ({ matchId }: { matchId: string }) => {
      const match = liveMatches.get(matchId);
      if (!match || match.status !== 'playing' || !match.micGrab) return;
      if (match.micGrab.phase !== 'open' || match.micGrab.claimedBy !== null) return;

      const reactionMs = Math.max(1, Date.now() - match.micGrab.promptOpenedAt);
      match.micGrab.claimedBy = userId;
      match.micGrab.reactionMs = reactionMs;
      match.micGrab.phase = 'round_end';

      const player = match.players.find((p) => p.userId === userId);
      if (player) {
        const pts = Math.max(20, 120 - Math.floor(reactionMs / 25));
        player.score += pts;
      }

      if (match.timerHandle) clearTimeout(match.timerHandle);
      io.to(`game:${matchId}`).emit('game:state', serializeMatchForClient(match));

      match.timerHandle = setTimeout(() => {
        if (!match.micGrab) return;
        if (match.micGrab.round >= match.micGrab.totalRounds) {
          finalizeMatch(match);
        } else {
          match.micGrab.round += 1;
          match.micGrab.phase = 'countdown';
          match.micGrab.claimedBy = null;
          match.micGrab.reactionMs = null;
          io.to(`game:${matchId}`).emit('game:state', serializeMatchForClient(match));
          scheduleMicGrabRound(match);
        }
      }, 1800);
    });

    // ROYAL CARDS play
    socket.on('game:cards:play', ({ matchId, cardId }: { matchId: string; cardId: string }) => {
      const match = liveMatches.get(matchId);
      if (!match || match.status !== 'playing' || !match.royalCards) return;
      const rc = match.royalCards;
      if (rc.tablePlays[userId]) return;
      const hand = rc.hands[userId];
      if (!hand) return;
      const idx = hand.findIndex((c) => c.id === cardId);
      if (idx === -1) return;

      const [played] = hand.splice(idx, 1);
      rc.tablePlays[userId] = played;

      // In solo mode, Royal Dealer draws a card to compete
      if (match.players.length === 1) {
        const suits: RoyalCard['suit'][] = ['spades', 'hearts', 'diamonds', 'clubs'];
        const rank = 6 + Math.floor(Math.random() * 9); // 6..14
        rc.dealerCard = {
          id: uid('crd'),
          rank,
          label: rankToLabel(rank),
          suit: suits[Math.floor(Math.random() * suits.length)],
        };
      }

      const allPlayed = match.players.every((p) => Boolean(rc.tablePlays[p.userId]));
      if (!allPlayed) {
        io.to(`game:${matchId}`).emit('game:state', serializeMatchForClient(match));
        return;
      }

      // Resolve round
      if (match.players.length === 1 && rc.dealerCard) {
        const p = match.players[0];
        const pCard = rc.tablePlays[p.userId];
        if (pCard.rank > rc.dealerCard.rank) {
          p.score += 50;
          rc.lastRoundSummary = `${p.displayName} beat Royal Dealer (${pCard.label} > ${rc.dealerCard.label}) +50`;
        } else if (pCard.rank === rc.dealerCard.rank) {
          p.score += 20;
          rc.lastRoundSummary = `Draw against Royal Dealer (${pCard.label}) +20`;
        } else {
          rc.lastRoundSummary = `Royal Dealer took the round (${rc.dealerCard.label} > ${pCard.label})`;
        }
      } else {
        const ranked = match.players
          .map((p) => ({ p, card: rc.tablePlays[p.userId] }))
          .sort((a, b) => b.card.rank - a.card.rank);
        const topRank = ranked[0].card.rank;
        const winners = ranked.filter((r) => r.card.rank === topRank);
        for (const w of winners) {
          w.p.score += winners.length > 1 ? 25 : 50;
        }
        rc.lastRoundSummary =
          winners.length > 1
            ? `Tie at ${ranked[0].card.label} (+25 each)`
            : `${winners[0].p.displayName} won round ${rc.round} with ${ranked[0].card.label} (+50)`;
      }

      io.to(`game:${matchId}`).emit('game:state', serializeMatchForClient(match));

      if (rc.round >= rc.totalRounds) {
        setTimeout(() => finalizeMatch(match), 1300);
      } else {
        setTimeout(() => {
          if (match.status !== 'playing' || !match.royalCards) return;
          match.royalCards.round += 1;
          match.royalCards.tablePlays = {};
          match.royalCards.dealerCard = null;
          io.to(`game:${matchId}`).emit('game:state', serializeMatchForClient(match));
        }, 1300);
      }
    });

    // ROYAL DICE roll & lock
    socket.on('game:dice:roll', ({ matchId, reroll }: { matchId: string; reroll?: boolean }) => {
      const match = liveMatches.get(matchId);
      if (!match || match.status !== 'playing' || !match.royalDice) return;
      const rd = match.royalDice;
      const existing = rd.rolls[userId];

      if (reroll) {
        if (!existing || existing.rerolled || existing.locked) return;
        existing.dice = [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];
        existing.rerolled = true;
        existing.locked = true;
      } else if (!existing) {
        const d1 = 1 + Math.floor(Math.random() * 6);
        const d2 = 1 + Math.floor(Math.random() * 6);
        rd.rolls[userId] = { dice: [d1, d2], rerolled: false, locked: false, pointsAwarded: 0 };
      } else if (!existing.locked) {
        existing.locked = true;
      }

      const rollEntry = rd.rolls[userId];
      if (rollEntry.locked) {
        const sum = rollEntry.dice[0] + rollEntry.dice[1];
        const isDouble = rollEntry.dice[0] === rollEntry.dice[1];
        const bonus = (isDouble ? 20 : 0) + (sum === 7 || sum === 11 ? 15 : 0);
        const pts = sum * 3 + bonus;
        rollEntry.pointsAwarded = pts;
        const player = match.players.find((p) => p.userId === userId);
        if (player) player.score += pts;
      }

      const allLocked = match.players.every((p) => rd.rolls[p.userId]?.locked);
      io.to(`game:${matchId}`).emit('game:state', serializeMatchForClient(match));

      if (allLocked) {
        const best = [...match.players].sort((a, b) => (rd.rolls[b.userId]?.pointsAwarded || 0) - (rd.rolls[a.userId]?.pointsAwarded || 0))[0];
        rd.lastRoundSummary = `${best.displayName} led round ${rd.round} (+${rd.rolls[best.userId]?.pointsAwarded || 0} pts)`;
        if (rd.round >= rd.totalRounds) {
          setTimeout(() => finalizeMatch(match), 1200);
        } else {
          setTimeout(() => {
            if (match.status !== 'playing' || !match.royalDice) return;
            match.royalDice.round += 1;
            match.royalDice.rolls = {};
            io.to(`game:${matchId}`).emit('game:state', serializeMatchForClient(match));
          }, 1200);
        }
      }
    });

    // RUNE MEMORY flip
    socket.on('game:memory:flip', ({ matchId, cardIndex }: { matchId: string; cardIndex: number }) => {
      const match = liveMatches.get(matchId);
      if (!match || match.status !== 'playing' || !match.memoryVault) return;
      const mv = match.memoryVault;
      const activePlayer = match.players[mv.activePlayerIndex];
      if (!activePlayer || activePlayer.userId !== userId) return;
      if (mv.openIndices.length >= 2) return;
      const card = mv.cards[cardIndex];
      if (!card || card.matchedBy !== null || mv.openIndices.includes(cardIndex)) return;

      mv.openIndices.push(cardIndex);
      io.to(`game:${matchId}`).emit('game:state', serializeMatchForClient(match));

      if (mv.openIndices.length === 2) {
        const [i1, i2] = mv.openIndices;
        const c1 = mv.cards[i1];
        const c2 = mv.cards[i2];
        if (c1.rune === c2.rune) {
          c1.matchedBy = userId;
          c2.matchedBy = userId;
          activePlayer.score += 30;
          mv.openIndices = [];
          io.to(`game:${matchId}`).emit('game:state', serializeMatchForClient(match));
          if (mv.cards.every((c) => c.matchedBy !== null)) {
            finalizeMatch(match);
          }
        } else {
          setTimeout(() => {
            if (!match.memoryVault || match.status !== 'playing') return;
            match.memoryVault.openIndices = [];
            match.memoryVault.activePlayerIndex = (match.memoryVault.activePlayerIndex + 1) % match.players.length;
            io.to(`game:${matchId}`).emit('game:state', serializeMatchForClient(match));
          }, 700);
        }
      }
    });

    // ROYAL QUIZ BLITZ answer
    socket.on('game:quiz:answer', ({ matchId, choiceIndex }: { matchId: string; choiceIndex: number }) => {
      const match = liveMatches.get(matchId);
      if (!match || match.status !== 'playing' || !match.wordBlitz) return;
      const wb = match.wordBlitz;
      if (wb.phase !== 'question' || wb.answers[userId]) return;

      const elapsedSec = (Date.now() - wb.questionOpenedAt) / 1000;
      const correct = choiceIndex === wb.correctIndex;
      const speedBonus = correct ? Math.max(0, Math.round((10 - elapsedSec) * 2)) : 0;
      const points = correct ? 25 + speedBonus : 0;

      wb.answers[userId] = { choiceIndex, correct, points };
      const player = match.players.find((p) => p.userId === userId);
      if (player) player.score += points;

      io.to(`game:${matchId}`).emit('game:state', serializeMatchForClient(match));

      const allAnswered = match.players.every((p) => Boolean(wb.answers[p.userId]));
      if (allAnswered) {
        if (match.timerHandle) clearTimeout(match.timerHandle);
        revealAndAdvanceQuiz(match);
      }
    });

    socket.on('disconnect', () => {
      const prevRoom = socketRoomMap.get(socket.id);
      if (prevRoom) {
        leaveRoomSocket(socket, prevRoom);
      }
      const set = onlineUserSockets.get(userId);
      if (set) {
        set.delete(socket.id);
        if (set.size === 0) onlineUserSockets.delete(userId);
      }
      broadcastOnlinePresence();
    });
  });

  function scheduleMicGrabRound(match: LiveMatch) {
    const delayMs = 1500 + Math.floor(Math.random() * 2200);
    match.timerHandle = setTimeout(() => {
      if (!match.micGrab || match.status !== 'playing') return;
      match.micGrab.phase = 'open';
      match.micGrab.promptOpenedAt = Date.now();
      io.to(`game:${match.id}`).emit('game:state', serializeMatchForClient(match));

      // Auto-advance if nobody grabs within 4 seconds
      match.timerHandle = setTimeout(() => {
        if (!match.micGrab || match.status !== 'playing' || match.micGrab.phase !== 'open') return;
        match.micGrab.phase = 'round_end';
        io.to(`game:${match.id}`).emit('game:state', serializeMatchForClient(match));
        match.timerHandle = setTimeout(() => {
          if (!match.micGrab) return;
          if (match.micGrab.round >= match.micGrab.totalRounds) finalizeMatch(match);
          else {
            match.micGrab.round += 1;
            match.micGrab.phase = 'countdown';
            match.micGrab.claimedBy = null;
            match.micGrab.reactionMs = null;
            io.to(`game:${match.id}`).emit('game:state', serializeMatchForClient(match));
            scheduleMicGrabRound(match);
          }
        }, 1500);
      }, 4000);
    }, delayMs);
  }

  function scheduleQuizReveal(match: LiveMatch) {
    match.timerHandle = setTimeout(() => {
      revealAndAdvanceQuiz(match);
    }, 12000);
  }

  function revealAndAdvanceQuiz(match: LiveMatch) {
    if (!match.wordBlitz || match.status !== 'playing') return;
    match.wordBlitz.phase = 'reveal';
    io.to(`game:${match.id}`).emit('game:state', serializeMatchForClient(match));

    match.timerHandle = setTimeout(() => {
      if (!match.wordBlitz || match.status !== 'playing') return;
      const nextIdx = match.wordBlitz.questionIndex + 1;
      if (nextIdx >= match.wordBlitz.totalQuestions) {
        finalizeMatch(match);
      } else {
        const q = QUIZ_BANK[nextIdx % QUIZ_BANK.length];
        match.wordBlitz = {
          questionIndex: nextIdx,
          totalQuestions: match.wordBlitz.totalQuestions,
          question: { prompt: q.prompt, options: q.options, category: q.category },
          correctIndex: q.correctIndex,
          questionOpenedAt: Date.now(),
          answers: {},
          phase: 'question',
        };
        io.to(`game:${match.id}`).emit('game:state', serializeMatchForClient(match));
        scheduleQuizReveal(match);
      }
    }, 1800);
  }

  function leaveRoomSocket(socket: Socket, roomId: string) {
    socket.leave(`room:${roomId}`);
    socketRoomMap.delete(socket.id);
    const uidLeft = socket.data.userId as string;

    // Check if user still has another socket in this room
    const roomSockets = io.sockets.adapter.rooms.get(`room:${roomId}`);
    let stillInRoom = false;
    if (roomSockets) {
      for (const sid of roomSockets) {
        const s = io.sockets.sockets.get(sid);
        if (s?.data.userId === uidLeft) {
          stillInRoom = true;
          break;
        }
      }
    }
    if (!stillInRoom) {
      db.prepare('UPDATE room_members SET seat_index = NULL, mic_requested = 0 WHERE room_id = ? AND user_id = ?').run(
        roomId,
        uidLeft
      );
      roomSpeakingMap.get(roomId)?.delete(uidLeft);
      io.to(`room:${roomId}`).emit('webrtc:peer-left', { userId: uidLeft, socketId: socket.id });
    }
    const detail = buildRoomDetail(roomId);
    if (detail) io.to(`room:${roomId}`).emit('room:state', detail);
    io.emit('rooms:list:dirty');
  }

  return io;
}

function rankToLabel(rank: number): string {
  if (rank === 14) return 'A';
  if (rank === 13) return 'K';
  if (rank === 12) return 'Q';
  if (rank === 11) return 'J';
  return String(rank);
}

function buildShuffledDeck(): RoyalCard[] {
  const suits: RoyalCard['suit'][] = ['spades', 'hearts', 'diamonds', 'clubs'];
  const cards: RoyalCard[] = [];
  for (const suit of suits) {
    for (let rank = 2; rank <= 14; rank++) {
      cards.push({ id: uid('crd'), rank, label: rankToLabel(rank), suit });
    }
  }
  return cards.sort(() => Math.random() - 0.5);
}

const QUIZ_BANK = [
  {
    category: 'Chess & Strategy',
    prompt: 'Which chess piece can jump over other pieces on the board?',
    options: ['Knight', 'Bishop', 'Rook', 'Queen'],
    correctIndex: 0,
  },
  {
    category: 'Cosmos',
    prompt: 'Which planet in our solar system has the most moons confirmed?',
    options: ['Mars', 'Saturn', 'Venus', 'Neptune'],
    correctIndex: 1,
  },
  {
    category: 'Gaming Lore',
    prompt: 'In standard playing cards, which suit is traditionally ranked highest in Bridge?',
    options: ['Clubs', 'Diamonds', 'Hearts', 'Spades'],
    correctIndex: 3,
  },
  {
    category: 'Royal Trivia',
    prompt: 'How many squares are on a standard 8x8 chessboard?',
    options: ['48', '56', '64', '72'],
    correctIndex: 2,
  },
  {
    category: 'Audio & Stage',
    prompt: 'Which protocol enables peer-to-peer real-time voice audio inside browsers?',
    options: ['WebRTC', 'SMTP', 'FTP', 'IMAP'],
    correctIndex: 0,
  },
  {
    category: 'Luck & Dice',
    prompt: 'When rolling two 6-sided dice, which sum has the highest probability?',
    options: ['6', '7', '8', '12'],
    correctIndex: 1,
  },
];

function isRoomHostOrMod(roomId: string, userId: string): boolean {
  const room = db.prepare('SELECT owner_id FROM rooms WHERE id = ?').get(roomId) as { owner_id: string } | undefined;
  if (room?.owner_id === userId) return true;
  const member = db
    .prepare('SELECT role FROM room_members WHERE room_id = ? AND user_id = ?')
    .get(roomId, userId) as { role: string } | undefined;
  if (member?.role === 'owner' || member?.role === 'moderator') return true;
  const user = db.prepare('SELECT role FROM users WHERE id = ?').get(userId) as { role: string } | undefined;
  return user?.role === 'admin';
}
