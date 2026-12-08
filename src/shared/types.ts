export type UserRole = 'user' | 'moderator' | 'admin';

export interface PublicUser {
  id: string;
  username: string;
  email?: string;
  role: UserRole;
  coins: number;
  xp: number;
  level: number;
  isSuspended: boolean;
  suspendedReason?: string | null;
  loginStreak: number;
  lastDailyClaim?: string | null;
  createdAt: string;
  displayName: string;
  avatarUrl: string;
  avatarFrame: string;
  bio: string;
  badges: string[];
  voiceStatus: string;
  isOnline?: boolean;
  followersCount?: number;
  followingCount?: number;
  friendsCount?: number;
}

export interface RoomSummary {
  id: string;
  title: string;
  description: string;
  category: string;
  ownerId: string;
  ownerName: string;
  ownerAvatar: string;
  isPrivate: boolean;
  hasPassword: boolean;
  backgroundKey: string;
  seatCount: number;
  isActive: boolean;
  onlineCount: number;
  speakersCount: number;
  createdAt: string;
}

export interface RoomSeat {
  seatIndex: number;
  userId: string | null;
  username?: string;
  displayName?: string;
  avatarUrl?: string;
  avatarFrame?: string;
  role?: 'owner' | 'moderator' | 'member';
  isMuted?: boolean;
  isSpeaking?: boolean;
  level?: number;
}

export interface RoomMemberInfo {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  avatarFrame: string;
  level: number;
  role: 'owner' | 'moderator' | 'member';
  seatIndex: number | null;
  isMuted: boolean;
  micRequested: boolean;
  joinedAt: string;
}

export interface RoomDetail extends RoomSummary {
  members: RoomMemberInfo[];
  seats: RoomSeat[];
}

export interface ChatMessage {
  id: string;
  channelType: 'room' | 'dm' | 'group';
  channelId: string;
  senderId: string;
  senderName: string;
  senderAvatar: string;
  senderLevel: number;
  recipientId?: string | null;
  content: string;
  messageType: 'text' | 'gift' | 'system' | 'emoji';
  createdAt: string;
}

export interface GiftItem {
  id: string;
  name: string;
  description: string;
  price: number;
  category: 'classic' | 'royal' | 'luxury' | 'battle';
  animationType: 'float' | 'burst' | 'crown' | 'comet';
  iconKey: string;
  imageUrl?: string;
  isActive: boolean;
}

export interface GiftTransaction {
  id: string;
  giftId: string;
  giftName: string;
  iconKey: string;
  imageUrl?: string;
  animationType: string;
  senderId: string;
  senderName: string;
  senderAvatar: string;
  recipientId: string;
  recipientName: string;
  roomId?: string | null;
  battleId?: string | null;
  quantity: number;
  totalCoins: number;
  createdAt: string;
}

export const ANIMAL_GIFT_MEDIA: Record<string, { label: string; species: string; imageUrl: string }> = {
  swan: {
    label: 'Velvet Swan',
    species: '3D Bird · Crystal Swan',
    imageUrl: '/src/assets/images/gift_3d_swan_1796745255115.jpg',
  },
  owl: {
    label: 'Astral Owl',
    species: '3D Bird · Sapphire Owl',
    imageUrl: '/src/assets/images/gift_3d_owl_1796745253522.jpg',
  },
  peacock: {
    label: 'Amethyst Peacock',
    species: '3D Bird · Jeweled Peacock',
    imageUrl: '/src/assets/images/gift_3d_peacock_1796745255430.jpg',
  },
  eagle: {
    label: 'Sovereign Eagle',
    species: '3D Bird · Golden Eagle',
    imageUrl: '/src/assets/images/gift_3d_eagle_1796745255401.jpg',
  },
  lion: {
    label: 'Imperial Lion',
    species: '3D Animal · Crowned Lion',
    imageUrl: '/src/assets/images/gift_3d_lion_1796745256352.jpg',
  },
  phoenix: {
    label: 'Royal Phoenix',
    species: '3D Mythic Bird · Phoenix',
    imageUrl: '/src/assets/images/gift_3d_phoenix_1796745255189.jpg',
  },
};

export interface PkBattle {
  id: string;
  roomId?: string | null;
  title: string;
  challengerId: string;
  challengerName: string;
  challengerAvatar: string;
  opponentId: string;
  opponentName: string;
  opponentAvatar: string;
  challengerScore: number;
  opponentScore: number;
  durationSec: number;
  status: 'pending' | 'active' | 'completed' | 'cancelled';
  winnerId?: string | null;
  startedAt?: string | null;
  endedAt?: string | null;
  createdAt: string;
}

export type GameId =
  | 'astra'
  | 'chess'
  | 'lucky_catch'
  | 'mic_grab'
  | 'royal_cards'
  | 'royal_dice'
  | 'memory_vault'
  | 'word_blitz';

