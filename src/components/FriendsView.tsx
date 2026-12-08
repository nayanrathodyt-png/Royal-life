import React, { useEffect, useState } from 'react';
import { Check, MessageSquare, Search, UserPlus, Users, X } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { Avatar } from './Avatar.tsx';
import type { FriendRelation, PublicUser } from '../shared/types.ts';

interface FriendsViewProps {
  currentUser: PublicUser | null;
  onStartDm: (userId: string) => void;
  onInspectUser: (userId: string) => void;
  onOpenAuth: () => void;
}

export const FriendsView: React.FC<FriendsViewProps> = ({ currentUser, onStartDm, onInspectUser, onOpenAuth }) => {
  const [relations, setRelations] = useState<FriendRelation[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PublicUser[]>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  async function loadFriends() {
    if (!currentUser) return;
    const res = await apiFetch<{ relations: FriendRelation[] }>('/api/friends');
    setRelations(res.relations);
  }

  async function runSearch(q: string) {
    const res = await apiFetch<{ users: PublicUser[] }>(`/api/users/search?q=${encodeURIComponent(q)}`);
    setSearchResults(res.users.filter((u) => u.id !== currentUser?.id));
  }

  useEffect(() => {
    loadFriends().catch(() => {});
    runSearch('').catch(() => {});
  }, [currentUser?.id]);

  if (!currentUser) {
    return (
      <div className="rounded-2xl bg-[#110D1B] border border-white/10 p-10 text-center space-y-3">
        <Users className="w-8 h-8 text-purple-400 mx-auto" />
        <h2 className="text-lg font-semibold text-white">Sign in to manage Friends & Followers</h2>
        <button onClick={onOpenAuth} className="h-10 px-5 rounded-xl bg-purple-600 text-xs font-semibold text-white">
          Sign In
        </button>
      </div>
    );
  }

  async function sendRequest(targetUserId: string) {
    setStatusMsg(null);
    try {
      await apiFetch('/api/friends/request', {
        method: 'POST',
        body: JSON.stringify({ targetUserId }),
      });
      setStatusMsg('Friend request sent.');
      loadFriends();
    } catch (err: any) {
      setStatusMsg(err.message);
    }
  }

  async function respondRequest(id: string, accept: boolean) {
    await apiFetch(`/api/friends/${id}/respond`, {
      method: 'POST',
      body: JSON.stringify({ accept }),
    });
    loadFriends();
  }

  const incoming = relations.filter((r) => r.status === 'pending' && r.direction === 'incoming');
  const accepted = relations.filter((r) => r.status === 'accepted');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-white">Friends & Directory</h1>
        <p className="text-sm text-slate-400">Find players, manage requests, and jump straight into private chat</p>
      </div>

      {statusMsg && (
        <div className="px-4 py-2.5 rounded-xl bg-purple-600/15 border border-purple-400/30 text-sm text-purple-200">
          {statusMsg}
        </div>
      )}

      {/* Search Users */}
      <div className="rounded-2xl bg-[#110D1B] border border-white/10 p-5 space-y-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runSearch(searchQuery);
          }}
          className="flex gap-2"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                runSearch(e.target.value);
              }}
              placeholder="Search by username, display name, or RL-ID..."
              className="w-full h-11 pl-10 pr-4 rounded-xl bg-[#09070F] border border-white/10 text-sm text-white placeholder:text-slate-500"
            />
          </div>
          <button type="submit" className="h-11 px-5 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white">
            Search
          </button>
        </form>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {searchResults.length === 0 ? (
            <p className="text-sm text-slate-400 col-span-full">No matching players found.</p>
          ) : (
            searchResults.map((u) => {
              const rel = relations.find((r) => r.peer.id === u.id);
              return (
                <div key={u.id} className="p-3.5 rounded-xl bg-[#181229] border border-white/10 flex items-center justify-between gap-3">
                  <button onClick={() => onInspectUser(u.id)} className="flex items-center gap-3 min-w-0 text-left">
                    <Avatar name={u.displayName} src={u.avatarUrl} frame={u.avatarFrame} size="sm" online={u.isOnline} />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-white truncate">{u.displayName}</div>
                      <div className="text-xs text-slate-400 truncate">@{u.username} · Lv.{u.level}</div>
                    </div>
                  </button>
                  {rel?.status === 'accepted' ? (
                    <button
                      onClick={() => onStartDm(u.id)}
                      className="h-9 px-3 rounded-lg bg-purple-600/25 text-xs font-semibold text-purple-200 inline-flex items-center gap-1 shrink-0"
                    >
                      <MessageSquare className="w-3.5 h-3.5" /> Chat
                    </button>
                  ) : rel?.status === 'pending' ? (
                    <span className="text-xs text-slate-400 shrink-0">Pending</span>
                  ) : (
                    <button
                      onClick={() => sendRequest(u.id)}
                      className="h-9 px-3 rounded-lg bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white inline-flex items-center gap-1 shrink-0"
                    >
                      <UserPlus className="w-3.5 h-3.5" /> Add
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Incoming Requests */}
      {incoming.length > 0 && (
        <div className="rounded-2xl bg-[#110D1B] border border-amber-400/25 p-5 space-y-3">
          <h3 className="text-base font-semibold text-amber-300">Incoming Friend Requests ({incoming.length})</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {incoming.map((req) => (
              <div key={req.id} className="p-3.5 rounded-xl bg-[#181229] flex items-center justify-between gap-3">
                <button onClick={() => onInspectUser(req.peer.id)} className="flex items-center gap-3 min-w-0 text-left">
                  <Avatar name={req.peer.displayName} src={req.peer.avatarUrl} size="sm" online={req.peer.isOnline} />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white truncate">{req.peer.displayName}</div>
                    <div className="text-xs text-slate-400">@{req.peer.username}</div>
                  </div>
                </button>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => respondRequest(req.id, true)}
                    className="h-9 w-9 rounded-lg bg-emerald-600 text-white flex items-center justify-center"
                  >
                    <Check className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => respondRequest(req.id, false)}
                    className="h-9 w-9 rounded-lg bg-rose-600/30 text-rose-200 flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Friends List */}
      <div className="rounded-2xl bg-[#110D1B] border border-white/10 p-5">
        <h3 className="text-base font-semibold text-white mb-4">Your Friends ({accepted.length})</h3>
        {accepted.length === 0 ? (
          <p className="text-sm text-slate-400">You have no friends added yet. Use the directory above to connect.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {accepted.map((rel) => (
              <div key={rel.id} className="p-3.5 rounded-xl bg-[#181229] border border-white/10 flex items-center justify-between gap-3">
                <button onClick={() => onInspectUser(rel.peer.id)} className="flex items-center gap-3 min-w-0 text-left">
                  <Avatar name={rel.peer.displayName} src={rel.peer.avatarUrl} size="sm" online={rel.peer.isOnline} />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white truncate">{rel.peer.displayName}</div>
                    <div className="text-xs text-slate-400 truncate">
                      {rel.peer.isOnline ? 'Online' : 'Offline'} · {rel.peer.voiceStatus}
                    </div>
                  </div>
                </button>
                <button
                  onClick={() => onStartDm(rel.peer.id)}
                  className="h-9 px-3 rounded-lg bg-purple-600/25 hover:bg-purple-600/40 text-xs font-semibold text-purple-200 shrink-0"
                >
                  Message
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
