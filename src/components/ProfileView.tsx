import React, { useEffect, useState } from 'react';
import { Award, Ban, Flag, LogOut, MessageSquare, Save, Shield, UserCheck, UserPlus, X } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { Avatar } from './Avatar.tsx';
import { GiftIcon } from './GiftIcon.tsx';
import type { PublicUser } from '../shared/types.ts';

interface ProfileViewProps {
  currentUser: PublicUser | null;
  onUserUpdated: (user: PublicUser) => void;
  onLogout: () => void;
  onOpenAuth: () => void;
  onGoAdmin: () => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  currentUser,
  onUserUpdated,
  onLogout,
  onOpenAuth,
  onGoAdmin,
}) => {
  const [displayName, setDisplayName] = useState(currentUser?.displayName || '');
  const [bio, setBio] = useState(currentUser?.bio || '');
  const [avatarUrl, setAvatarUrl] = useState(currentUser?.avatarUrl || '');
  const [voiceStatus, setVoiceStatus] = useState(currentUser?.voiceStatus || '');
  const [giftCollection, setGiftCollection] = useState<any[]>([]);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!currentUser) return;
    setDisplayName(currentUser.displayName);
    setBio(currentUser.bio);
    setAvatarUrl(currentUser.avatarUrl);
    setVoiceStatus(currentUser.voiceStatus);
    apiFetch<{ giftCollection: any[] }>(`/api/users/${currentUser.id}`)
      .then((res) => setGiftCollection(res.giftCollection))
      .catch(() => {});
  }, [currentUser?.id]);

  if (!currentUser) {
    return (
      <div className="rounded-2xl bg-[#110D1B] border border-white/10 p-10 text-center space-y-3">
        <h2 className="text-lg font-semibold text-white">Your Royal Profile</h2>
        <p className="text-sm text-slate-400">Create an account or sign in to customize your avatar, bio, and badges.</p>
        <button onClick={onOpenAuth} className="h-10 px-5 rounded-xl bg-purple-600 text-xs font-semibold text-white">
          Sign In / Register
        </button>
      </div>
    );
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSavedMsg(null);
    try {
      const res = await apiFetch<{ user: PublicUser }>('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({ displayName, bio, avatarUrl, voiceStatus }),
      });
      onUserUpdated(res.user);
      setSavedMsg('Profile updated.');
    } catch (err: any) {
      setSavedMsg(err.message);
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-3xl bg-[#110D1B] border border-white/10 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="flex items-center gap-4">
          <Avatar name={currentUser.displayName} src={currentUser.avatarUrl} frame={currentUser.avatarFrame} size="xl" online />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-2xl font-bold text-white">{currentUser.displayName}</h1>
              <span className="text-xs font-mono-num text-purple-300">{currentUser.id}</span>
            </div>
            <p className="text-sm text-slate-400">
              @{currentUser.username} · Level {currentUser.level} · {currentUser.xp} XP
            </p>
            <div className="flex flex-wrap gap-3 mt-2 text-xs text-slate-300">
              <span>{currentUser.friendsCount ?? 0} Friends</span>
              <span>·</span>
              <span>{currentUser.followersCount ?? 0} Followers</span>
              <span>·</span>
              <span>{currentUser.followingCount ?? 0} Following</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={onGoAdmin}
            className="h-10 px-4 rounded-xl bg-purple-600/20 hover:bg-purple-600/35 border border-purple-400/30 text-xs font-semibold text-purple-200 inline-flex items-center gap-1.5"
          >
            <Shield className="w-4 h-4" /> Admin Console
          </button>
          <button
            onClick={onLogout}
            className="h-10 px-4 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5"
          >
            <LogOut className="w-4 h-4" /> Sign Out
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form onSubmit={handleSave} className="lg:col-span-7 rounded-2xl bg-[#110D1B] border border-white/10 p-6 space-y-4">
          <h2 className="text-base font-semibold text-white">Edit Profile Details</h2>
          {savedMsg && (
            <div className="px-3.5 py-2 rounded-xl bg-purple-600/15 border border-purple-400/30 text-xs text-purple-200">
              {savedMsg}
            </div>
          )}
          <div>
            <label className="block text-xs text-slate-300 mb-1">Display Name</label>
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-[#09070F] border border-white/10 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Voice Status</label>
            <input
              value={voiceStatus}
              onChange={(e) => setVoiceStatus(e.target.value)}
              placeholder="Ready to host PK Battles"
              className="w-full h-11 px-3.5 rounded-xl bg-[#09070F] border border-white/10 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Avatar Image URL (optional)</label>
            <input
              value={avatarUrl}
              onChange={(e) => setAvatarUrl(e.target.value)}
              placeholder="https://..."
              className="w-full h-11 px-3.5 rounded-xl bg-[#09070F] border border-white/10 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Bio</label>
            <textarea
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="w-full p-3.5 rounded-xl bg-[#09070F] border border-white/10 text-sm text-white"
            />
          </div>
          <button
            type="submit"
            className="h-11 px-5 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white inline-flex items-center gap-2"
          >
            <Save className="w-4 h-4" /> Save Profile
          </button>
        </form>

        <div className="lg:col-span-5 space-y-6">
          <div className="rounded-2xl bg-[#110D1B] border border-white/10 p-5">
            <h3 className="text-base font-semibold text-white mb-3 flex items-center gap-2">
              <Award className="w-4 h-4 text-amber-400" /> Badges
            </h3>
            <div className="flex flex-wrap gap-2">
              {currentUser.badges.map((b) => (
                <span key={b} className="px-3 py-1.5 rounded-lg bg-[#1A132C] border border-purple-400/25 text-xs font-medium text-purple-200">
                  {b}
                </span>
              ))}
            </div>
          </div>

          <div className="rounded-2xl bg-[#110D1B] border border-white/10 p-5">
            <h3 className="text-base font-semibold text-white mb-3">Gift Collection</h3>
            {giftCollection.length === 0 ? (
              <p className="text-xs text-slate-400">No gifts received yet.</p>
            ) : (
              <div className="grid grid-cols-3 gap-2.5">
                {giftCollection.map((g) => (
                  <div key={g.id} className="p-3 rounded-xl bg-[#181229] text-center">
                    <div className="flex justify-center mb-1.5">
                      <GiftIcon iconKey={g.iconKey} imageUrl={g.imageUrl} name={g.name} className="w-14 h-14" />
                    </div>
                    <div className="text-xs text-white truncate">{g.name}</div>
                    <div className="text-[11px] font-mono-num text-amber-300">×{g.quantity}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

// Public User Profile Modal
export const UserInspectorModal: React.FC<{
  userId: string | null;
  currentUser: PublicUser | null;
  onClose: () => void;
  onMessageUser: (userId: string) => void;
  onOpenAuth: () => void;
}> = ({ userId, currentUser, onClose, onMessageUser, onOpenAuth }) => {
  const [data, setData] = useState<{
    profile: PublicUser;
    giftCollection: any[];
    isFollowing: boolean;
    isBlocked: boolean;
    friendStatus: string | null;
  } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    setMsg(null);
    apiFetch<any>(`/api/users/${userId}`)
      .then((res) => setData(res))
      .catch(() => setData(null));
  }, [userId]);

  if (!userId || !data) return null;
  const { profile } = data;
  const isSelf = currentUser?.id === profile.id;

  async function toggleFollow() {
    if (!currentUser) return onOpenAuth();
    const res = await apiFetch<{ following: boolean }>(`/api/users/${profile.id}/follow`, { method: 'POST' });
    setData((prev) => (prev ? { ...prev, isFollowing: res.following } : prev));
  }

  async function addFriend() {
    if (!currentUser) return onOpenAuth();
    try {
      await apiFetch('/api/friends/request', {
        method: 'POST',
        body: JSON.stringify({ targetUserId: profile.id }),
      });
      setData((prev) => (prev ? { ...prev, friendStatus: 'pending' } : prev));
    } catch (err: any) {
      setMsg(err.message);
    }
  }

  async function toggleBlock() {
    if (!currentUser) return onOpenAuth();
    const res = await apiFetch<{ blocked: boolean }>(`/api/users/${profile.id}/block`, { method: 'POST' });
    setData((prev) => (prev ? { ...prev, isBlocked: res.blocked } : prev));
  }

  async function reportUser() {
    if (!currentUser) return onOpenAuth();
    await apiFetch('/api/reports', {
      method: 'POST',
      body: JSON.stringify({ targetType: 'user', targetId: profile.id, reason: 'Reported via user profile' }),
    });
    setMsg('User reported to moderation.');
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-2xl bg-[#120E1D] border border-purple-400/20 p-6 space-y-5">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3.5">
            <Avatar name={profile.displayName} src={profile.avatarUrl} frame={profile.avatarFrame} size="lg" online={profile.isOnline} />
            <div>
              <h3 className="text-lg font-bold text-white">{profile.displayName}</h3>
              <div className="text-xs text-slate-400">
                @{profile.username} · <span className="font-mono-num text-purple-300">{profile.id}</span>
              </div>
              <div className="text-xs text-slate-300 mt-0.5">
                Lv.{profile.level} · {profile.voiceStatus}
              </div>
            </div>
          </div>
          <button onClick={onClose} className="w-9 h-9 rounded-lg hover:bg-white/10 text-slate-400 flex items-center justify-center">
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-sm text-slate-300">{profile.bio || 'No bio set yet.'}</p>

        <div className="grid grid-cols-3 gap-2 text-center py-2.5 rounded-xl bg-[#0B0814]">
          <div>
            <div className="text-sm font-bold font-mono-num text-white">{profile.friendsCount ?? 0}</div>
            <div className="text-[11px] text-slate-400">Friends</div>
          </div>
          <div>
            <div className="text-sm font-bold font-mono-num text-white">{profile.followersCount ?? 0}</div>
            <div className="text-[11px] text-slate-400">Followers</div>
          </div>
          <div>
            <div className="text-sm font-bold font-mono-num text-white">{profile.followingCount ?? 0}</div>
            <div className="text-[11px] text-slate-400">Following</div>
          </div>
        </div>

        {msg && <div className="text-xs text-amber-300">{msg}</div>}

        {!isSelf && (
          <div className="flex flex-wrap gap-2">
            <button
              onClick={toggleFollow}
              className="flex-1 h-10 px-3 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5"
            >
              <UserCheck className="w-4 h-4" /> {data.isFollowing ? 'Following' : 'Follow'}
            </button>
            <button
              onClick={addFriend}
              disabled={Boolean(data.friendStatus)}
              className="flex-1 h-10 px-3 rounded-xl bg-white/10 hover:bg-white/15 disabled:opacity-60 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5"
            >
              <UserPlus className="w-4 h-4" />
              {data.friendStatus === 'accepted' ? 'Friends' : data.friendStatus === 'pending' ? 'Requested' : 'Add Friend'}
            </button>
            <button
              onClick={() => {
                onClose();
                onMessageUser(profile.id);
              }}
              className="h-10 px-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white inline-flex items-center gap-1.5"
            >
              <MessageSquare className="w-4 h-4" /> Chat
            </button>
            <button
              onClick={toggleBlock}
              title={data.isBlocked ? 'Unblock' : 'Block'}
              className="h-10 w-10 rounded-xl bg-white/10 hover:bg-rose-500/20 text-slate-300 flex items-center justify-center"
            >
              <Ban className="w-4 h-4" />
            </button>
            <button
              onClick={reportUser}
              title="Report"
              className="h-10 w-10 rounded-xl bg-white/10 hover:bg-amber-500/20 text-slate-300 flex items-center justify-center"
            >
              <Flag className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
