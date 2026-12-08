import React, { useState } from 'react';
import {
  ArrowRight,
  CheckSquare,
  Crown,
  Gamepad2,
  Mic,
  ShoppingBag,
  Swords,
  Trophy,
  Users,
} from 'lucide-react';
import { Avatar } from './Avatar.tsx';
import { GiftIcon } from './GiftIcon.tsx';
import {
  GAME_MEDIA,
  ROOM_BACKGROUNDS,
  type ActivityLogItem,
  type AnnouncementItem,
  type AppTab,
  type GameCatalogItem,
  type GiftTransaction,
  type PublicUser,
  type RoomSummary,
} from '../shared/types.ts';

interface HomeHubMeta {
  topPlayerName: string | null;
  topPlayerLevel: number | null;
  pendingFriendRequests: number;
  readyTasksCount: number;
  shopItemsCount: number;
}

interface HomeViewProps {
  currentUser: PublicUser | null;
  onlineUsers: PublicUser[];
  rooms: RoomSummary[];
  games: GameCatalogItem[];
  announcements: AnnouncementItem[];
  recentActivities: ActivityLogItem[];
  recentGifts: GiftTransaction[];
  hubMeta?: HomeHubMeta;
  onNavigate: (tab: AppTab, rewardsSection?: 'tasks' | 'shop') => void;
  onJoinRoom: (room: RoomSummary) => void;
  onOpenGame: (gameId: GameCatalogItem['id']) => void;
  onInspectUser: (userId: string) => void;
  onOpenAuth: () => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  currentUser,
  onlineUsers,
  rooms,
  games,
  announcements,
  recentActivities,
  recentGifts,
  hubMeta,
  onNavigate,
  onJoinRoom,
  onOpenGame,
  onInspectUser,
  onOpenAuth,
}) => {
  const [gameCategory, setGameCategory] = useState<string>('All');

  const categories = ['All', ...Array.from(new Set(games.map((g) => g.category)))];
  const filteredGames = gameCategory === 'All' ? games : games.filter((g) => g.category === gameCategory);

  const hubItems = [
    {
      id: 'ranking',
      label: 'Ranking',
      detail: hubMeta?.topPlayerName ? `#1 ${hubMeta.topPlayerName}` : 'Leaderboards',
      icon: Trophy,
      accent: 'text-amber-300',
      iconBg: 'bg-amber-500/15 border-amber-400/25',
      onClick: () => onNavigate('rankings'),
    },
    {
      id: 'task',
      label: 'Task',
      detail:
        currentUser && hubMeta?.readyTasksCount
          ? `${hubMeta.readyTasksCount} ready`
          : 'Daily Missions',
      icon: CheckSquare,
      accent: 'text-emerald-300',
      iconBg: 'bg-emerald-500/15 border-emerald-400/25',
      onClick: () => onNavigate('rewards', 'tasks'),
    },
    {
      id: 'friends',
      label: 'Friends',
      detail:
        currentUser && hubMeta?.pendingFriendRequests
          ? `${hubMeta.pendingFriendRequests} pending`
          : `${onlineUsers.length} online`,
      icon: Users,
      accent: 'text-sky-300',
      iconBg: 'bg-sky-500/15 border-sky-400/25',
      onClick: () => onNavigate('friends'),
    },
    {
      id: 'shops',
      label: 'Shops',
      detail: hubMeta?.shopItemsCount ? `${hubMeta.shopItemsCount} items` : 'Royal Store',
      icon: ShoppingBag,
      accent: 'text-purple-300',
      iconBg: 'bg-purple-500/15 border-purple-400/25',
      onClick: () => onNavigate('rewards', 'shop'),
    },
  ];

  return (
    <div className="space-y-8">
      {/* Announcement Strip */}
      {announcements.length > 0 && (
        <div className="rounded-2xl bg-[#130E20] border border-purple-400/20 px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-amber-300 mb-0.5">
              Announcement · {announcements[0].title}
            </div>
            <p className="text-sm text-slate-300 truncate">{announcements[0].content}</p>
          </div>
          <button
            onClick={() => onNavigate('rewards', 'tasks')}
            className="text-xs font-semibold text-purple-300 hover:text-white whitespace-nowrap shrink-0 inline-flex items-center gap-1"
          >
            Open Tasks <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Hero Stage Banner + Quick Stats */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-8 relative overflow-hidden rounded-3xl border border-purple-400/20 bg-[#120D1D] min-h-[240px] flex flex-col justify-end p-6 sm:p-8">
          <img
            src="/src/assets/images/royal_hero_banner_1796742296534.jpg"
            alt="Royal Life Voice Gaming Lounge"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-55"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#07060B] via-[#0B0814]/75 to-transparent" />
          <div className="relative z-10 max-w-xl">
            <div className="text-xs font-medium text-purple-300 mb-2">
              Voice-First Social Arena · Live WebRTC Audio · Multiplayer Arcade
            </div>
            <h1 className="font-display text-2xl sm:text-4xl font-bold text-white leading-tight [text-wrap:balance] mb-3">
              Play, Speak &amp; Climb the Ranks
            </h1>
            <p className="text-sm text-slate-300 mb-5 leading-relaxed">
              Join live voice stages, complete daily tasks, connect with friends, and compete across 8 distinct game genres.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={() => onNavigate('rooms')}
                className="h-11 px-5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-2"
              >
                <Mic className="w-4 h-4" /> Enter Voice Rooms
              </button>
              {!currentUser ? (
                <button
                  onClick={onOpenAuth}
                  className="h-11 px-5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  Create Account · 1,500 Coins
                </button>
              ) : (
                <button
                  onClick={() => onNavigate('pk')}
                  className="h-11 px-5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-2"
                >
                  <Swords className="w-4 h-4 text-amber-300" /> PK Arena
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Live Players Online */}
        <div className="lg:col-span-4 rounded-3xl bg-[#110D1B] border border-white/10 p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-white">Online Now</h2>
              <span className="text-xs font-mono-num text-emerald-300">{onlineUsers.length} live</span>
            </div>

            {onlineUsers.length === 0 ? (
              <div className="py-7 text-center">
                <p className="text-xs text-slate-400 mb-3">
                  Sign in to appear live in the player hall and squad up.
                </p>
                {!currentUser && (
                  <button
                    onClick={onOpenAuth}
                    className="h-9 px-4 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white"
                  >
                    Sign In
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-2 max-h-[168px] overflow-y-auto pr-1">
                {onlineUsers.slice(0, 6).map((u) => (
                  <button
                    key={u.id}
                    onClick={() => onInspectUser(u.id)}
                    className="w-full flex items-center justify-between p-2 rounded-xl bg-[#181326] hover:bg-[#211A35] border border-white/5 transition-colors text-left"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar name={u.displayName} src={u.avatarUrl} frame={u.avatarFrame} size="sm" online />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate">{u.displayName}</div>
                        <div className="text-[11px] text-slate-400 truncate">Lv.{u.level} · {u.voiceStatus}</div>
                      </div>
                    </div>
                    <span className="text-[11px] font-mono-num text-purple-300 shrink-0">{u.id}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="pt-3 mt-3 border-t border-white/10 grid grid-cols-3 gap-2 text-center">
            <div>
              <div className="text-base font-bold font-mono-num text-white">{rooms.length}</div>
              <div className="text-[11px] text-slate-400">Rooms</div>
            </div>
            <div>
              <div className="text-base font-bold font-mono-num text-white">{games.length}</div>
              <div className="text-[11px] text-slate-400">Games</div>
            </div>
            <div>
              <div className="text-base font-bold font-mono-num text-amber-300">
                {currentUser ? currentUser.coins.toLocaleString() : '—'}
              </div>
              <div className="text-[11px] text-slate-400">Coins</div>
            </div>
          </div>
        </div>
      </section>

      {/* 4-Column Quick Hub Strip: Ranking · Task · Friends · Shops */}
      <section aria-label="Quick Hub">
        <div className="grid grid-cols-4 gap-2.5 sm:gap-4">
          {hubItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={item.onClick}
                className="group min-h-[84px] rounded-2xl bg-[#110D1B] hover:bg-[#191329] border border-white/10 hover:border-purple-400/40 px-2.5 py-3.5 sm:px-5 sm:py-4 flex flex-col sm:flex-row items-center sm:items-center justify-center sm:justify-start gap-2 sm:gap-4 transition-colors text-center sm:text-left"
              >
                <div
                  className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 transition-transform group-hover:scale-105 ${item.iconBg}`}
                >
                  <Icon className={`w-5 h-5 ${item.accent}`} />
                </div>
                <div className="min-w-0">
                  <div className="text-xs sm:text-base font-semibold text-white whitespace-nowrap">
                    {item.label}
                  </div>
                  <div className="hidden sm:block text-xs text-slate-400 truncate mt-0.5">
                    {item.detail}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Different Types of Games Hub */}
      <section>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-4">
          <div>
            <h2 className="text-xl font-semibold text-white">Games Arcade</h2>
            <p className="text-xs text-slate-400">
              Different types of multiplayer &amp; solo games — Strategy, Board, Card, Dice, Arcade, Party, Puzzle &amp; Trivia
            </p>
          </div>

          <div className="flex items-center gap-3 overflow-x-auto pb-1">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#110D1B] border border-white/10">
              {categories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setGameCategory(cat)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    gameCategory === cat
                      ? 'bg-purple-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
            <button
              onClick={() => onNavigate('games')}
              className="text-xs font-semibold text-purple-300 hover:text-white whitespace-nowrap shrink-0 inline-flex items-center gap-1"
            >
              All Lobbies <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {filteredGames.map((game) => (
            <button
              key={game.id}
              onClick={() => onOpenGame(game.id)}
              className="group text-left rounded-2xl bg-[#110D1B] border border-white/10 overflow-hidden hover:border-purple-400/45 transition-colors flex flex-col"
            >
              <div className="relative h-36 bg-[#181229] overflow-hidden">
                <img
                  src={GAME_MEDIA[game.id] || GAME_MEDIA.astra}
                  alt={game.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover opacity-85 group-hover:scale-105 transition-transform duration-300"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#110D1B] via-transparent to-transparent" />
                <div className="absolute bottom-2.5 left-4 right-4 flex items-center justify-between text-xs text-slate-200">
                  <span className="font-medium">{game.category}</span>
                  <span className="font-mono-num text-amber-300">+{game.rewardCoins} coins</span>
                </div>
              </div>

              <div className="p-4 flex-1 flex flex-col justify-between">
                <div>
                  <h3 className="text-base font-semibold text-white mb-1 flex items-center gap-2">
                    <Gamepad2 className="w-4 h-4 text-purple-400 shrink-0" />
                    <span className="truncate">{game.name}</span>
                  </h3>
                  <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed">{game.description}</p>
                </div>
                <div className="mt-3 pt-2.5 border-t border-white/5 flex items-center justify-between text-xs">
                  <span className="text-slate-400 font-mono-num">
                    {game.minPlayers}–{game.maxPlayers} players
                  </span>
                  <span className="text-purple-300 font-semibold group-hover:text-white inline-flex items-center gap-1">
                    Play <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Featured Voice Rooms */}
      <section>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-xl font-semibold text-white">Live Voice Rooms</h2>
            <p className="text-xs text-slate-400">Join a live audio stage or host your own lounge</p>
          </div>
          <button
            onClick={() => onNavigate('rooms')}
            className="text-sm font-medium text-purple-300 hover:text-white whitespace-nowrap inline-flex items-center gap-1"
          >
            View All <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {rooms.slice(0, 3).map((room) => {
            const bg = ROOM_BACKGROUNDS[room.backgroundKey] || ROOM_BACKGROUNDS.throne;
            return (
              <div
                key={room.id}
                className="group rounded-2xl bg-[#110D1B] border border-white/10 overflow-hidden flex flex-col justify-between hover:border-purple-400/40 transition-colors"
              >
                <div className={`relative h-28 bg-gradient-to-br ${bg.gradient} p-4 flex flex-col justify-between`}>
                  {bg.imageUrl && (
                    <img
                      src={bg.imageUrl}
                      alt={room.title}
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover opacity-50 group-hover:scale-105 transition-transform duration-300"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#110D1B] via-[#110D1B]/35 to-transparent" />
                  <div className="relative z-10 flex items-center justify-between text-xs text-slate-200">
                    <span className="font-medium">{room.category}</span>
                    <span className="font-mono-num">
                      {room.onlineCount} listening · {room.speakersCount}/{room.seatCount} seats
                    </span>
                  </div>
                  <div className="relative z-10">
                    <h3 className="text-base font-semibold text-white truncate">{room.title}</h3>
                  </div>
                </div>

                <div className="p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar name={room.ownerName} src={room.ownerAvatar} size="sm" />
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-200 truncate">{room.ownerName}</div>
                      <div className="text-xs text-slate-400 truncate">
                        {room.isPrivate ? 'Private Room' : 'Public Lounge'}
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => onJoinRoom(room)}
                    className="h-10 px-4 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors"
                  >
                    Join Room
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Recent Activities & Recent Gifts */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-[#110D1B] border border-white/10 p-5">
          <h3 className="text-base font-semibold text-white mb-4">Recent Platform Activity</h3>
          {recentActivities.length === 0 ? (
            <p className="text-sm text-slate-400 py-4">No recent activity yet. Join a room or start a match!</p>
          ) : (
            <div className="divide-y divide-white/5">
              {recentActivities.slice(0, 5).map((act) => (
                <div key={act.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <span className="font-medium text-white">{act.actorName}</span>{' '}
                    <span className="text-slate-400">{act.action.replace(/_/g, ' ')}</span>{' '}
                    {act.details && <span className="text-purple-300">· {act.details}</span>}
                  </div>
                  <span className="text-xs text-slate-500 font-mono-num shrink-0">
                    {new Date(act.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl bg-[#110D1B] border border-white/10 p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold text-white flex items-center gap-2">
              <Crown className="w-4 h-4 text-amber-400" /> Recent Royal Gifts
            </h3>
            <button onClick={() => onNavigate('pk')} className="text-xs text-purple-300 hover:text-white">
              Gift Gallery
            </button>
          </div>
          {recentGifts.length === 0 ? (
            <p className="text-sm text-slate-400 py-4">No gifts sent yet. Support a speaker in any voice room!</p>
          ) : (
            <div className="divide-y divide-white/5">
              {recentGifts.slice(0, 5).map((g) => (
                <div key={g.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <GiftIcon iconKey={g.iconKey} imageUrl={g.imageUrl} name={g.giftName} className="w-10 h-10 shrink-0" />
                    <div className="min-w-0 text-sm">
                      <span className="font-medium text-white">{g.senderName}</span>{' '}
                      <span className="text-slate-400">sent {g.quantity}× {g.giftName} to</span>{' '}
                      <span className="font-medium text-purple-300">{g.recipientName}</span>
                    </div>
                  </div>
                  <span className="text-xs font-mono-num text-amber-300 shrink-0">{g.totalCoins}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