export interface GameCatalogItem {
  id: GameId;
  name: string;
  description: string;
  category: string;
  minPlayers: number;
  maxPlayers: number;
  rewardCoins: number;
  isEnabled: boolean;
}

export const GAME_MEDIA: Record<GameId, string> = {
  astra: '/src/assets/images/game_astra_art_1796742297815.jpg',
  chess: '/src/assets/images/game_chess_art_1796742297799.jpg',
  lucky_catch: '/src/assets/images/game_lucky_mic_art_1796742298118.jpg',
  mic_grab: '/src/assets/images/game_lucky_mic_art_1796742298118.jpg',
  royal_cards: '/src/assets/images/game_card_duel_1796749974630.jpg',
  royal_dice: '/src/assets/images/game_dice_arena_1796749974708.jpg',
  memory_vault: '/src/assets/images/game_rune_puzzle_1796749974540.jpg',
  word_blitz: '/src/assets/images/game_quiz_blitz_1796749975575.jpg',
};

export interface GameResultItem {
  id: string;
  gameId: string;
  gameName?: string;
  roomId?: string | null;
  players: { userId: string; displayName: string; score?: number }[];
  winnerId?: string | null;
  winnerName?: string | null;
  scores: Record<string, number>;
  durationSec: number;
  createdAt: string;
}

export interface FriendRelation {
  id: string;
  userId: string;
  friendId: string;
  status: 'pending' | 'accepted' | 'rejected';
  createdAt: string;
  peer: {
    id: string;
    username: string;
    displayName: string;
    avatarUrl: string;
    avatarFrame: string;
    level: number;
    voiceStatus: string;
    isOnline: boolean;
  };
  direction: 'incoming' | 'outgoing';
}

export interface NotificationItem {
  id: string;
  userId: string;
  type: string;
  title: string;
  body: string;
  linkTab?: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface CoinTransaction {
  id: string;
  userId: string;
  amount: number;
  type: string;
  description: string;
  createdAt: string;
}

export interface MissionItem {
  key: string;
  title: string;
  description: string;
  rewardCoins: number;
  rewardXp: number;
  progress: number;
  target: number;
  claimed: boolean;
}

export interface AchievementItem {
  key: string;
  title: string;
  description: string;
  rewardCoins: number;
  unlocked: boolean;
  unlockedAt?: string | null;
}

export interface ShopItem {
  id: string;
  name: string;
  description: string;
  type: 'frame' | 'badge' | 'room_theme';
  price: number;
  assetKey: string;
  owned?: boolean;
}

export interface ReportItem {
  id: string;
  reporterId: string;
  reporterName: string;
  targetType: 'user' | 'room' | 'message';
  targetId: string;
  reason: string;
  status: 'open' | 'resolved' | 'dismissed';
  resolvedBy?: string | null;
  resolutionNote?: string | null;
  createdAt: string;
}

export interface AnnouncementItem {
  id: string;
  title: string;
  content: string;
  createdBy: string;
  isActive: boolean;
  createdAt: string;
}

export interface ActivityLogItem {
  id: string;
  actorId: string;
  actorName?: string;
  action: string;
  target: string;
  details: string;
  createdAt: string;
}

export interface RankingEntry {
  rank: number;
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  avatarFrame: string;
  level: number;
  xp: number;
  coins: number;
  metricValue: number;
  metricLabel: string;
  isOnline: boolean;
}

export interface RankingsPayload {
  topPlayers: RankingEntry[];
  topGifters: RankingEntry[];
  topWinners: RankingEntry[];
  topWealth: RankingEntry[];
}

export type AppTab = 'home' | 'rooms' | 'games' | 'rankings' | 'pk' | 'chat' | 'friends' | 'rewards' | 'profile' | 'admin';

export const ROOM_BACKGROUNDS: Record<string, { label: string; imageUrl?: string; gradient: string }> = {
  throne: {
    label: 'Imperial Velvet Hall',
    imageUrl: '/src/assets/images/room_bg_throne_1796742296509.jpg',
    gradient: 'from-[#1B102E] via-[#0D0916] to-[#07060B]',
  },
  aurora: {
    label: 'Starlight Terrace',
    imageUrl: '/src/assets/images/room_bg_aurora_1796742297940.jpg',
    gradient: 'from-[#13142C] via-[#0B0A1A] to-[#07060B]',
  },
  obsidian: {
    label: 'Obsidian Sanctum',
    gradient: 'from-[#161124] via-[#0C0914] to-[#07060B]',
  },
  amethyst: {
    label: 'Amethyst Crown Lounge',
    gradient: 'from-[#26123B] via-[#120B1E] to-[#07060B]',
  },
};
