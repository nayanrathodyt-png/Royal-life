import React, { useEffect, useState } from 'react';
import {
  Bell,
  Coins,
  Crown,
  Gamepad2,
  Home,
  MessageSquare,
  Mic,
  Shield,
  Swords,
  Trophy,
  User,
  Users,
} from 'lucide-react';
import { apiFetch, connectSocket, disconnectSocket, getSocket, setAuthToken } from './lib/api.ts';
import { Avatar } from './components/Avatar.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { GiftAnimationOverlay } from './components/GiftIcon.tsx';
import { HomeView } from './components/HomeView.tsx';
import { VoiceRoomView } from './components/VoiceRoomView.tsx';
import { GiftsPkView } from './components/GiftsPkView.tsx';
import { GamesView } from './components/GamesView.tsx';
import { RankingsView } from './components/RankingsView.tsx';
import { ChatView } from './components/ChatView.tsx';
import { FriendsView } from './components/FriendsView.tsx';
import { RewardsView } from './components/RewardsView.tsx';
import { ProfileView, UserInspectorModal } from './components/ProfileView.tsx';
import { AdminView } from './components/AdminView.tsx';
import type {
  ActivityLogItem,
  AnnouncementItem,
  AppTab,
  GameCatalogItem,
  GiftTransaction,
  NotificationItem,
  PublicUser,
  RoomDetail,
  RoomSummary,
} from './shared/types.ts';

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [currentUser, setCurrentUser] = useState<PublicUser | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  // Platform data
  const [onlineUsers, setOnlineUsers] = useState<PublicUser[]>([]);
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [activeRoom, setActiveRoom] = useState<RoomDetail | null>(null);
  const [games, setGames] = useState<GameCatalogItem[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [recentActivities, setRecentActivities] = useState<ActivityLogItem[]>([]);
  const [recentGifts, setRecentGifts] = useState<GiftTransaction[]>([]);

  // Notifications & Gift animations
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [showNotifs, setShowNotifs] = useState(false);
  const [giftOverlays, setGiftOverlays] = useState<GiftTransaction[]>([]);

  // Cross-tab focus targets
  const [selectedGameId, setSelectedGameId] = useState<GameCatalogItem['id'] | null>(null);
  const [dmUserId, setDmUserId] = useState<string | null>(null);
  const [inspectedUserId, setInspectedUserId] = useState<string | null>(null);
  const [rewardsSection, setRewardsSection] = useState<'tasks' | 'shop'>('tasks');
  const [hubMeta, setHubMeta] = useState<any>(undefined);

  async function loadHomeData() {
    try {
      const data = await apiFetch<any>('/api/home');
      setOnlineUsers(data.onlineUsers || []);
      setRooms(data.rooms || []);
      setGames(data.games || []);
      setAnnouncements(data.announcements || []);
      setRecentActivities(data.recentActivities || []);
      setRecentGifts(data.recentGifts || []);
      setHubMeta(data.hubMeta);
    } catch {
      // ignore transient error
    }
  }

  async function loadNotifications() {
    if (!currentUser) return;
    try {
      const res = await apiFetch<{ notifications: NotificationItem[] }>('/api/notifications');
      setNotifications(res.notifications);
    } catch {
      // ignore
    }
  }

  async function refreshCurrentUser() {
    if (!currentUser) return;
    try {
      const res = await apiFetch<{ user: PublicUser }>('/api/auth/me');
      setCurrentUser(res.user);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    loadHomeData();
  }, []);

  useEffect(() => {
    if (!currentUser) return;
    loadNotifications();
    const socket = getSocket();
    if (!socket) return;

    const onPresence = (users: PublicUser[]) => setOnlineUsers(users);
    const onRoomsDirty = () => loadHomeData();
    const onAnnDirty = () => loadHomeData();
    const onNotifDirty = () => loadNotifications();
    const onGiftReceived = (tx: GiftTransaction) => {
      setGiftOverlays((prev) => [...prev.slice(-3), tx]);
      setRecentGifts((prev) => [tx, ...prev].slice(0, 8));
      refreshCurrentUser();
      setTimeout(() => {
        setGiftOverlays((prev) => prev.filter((item) => item.id !== tx.id));
      }, 2800);
    };

    socket.on('presence:online', onPresence);
    socket.on('rooms:list:dirty', onRoomsDirty);
    socket.on('announcements:dirty', onAnnDirty);
    socket.on('notifications:dirty', onNotifDirty);
    socket.on('gift:received', onGiftReceived);

    return () => {
      socket.off('presence:online', onPresence);
      socket.off('rooms:list:dirty', onRoomsDirty);
      socket.off('announcements:dirty', onAnnDirty);
      socket.off('notifications:dirty', onNotifDirty);
      socket.off('gift:received', onGiftReceived);
    };
  }, [currentUser?.id]);

  function handleAuthSuccess(user: PublicUser, token: string) {
    setAuthToken(token);
    setCurrentUser(user);
    setAuthModalOpen(false);
    connectSocket(token);
    loadHomeData();
  }

  function handleLogout() {
    disconnectSocket();
    setAuthToken(null);
    setCurrentUser(null);
    setActiveRoom(null);
    setNotifications([]);
    setActiveTab('home');
    loadHomeData();
  }

  async function handleJoinRoomFromHome(room: RoomSummary) {
    if (!currentUser) {
      setAuthModalOpen(true);
      return;
    }
    setActiveTab('rooms');
    if (!room.isPrivate || !room.hasPassword || room.ownerId === currentUser.id) {
      try {
        const res = await apiFetch<{ room: RoomDetail }>(`/api/rooms/${room.id}/join`, {
          method: 'POST',
          body: JSON.stringify({}),
        });
        setActiveRoom(res.room);
      } catch {
        setActiveRoom(null);
      }
    }
  }

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const NAV_ITEMS: { id: AppTab; label: string; icon: React.ComponentType<any> }[] = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'rooms', label: 'Voice Rooms', icon: Mic },
    { id: 'games', label: 'Games', icon: Gamepad2 },
    { id: 'rankings', label: 'Rankings', icon: Trophy },
    { id: 'pk', label: 'PK & Gifts', icon: Swords },
    { id: 'chat', label: 'Chat', icon: MessageSquare },
    { id: 'friends', label: 'Friends', icon: Users },
    { id: 'rewards', label: 'Tasks & Shop', icon: Coins },
    { id: 'profile', label: 'Profile', icon: User },
    ...(currentUser?.role === 'admin' ? [{ id: 'admin' as AppTab, label: 'Admin', icon: Shield }] : []),
  ];

  const MOBILE_TABS: { id: AppTab; label: string; icon: React.ComponentType<any> }[] = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'rooms', label: 'Rooms', icon: Mic },
    { id: 'games', label: 'Games', icon: Gamepad2 },
    { id: 'chat', label: 'Chat', icon: MessageSquare },
    { id: 'profile', label: 'Profile', icon: User },
  ];

  return (
    <div className="min-h-dvh bg-[#07060B] text-slate-100 flex">
      <GiftAnimationOverlay events={giftOverlays} />

      {/* Desktop Sidebar Rail */}
      <aside className="hidden lg:flex w-60 shrink-0 flex-col justify-between bg-[#0B0912] border-r border-white/10 p-4 sticky top-0 h-dvh">
        <div className="space-y-6">
          <button
            onClick={() => setActiveTab('home')}
            className="flex items-center gap-2.5 px-2 py-1 text-left w-full"
          >
            <div className="w-9 h-9 rounded-xl bg-purple-600/20 border border-purple-400/30 flex items-center justify-center shrink-0">
              <Crown className="w-5 h-5 text-amber-400" />
            </div>
            <span className="font-display text-lg font-bold tracking-wide text-white whitespace-nowrap">
              Royal Life
            </span>
          </button>

          <nav className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full h-11 px-3.5 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-purple-600 text-white'
                      : 'text-slate-400 hover:text-white hover:bg-white/5'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Sidebar Bottom User / Sign In */}
        <div className="pt-4 border-t border-white/10">
          {currentUser ? (
            <button
              onClick={() => setActiveTab('profile')}
              className="w-full p-2.5 rounded-xl bg-[#130F20] hover:bg-[#1B152D] border border-white/10 flex items-center gap-3 text-left"
            >
              <Avatar name={currentUser.displayName} src={currentUser.avatarUrl} frame={currentUser.avatarFrame} size="sm" online />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-white truncate">{currentUser.displayName}</div>
                <div className="text-[11px] font-mono-num text-amber-300">{currentUser.coins.toLocaleString()} coins</div>
              </div>
            </button>
          ) : (
            <button
              onClick={() => setAuthModalOpen(true)}
              className="w-full h-11 rounded-xl bg-purple-600 hover:bg-purple-500 text-sm font-semibold text-white"
            >
              Sign In / Register
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: 3 zones separated cleanly */}
        <header className="sticky top-0 z-30 h-14 px-4 sm:px-6 bg-[#07060B]/90 backdrop-blur-md border-b border-white/10 flex items-center justify-between gap-8">
          {/* Zone 1: Brand on mobile / Section title on desktop */}
          <div className="flex items-center gap-2.5 min-w-0">
            <Crown className="w-5 h-5 text-amber-400 lg:hidden shrink-0" />
            <span className="font-display text-base font-bold text-white whitespace-nowrap shrink-0 lg:hidden">
              Royal Life
            </span>
            <span className="hidden lg:inline text-sm font-semibold text-white capitalize whitespace-nowrap shrink-0">
              {NAV_ITEMS.find((n) => n.id === activeTab)?.label || 'Home'}
            </span>
          </div>

          {/* Zone 2: Concise single-line quick links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400">
            <button
              onClick={() => setActiveTab('rankings')}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Rankings
            </button>
            <button
              onClick={() => {
                setRewardsSection('tasks');
                setActiveTab('rewards');
              }}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Tasks
            </button>
            <button
              onClick={() => setActiveTab('friends')}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Friends
            </button>
            <button
              onClick={() => {
                setRewardsSection('shop');
                setActiveTab('rewards');
              }}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Shops
            </button>
            <button
              onClick={() => setActiveTab('games')}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Games
            </button>
          </nav>

          {/* Zone 3: 1 Primary Action / Notification + Account Trigger */}
          <div className="flex items-center gap-2.5 shrink-0 relative">
            {currentUser ? (
              <>
                <button
                  onClick={() => setActiveTab('rewards')}
                  className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-[#141022] border border-amber-400/25 text-xs font-mono-num font-semibold text-amber-300 whitespace-nowrap"
                >
                  <Coins className="w-3.5 h-3.5" /> {currentUser.coins.toLocaleString()}
                </button>
                <button
                  onClick={() => setShowNotifs(!showNotifs)}
                  aria-label="Notifications"
                  className="relative h-10 w-10 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-200"
                >
                  <Bell className="w-4 h-4" />
                  {unreadCount > 0 && (
                    <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-400" />
                  )}
                </button>
              </>
            ) : (
              <button
                onClick={() => setAuthModalOpen(true)}
                className="h-9 px-4 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white whitespace-nowrap shrink-0"
              >
                Sign In
              </button>
            )}

            {/* Notifications Dropdown */}
            {showNotifs && currentUser && (
              <div className="absolute right-0 top-12 w-80 max-w-[90vw] rounded-2xl bg-[#141022] border border-purple-400/25 shadow-2xl p-4 z-50">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-semibold text-white">Notifications</span>
                  <button
                    onClick={async () => {
                      await apiFetch('/api/notifications/read-all', { method: 'POST' });
                      loadNotifications();
                    }}
                    className="text-[11px] text-purple-300 hover:text-white"
                  >
                    Mark all read
                  </button>
                </div>
                {notifications.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center">No notifications yet.</p>
                ) : (
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {notifications.map((n) => (
                      <button
                        key={n.id}
                        onClick={() => {
                          setShowNotifs(false);
                          if (n.linkTab) setActiveTab(n.linkTab as AppTab);
                        }}
                        className={`w-full text-left p-2.5 rounded-xl border transition-colors ${
                          n.isRead ? 'bg-[#0E0B18] border-white/5' : 'bg-purple-600/15 border-purple-400/30'
                        }`}
                      >
                        <div className="text-xs font-semibold text-white">{n.title}</div>
                        <div className="text-[11px] text-slate-300 mt-0.5">{n.body}</div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </header>

        {/* Main Workspace Container */}
        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-10">
          {activeTab === 'home' && (
            <HomeView
              currentUser={currentUser}
              onlineUsers={onlineUsers}
              rooms={rooms}
              games={games}
              announcements={announcements}
              recentActivities={recentActivities}
              recentGifts={recentGifts}
              hubMeta={hubMeta}
              onNavigate={(tab, section) => {
                if (section) setRewardsSection(section);
                setActiveTab(tab);
              }}
              onJoinRoom={handleJoinRoomFromHome}
              onOpenGame={(gameId) => {
                setSelectedGameId(gameId);
                setActiveTab('games');
              }}
              onInspectUser={(uid) => setInspectedUserId(uid)}
              onOpenAuth={() => setAuthModalOpen(true)}
            />
          )}

          {activeTab === 'rooms' && (
            <VoiceRoomView
              currentUser={currentUser}
              rooms={rooms}
              activeRoom={activeRoom}
              onSetActiveRoom={setActiveRoom}
              onRefreshRooms={loadHomeData}
              onUserCoinsUpdated={setCurrentUser}
              onInspectUser={(uid) => setInspectedUserId(uid)}
              onOpenAuth={() => setAuthModalOpen(true)}
            />
          )}

          {activeTab === 'rankings' && (
            <RankingsView
              currentUser={currentUser}
              onInspectUser={(uid) => setInspectedUserId(uid)}
            />
          )}

          {activeTab === 'pk' && (
            <GiftsPkView
              currentUser={currentUser}
              onUserUpdated={setCurrentUser}
              onOpenAuth={() => setAuthModalOpen(true)}
            />
          )}

          {activeTab === 'games' && (
            <GamesView
              currentUser={currentUser}
              initialGameId={selectedGameId}
              onRefreshUser={refreshCurrentUser}
              onOpenAuth={() => setAuthModalOpen(true)}
            />
          )}

          {activeTab === 'chat' && (
            <ChatView
              currentUser={currentUser}
              initialDmUserId={dmUserId}
              onInspectUser={(uid) => setInspectedUserId(uid)}
              onOpenAuth={() => setAuthModalOpen(true)}
            />
          )}

          {activeTab === 'friends' && (
            <FriendsView
              currentUser={currentUser}
              onStartDm={(uid) => {
                setDmUserId(uid);
                setActiveTab('chat');
              }}
              onInspectUser={(uid) => setInspectedUserId(uid)}
              onOpenAuth={() => setAuthModalOpen(true)}
            />
          )}

          {activeTab === 'rewards' && (
            <RewardsView
              currentUser={currentUser}
              initialSection={rewardsSection}
              onUserUpdated={setCurrentUser}
              onOpenAuth={() => setAuthModalOpen(true)}
            />
          )}

          {activeTab === 'profile' && (
            <ProfileView
              currentUser={currentUser}
              onUserUpdated={setCurrentUser}
              onLogout={handleLogout}
              onOpenAuth={() => setAuthModalOpen(true)}
              onGoAdmin={() => setActiveTab('admin')}
            />
          )}

          {activeTab === 'admin' && (
            <AdminView
              currentUser={currentUser}
              onUserUpdated={setCurrentUser}
              onOpenAuth={() => setAuthModalOpen(true)}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar (Thumb-Zone Navigation, Android Browser Optimized) */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 pb-safe bg-[#0B0912]/95 backdrop-blur-md border-t border-white/10 grid grid-cols-5 items-center">
        {MOBILE_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-1 transition-colors ${
                active ? 'text-purple-400' : 'text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] font-medium tracking-tight">{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Modals */}
      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={handleAuthSuccess}
      />

      <UserInspectorModal
        userId={inspectedUserId}
        currentUser={currentUser}
        onClose={() => setInspectedUserId(null)}
        onMessageUser={(uid) => {
          setDmUserId(uid);
          setActiveTab('chat');
        }}
        onOpenAuth={() => setAuthModalOpen(true)}
      />
    </div>
  );
}
