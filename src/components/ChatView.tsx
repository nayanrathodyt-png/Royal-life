import React, { useEffect, useRef, useState } from 'react';
import { Ban, Flag, Hash, MessageSquare, Send, Smile } from 'lucide-react';
import { apiFetch, getSocket } from '../lib/api.ts';
import { Avatar } from './Avatar.tsx';
import type { ChatMessage, PublicUser } from '../shared/types.ts';

interface ChatViewProps {
  currentUser: PublicUser | null;
  initialDmUserId?: string | null;
  onInspectUser: (userId: string) => void;
  onOpenAuth: () => void;
}

const EMOJIS = ['👑', '💜', '🔥', '👏', '🎮', '💎', '⚔️', '😄', '🎙️', '✨'];

export const ChatView: React.FC<ChatViewProps> = ({ currentUser, initialDmUserId, onInspectUser, onOpenAuth }) => {
  const [dmPeers, setDmPeers] = useState<PublicUser[]>([]);
  const [groupChannels, setGroupChannels] = useState<{ id: string; name: string; description: string }[]>([]);
  const [activeChannel, setActiveChannel] = useState<{ type: 'group' | 'dm'; id: string; title: string }>({
    type: 'group',
    id: 'group_royal_plaza',
    title: 'Royal Plaza Global',
  });
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [showEmoji, setShowEmoji] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  async function loadConversations() {
    if (!currentUser) return;
    const res = await apiFetch<{ dmPeers: PublicUser[]; groupChannels: any[] }>('/api/chat/conversations');
    setDmPeers(res.dmPeers);
    setGroupChannels(res.groupChannels);

    if (initialDmUserId) {
      let peer = res.dmPeers.find((p) => p.id === initialDmUserId);
      if (!peer) {
        const uRes = await apiFetch<{ profile: PublicUser }>(`/api/users/${initialDmUserId}`).catch(() => null);
        if (uRes?.profile) {
          peer = uRes.profile;
          setDmPeers((prev) => [uRes.profile, ...prev]);
        }
      }
      if (peer) {
        setActiveChannel({ type: 'dm', id: peer.id, title: peer.displayName });
      }
    }
  }

  async function loadMessages(type: 'group' | 'dm', id: string) {
    if (!currentUser) return;
    const res = await apiFetch<{ messages: ChatMessage[] }>(
      `/api/chat/messages?channelType=${encodeURIComponent(type)}&channelId=${encodeURIComponent(id)}`
    );
    setMessages(res.messages);
  }

  useEffect(() => {
    loadConversations().catch(() => {});
  }, [currentUser?.id, initialDmUserId]);

  useEffect(() => {
    if (currentUser) {
      loadMessages(activeChannel.type, activeChannel.id).catch(() => {});
    }
  }, [currentUser?.id, activeChannel.type, activeChannel.id]);

  useEffect(() => {
    const socket = getSocket();
    if (!socket || !currentUser) return;

    const onMsg = (msg: ChatMessage) => {
      if (activeChannel.type === 'group' && msg.channelType === 'group' && msg.channelId === activeChannel.id) {
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      } else if (activeChannel.type === 'dm' && msg.channelType === 'dm') {
        const expectedChannel = [currentUser.id, activeChannel.id].sort().join('__');
        if (msg.channelId === expectedChannel) {
          setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
        }
      }
    };
    const onErr = ({ error }: { error: string }) => setFeedback(error);

    socket.on('chat:message', onMsg);
    socket.on('chat:error', onErr);
    return () => {
      socket.off('chat:message', onMsg);
      socket.off('chat:error', onErr);
    };
  }, [currentUser?.id, activeChannel.type, activeChannel.id]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  if (!currentUser) {
    return (
      <div className="rounded-2xl bg-[#110D1B] border border-white/10 p-10 text-center space-y-3">
        <MessageSquare className="w-8 h-8 text-purple-400 mx-auto" />
        <h2 className="text-lg font-semibold text-white">Sign in to access Private & Group Chats</h2>
        <p className="text-sm text-slate-400">Connect with friends, squads, and community rooms in real time.</p>
        <button onClick={onOpenAuth} className="h-10 px-5 rounded-xl bg-purple-600 text-xs font-semibold text-white">
          Sign In
        </button>
      </div>
    );
  }

  function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setFeedback(null);
    getSocket()?.emit('chat:send', {
      channelType: activeChannel.type,
      channelId: activeChannel.id,
      recipientId: activeChannel.type === 'dm' ? activeChannel.id : undefined,
      content: text.trim(),
      messageType: 'text',
    });
    setText('');
  }

  async function handleBlockPeer() {
    if (activeChannel.type !== 'dm') return;
    const res = await apiFetch<{ blocked: boolean }>(`/api/users/${activeChannel.id}/block`, { method: 'POST' });
    setFeedback(res.blocked ? 'User blocked.' : 'User unblocked.');
  }

  async function handleReportPeer() {
    if (activeChannel.type !== 'dm') return;
    await apiFetch('/api/reports', {
      method: 'POST',
      body: JSON.stringify({ targetType: 'user', targetId: activeChannel.id, reason: 'Abusive chat behavior' }),
    });
    setFeedback('Report submitted to moderators.');
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 min-h-[540px]">
      {/* Channel & DM Sidebar */}
      <div className="lg:col-span-4 rounded-2xl bg-[#110D1B] border border-white/10 p-4 space-y-5">
        <div>
          <div className="text-xs font-semibold text-slate-400 mb-2 px-2">Group Channels</div>
          <div className="space-y-1">
            {groupChannels.map((g) => (
              <button
                key={g.id}
                onClick={() => setActiveChannel({ type: 'group', id: g.id, title: g.name })}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left transition-colors ${
                  activeChannel.type === 'group' && activeChannel.id === g.id
                    ? 'bg-purple-600 text-white'
                    : 'hover:bg-white/5 text-slate-300'
                }`}
              >
                <Hash className="w-4 h-4 shrink-0" />
                <div className="min-w-0">
                  <div className="text-sm font-medium truncate">{g.name}</div>
                  <div className="text-[11px] opacity-75 truncate">{g.description}</div>
                </div>
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="text-xs font-semibold text-slate-400 mb-2 px-2">Direct Messages</div>
          {dmPeers.length === 0 ? (
            <p className="text-xs text-slate-500 px-2">Add friends or click any player profile to start a direct chat.</p>
          ) : (
            <div className="space-y-1">
              {dmPeers.map((peer) => (
                <button
                  key={peer.id}
                  onClick={() => setActiveChannel({ type: 'dm', id: peer.id, title: peer.displayName })}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left transition-colors ${
                    activeChannel.type === 'dm' && activeChannel.id === peer.id
                      ? 'bg-purple-600 text-white'
                      : 'hover:bg-white/5 text-slate-300'
                  }`}
                >
                  <Avatar name={peer.displayName} src={peer.avatarUrl} size="xs" online={peer.isOnline} />
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">{peer.displayName}</div>
                    <div className="text-[11px] opacity-75 truncate">@{peer.username}</div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Active Conversation */}
      <div className="lg:col-span-8 rounded-2xl bg-[#110D1B] border border-white/10 flex flex-col h-[540px]">
        <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">{activeChannel.title}</h2>
            <p className="text-xs text-slate-400">
              {activeChannel.type === 'group' ? 'Community Group Channel' : 'Private Encrypted Session'}
            </p>
          </div>
          {activeChannel.type === 'dm' && (
            <div className="flex items-center gap-2">
              <button
                onClick={() => onInspectUser(activeChannel.id)}
                className="h-9 px-3 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-slate-200"
              >
                Profile
              </button>
              <button
                onClick={handleBlockPeer}
                title="Block / Unblock"
                className="h-9 w-9 rounded-lg bg-white/5 hover:bg-rose-500/20 text-slate-300 hover:text-rose-200 flex items-center justify-center"
              >
                <Ban className="w-4 h-4" />
              </button>
              <button
                onClick={handleReportPeer}
                title="Report User"
                className="h-9 w-9 rounded-lg bg-white/5 hover:bg-amber-500/20 text-slate-300 hover:text-amber-200 flex items-center justify-center"
              >
                <Flag className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        {feedback && (
          <div className="mx-4 mt-3 px-3.5 py-2 rounded-xl bg-amber-500/15 border border-amber-400/30 text-xs text-amber-200">
            {feedback}
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {messages.length === 0 ? (
            <div className="text-center py-14 text-sm text-slate-500">No messages yet. Say hello!</div>
          ) : (
            messages.map((m) => {
              const mine = m.senderId === currentUser.id;
              return (
                <div key={m.id} className={`flex items-start gap-2.5 ${mine ? 'flex-row-reverse text-right' : ''}`}>
                  <Avatar name={m.senderName} src={m.senderAvatar} size="xs" />
                  <div className={`max-w-[75%] space-y-0.5`}>
                    <div className="text-[11px] text-slate-400">
                      {m.senderName} ·{' '}
                      <span className="font-mono-num">
                        {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                    <div
                      className={`inline-block px-3.5 py-2 rounded-2xl text-sm ${
                        mine ? 'bg-purple-600 text-white' : 'bg-[#19132B] text-slate-100 border border-white/5'
                      }`}
                    >
                      {m.content}
                    </div>
                  </div>
                </div>
              );
            })
          )}
          <div ref={endRef} />
        </div>

        {showEmoji && (
          <div className="px-4 py-2 border-t border-white/10 flex flex-wrap gap-2 bg-[#0B0814]">
            {EMOJIS.map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => {
                  setText((t) => t + em);
                  setShowEmoji(false);
                }}
                className="w-9 h-9 rounded-lg hover:bg-white/10 text-lg"
              >
                {em}
              </button>
            ))}
          </div>
        )}

        <form onSubmit={handleSend} className="p-3 border-t border-white/10 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowEmoji(!showEmoji)}
            className="h-10 w-10 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 flex items-center justify-center shrink-0"
          >
            <Smile className="w-4 h-4" />
          </button>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={`Message ${activeChannel.title}...`}
            className="flex-1 h-10 px-3.5 rounded-xl bg-[#09070F] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-purple-500"
          />
          <button
            type="submit"
            className="h-10 px-4 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white inline-flex items-center gap-1.5 shrink-0"
          >
            <Send className="w-3.5 h-3.5" /> Send
          </button>
        </form>
      </div>
    </div>
  );
};
