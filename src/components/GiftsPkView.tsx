import React, { useEffect, useState } from 'react';
import { Crown, Gift, History, Package, Plus, Swords, Timer } from 'lucide-react';
import { apiFetch, getSocket } from '../lib/api.ts';
import { Avatar } from './Avatar.tsx';
import { Gift3DCardFrame, GiftIcon } from './GiftIcon.tsx';
import { ANIMAL_GIFT_MEDIA, type GiftItem, type GiftTransaction, type PkBattle, type PublicUser } from '../shared/types.ts';

interface GiftsPkViewProps {
  currentUser: PublicUser | null;
  onUserUpdated: (user: PublicUser) => void;
  onOpenAuth: () => void;
}

interface PkReaction {
  id: string;
  battleId: string;
  side: 'challenger' | 'opponent';
  emoji: string;
  senderName: string;
}

export const GiftsPkView: React.FC<GiftsPkViewProps> = ({ currentUser, onUserUpdated, onOpenAuth }) => {
  const [subTab, setSubTab] = useState<'pk' | 'gallery' | 'inventory' | 'history'>('pk');
  const [battles, setBattles] = useState<PkBattle[]>([]);
  const [gifts, setGifts] = useState<GiftItem[]>([]);
  const [giftHistory, setGiftHistory] = useState<GiftTransaction[]>([]);
  const [inventory, setInventory] = useState<any[]>([]);
  const [allUsers, setAllUsers] = useState<PublicUser[]>([]);

  // Create PK modal
  const [showCreatePk, setShowCreatePk] = useState(false);
  const [opponentId, setOpponentId] = useState('');
  const [pkTitle, setPkTitle] = useState('');
  const [pkDuration, setPkDuration] = useState(90);

  // Send Gift modal
  const [giftModalTarget, setGiftModalTarget] = useState<{
    recipientId: string;
    recipientName: string;
    battleId?: string;
  } | null>(null);
  const [selectedGiftId, setSelectedGiftId] = useState('');
  const [giftQty, setGiftQty] = useState(1);

  const [reactions, setReactions] = useState<PkReaction[]>([]);
  const [nowMs, setNowMs] = useState(Date.now());
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  async function loadAll() {
    const [pkRes, giftRes, usersRes] = await Promise.all([
      apiFetch<{ battles: PkBattle[] }>('/api/pk'),
      apiFetch<{ catalog: GiftItem[]; history: GiftTransaction[]; inventory: any[] }>('/api/gifts'),
      apiFetch<{ users: PublicUser[] }>('/api/users/search'),
    ]);
    setBattles(pkRes.battles);
    setGifts(giftRes.catalog);
    setGiftHistory(giftRes.history);
    setInventory(giftRes.inventory);
    setAllUsers(usersRes.users.filter((u) => u.id !== currentUser?.id));
    if (giftRes.catalog.length > 0 && !selectedGiftId) {
      setSelectedGiftId(giftRes.catalog[0].id);
    }
  }

  useEffect(() => {
    loadAll().catch(() => {});
  }, [currentUser?.id]);

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;

    const onPkCreated = (b: PkBattle) => setBattles((prev) => [b, ...prev.filter((x) => x.id !== b.id)]);
    const onPkUpdated = (b: PkBattle) => setBattles((prev) => prev.map((x) => (x.id === b.id ? b : x)));
    const onPkCompleted = (b: PkBattle) => setBattles((prev) => prev.map((x) => (x.id === b.id ? b : x)));
    const onReaction = (rx: PkReaction) => {
      setReactions((prev) => [...prev.slice(-8), rx]);
      setTimeout(() => {
        setReactions((prev) => prev.filter((item) => item.id !== rx.id));
      }, 2200);
    };

    socket.on('pk:created', onPkCreated);
    socket.on('pk:updated', onPkUpdated);
    socket.on('pk:completed', onPkCompleted);
    socket.on('pk:reaction', onReaction);

    return () => {
      socket.off('pk:created', onPkCreated);
      socket.off('pk:updated', onPkUpdated);
      socket.off('pk:completed', onPkCompleted);
      socket.off('pk:reaction', onReaction);
    };
  }, [currentUser?.id]);

  async function handleCreatePk(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUser) return onOpenAuth();
    setStatusMsg(null);
    try {
      await apiFetch('/api/pk/create', {
        method: 'POST',
        body: JSON.stringify({ opponentId, title: pkTitle, durationSec: pkDuration }),
      });
      setShowCreatePk(false);
      setPkTitle('');
      loadAll();
    } catch (err: any) {
      setStatusMsg(err.message);
    }
  }

  async function handleRespondPk(battleId: string, accept: boolean) {
    try {
      await apiFetch(`/api/pk/${battleId}/respond`, {
        method: 'POST',
        body: JSON.stringify({ accept }),
      });
      loadAll();
    } catch (err: any) {
      setStatusMsg(err.message);
    }
  }

  async function handleSendGiftSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUser) return onOpenAuth();
    if (!giftModalTarget || !selectedGiftId) return;
    setStatusMsg(null);
    try {
      const res = await apiFetch<{ user: PublicUser }>('/api/gifts/send', {
        method: 'POST',
        body: JSON.stringify({
          giftId: selectedGiftId,
          recipientId: giftModalTarget.recipientId,
          battleId: giftModalTarget.battleId,
          quantity: giftQty,
        }),
      });
      onUserUpdated(res.user);
      setGiftModalTarget(null);
      loadAll();
    } catch (err: any) {
      setStatusMsg(err.message);
    }
  }

  const activeBattles = battles.filter((b) => b.status === 'active' || b.status === 'pending');
  const completedBattles = battles.filter((b) => b.status === 'completed' || b.status === 'cancelled');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">PK Arena & Royal Gifts</h1>
          <p className="text-sm text-slate-400">Live timed duels, gift scoring, animated reactions, and inventory</p>
        </div>
        <button
          onClick={() => (currentUser ? setShowCreatePk(true) : onOpenAuth())}
          className="h-11 px-5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" /> Challenge Player to PK
        </button>
      </div>

      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#110D1B] border border-white/10 w-fit">
        {[
          { id: 'pk', label: 'PK Battles', icon: Swords },
          { id: 'gallery', label: 'Gift Gallery', icon: Gift },
          { id: 'inventory', label: 'My Collection', icon: Package },
          { id: 'history', label: 'Gift History', icon: History },
        ].map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => setSubTab(tab.id as any)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                subTab === tab.id ? 'bg-purple-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {tab.label}
            </button>
          );
        })}
      </div>

      {statusMsg && (
        <div className="px-4 py-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-sm text-rose-200">
          {statusMsg}
        </div>
      )}

      {subTab === 'pk' && (
        <div className="space-y-6">
          {/* Active & Pending PK Battles */}
          {activeBattles.length === 0 ? (
            <div className="rounded-2xl bg-[#110D1B] border border-white/10 p-8 text-center">
              <Swords className="w-8 h-8 text-purple-400 mx-auto mb-3" />
              <h3 className="text-base font-semibold text-white mb-1">No Active PK Battles</h3>
              <p className="text-sm text-slate-400 mb-4">
                Challenge another registered player to a timed gift duel.
              </p>
              <button
                onClick={() => (currentUser ? setShowCreatePk(true) : onOpenAuth())}
                className="h-10 px-5 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white"
              >
                Start a PK Challenge
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {activeBattles.map((b) => {
                const total = Math.max(1, b.challengerScore + b.opponentScore);
                const leftPct = b.challengerScore + b.opponentScore === 0 ? 50 : Math.round((b.challengerScore / total) * 100);
                const remainingSec =
                  b.status === 'active' && b.startedAt
                    ? Math.max(0, Math.ceil(b.durationSec - (nowMs - new Date(b.startedAt).getTime()) / 1000))
                    : b.durationSec;
                const battleReactions = reactions.filter((r) => r.battleId === b.id);

                return (
                  <div key={b.id} className="rounded-2xl bg-[#110D1B] border border-purple-400/25 p-5 space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <h3 className="text-base font-semibold text-white">{b.title}</h3>
                        <div className="text-xs text-slate-400">
                          {b.status === 'active' ? 'Live Battle' : 'Pending Acceptance'} · {b.durationSec}s duel
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 font-mono-num text-sm font-bold text-amber-300">
                        <Timer className="w-4 h-4" /> {remainingSec}s
                      </div>
                    </div>

                    {/* Competitors */}
                    <div className="grid grid-cols-2 gap-4 items-center">
                      <div className="p-3 rounded-xl bg-[#181229] border border-purple-500/20 flex items-center gap-3">
                        <Avatar name={b.challengerName} src={b.challengerAvatar} size="md" />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-white truncate">{b.challengerName}</div>
                          <div className="text-xs font-mono-num text-purple-300">{b.challengerScore} pts</div>
                        </div>
                      </div>

                      <div className="p-3 rounded-xl bg-[#181229] border border-amber-500/20 flex items-center justify-end gap-3 text-right">
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-white truncate">{b.opponentName}</div>
                          <div className="text-xs font-mono-num text-amber-300">{b.opponentScore} pts</div>
                        </div>
                        <Avatar name={b.opponentName} src={b.opponentAvatar} size="md" />
                      </div>
                    </div>

                    {/* Score Bar */}
                    <div>
                      <div className="h-3 rounded-full bg-amber-500/30 overflow-hidden flex">
                        <div
                          className="bg-purple-500 transition-all duration-300"
                          style={{ width: `${leftPct}%` }}
                        />
                        <div
                          className="bg-amber-400 transition-all duration-300"
                          style={{ width: `${100 - leftPct}%` }}
                        />
                      </div>
                    </div>

                    {/* Live Reactions Stream */}
                    {battleReactions.length > 0 && (
                      <div className="flex flex-wrap gap-2 text-xs">
                        {battleReactions.map((r) => (
                          <span key={r.id} className="text-slate-200">
                            {r.emoji} {r.senderName} cheered {r.side === 'challenger' ? b.challengerName : b.opponentName}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Controls */}
                    {b.status === 'pending' ? (
                      <div className="flex items-center justify-between pt-2 border-t border-white/10">
                        <span className="text-xs text-slate-400">
                          {b.opponentId === currentUser?.id
                            ? 'You were challenged to this PK Battle.'
                            : `Waiting for ${b.opponentName} to accept...`}
                        </span>
                        {b.opponentId === currentUser?.id && (
                          <div className="flex gap-2">
                            <button
                              onClick={() => handleRespondPk(b.id, false)}
                              className="h-9 px-3 rounded-lg bg-white/10 text-xs text-slate-200"
                            >
                              Decline
                            </button>
                            <button
                              onClick={() => handleRespondPk(b.id, true)}
                              className="h-9 px-4 rounded-lg bg-purple-600 text-xs font-semibold text-white"
                            >
                              Accept Duel
                            </button>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
                        <div className="flex gap-2">
                          <button
                            onClick={() =>
                              setGiftModalTarget({
                                recipientId: b.challengerId,
                                recipientName: b.challengerName,
                                battleId: b.id,
                              })
                            }
                            className="h-9 px-3 rounded-lg bg-purple-600/25 hover:bg-purple-600/40 text-xs font-semibold text-purple-200 inline-flex items-center gap-1"
                          >
                            <Gift className="w-3.5 h-3.5" /> Support {b.challengerName}
                          </button>
                          <button
                            onClick={() =>
                              setGiftModalTarget({
                                recipientId: b.opponentId,
                                recipientName: b.opponentName,
                                battleId: b.id,
                              })
                            }
                            className="h-9 px-3 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 text-xs font-semibold text-amber-200 inline-flex items-center gap-1"
                          >
                            <Gift className="w-3.5 h-3.5" /> Support {b.opponentName}
                          </button>
                        </div>
                        <div className="flex gap-1">
                          {['🔥', '👑', '⚔️'].map((em) => (
                            <button
                              key={em}
                              onClick={() =>
                                getSocket()?.emit('pk:react', { battleId: b.id, side: 'challenger', emoji: em })
                              }
                              className="w-9 h-9 rounded-lg bg-white/5 hover:bg-white/15 text-base"
                            >
                              {em}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Completed Battle History */}
          {completedBattles.length > 0 && (
            <div className="rounded-2xl bg-[#110D1B] border border-white/10 p-5">
              <h3 className="text-base font-semibold text-white mb-4">PK Battle History</h3>
              <div className="divide-y divide-white/5">
                {completedBattles.map((b) => {
                  const winnerName =
                    b.winnerId === b.challengerId
                      ? b.challengerName
                      : b.winnerId === b.opponentId
                        ? b.opponentName
                        : 'Draw';
                  return (
                    <div key={b.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
                      <div>
                        <div className="font-medium text-white">{b.title}</div>
                        <div className="text-xs text-slate-400">
                          {b.challengerName} ({b.challengerScore}) vs {b.opponentName} ({b.opponentScore})
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-xs font-semibold text-amber-300 flex items-center gap-1 justify-end">
                          <Crown className="w-3.5 h-3.5" /> {b.status === 'cancelled' ? 'Declined' : `Winner: ${winnerName}`}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono-num">
                          {new Date(b.createdAt).toLocaleDateString()}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {subTab === 'gallery' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {gifts.map((gift) => {
            const species = ANIMAL_GIFT_MEDIA[gift.iconKey]?.species || '3D Animal & Bird Gift';
            return (
              <div
                key={gift.id}
                className="rounded-2xl bg-[#110D1B] border border-white/10 p-5 flex flex-col justify-between gap-4 hover:border-purple-400/40 transition-colors"
              >
                <div className="flex items-start gap-4">
                  <Gift3DCardFrame
                    imageUrl={gift.imageUrl}
                    iconKey={gift.iconKey}
                    title={gift.name}
                    className="w-24 h-24 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-purple-300 mb-0.5">{species}</div>
                    <h3 className="text-base font-semibold text-white">{gift.name}</h3>
                    <div className="text-xs text-slate-400 mb-1.5">
                      {gift.category} · {gift.animationType} 3D effect
                    </div>
                    <p className="text-xs text-slate-400 leading-relaxed">{gift.description}</p>
                  </div>
                </div>
                <div className="flex items-center justify-between pt-3 border-t border-white/10">
                  <span className="text-sm font-bold font-mono-num text-amber-300">{gift.price} coins</span>
                  <button
                    onClick={() => {
                      if (!currentUser) return onOpenAuth();
                      if (allUsers.length === 0) {
                        setStatusMsg('No other registered players available to receive gifts yet.');
                        return;
                      }
                      setSelectedGiftId(gift.id);
                      setGiftModalTarget({
                        recipientId: allUsers[0].id,
                        recipientName: allUsers[0].displayName,
                      });
                    }}
                    className="h-9 px-4 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white"
                  >
                    Send 3D Gift
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {subTab === 'inventory' && (
        <div className="rounded-2xl bg-[#110D1B] border border-white/10 p-6">
          <h3 className="text-base font-semibold text-white mb-4">Received 3D Animal & Bird Collection</h3>
          {!currentUser ? (
            <p className="text-sm text-slate-400">Sign in to view your received gift collection.</p>
          ) : inventory.length === 0 ? (
            <p className="text-sm text-slate-400">You have not received any 3D animal or bird gifts yet.</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
              {inventory.map((item) => (
                <div key={item.id} className="p-3.5 rounded-2xl bg-[#181229] border border-white/10 text-center space-y-2">
                  <Gift3DCardFrame
                    imageUrl={item.imageUrl}
                    iconKey={item.iconKey}
                    title={item.name}
                    className="w-full"
                  />
                  <div className="text-sm font-semibold text-white">{item.name}</div>
                  <div className="text-xs font-mono-num text-amber-300">×{item.quantity}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === 'history' && (
        <div className="rounded-2xl bg-[#110D1B] border border-white/10 p-6">
          <h3 className="text-base font-semibold text-white mb-4">Recent Gift Transactions</h3>
          {giftHistory.length === 0 ? (
            <p className="text-sm text-slate-400">No gift transactions recorded yet.</p>
          ) : (
            <div className="divide-y divide-white/5">
              {giftHistory.map((tx) => (
                <div key={tx.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <GiftIcon iconKey={tx.iconKey} imageUrl={tx.imageUrl} name={tx.giftName} className="w-10 h-10" />
                    <div className="text-sm truncate">
                      <span className="font-semibold text-white">{tx.senderName}</span>{' '}
                      <span className="text-slate-400">sent {tx.quantity}× {tx.giftName} to</span>{' '}
                      <span className="font-semibold text-purple-300">{tx.recipientName}</span>
                    </div>
                  </div>
                  <span className="text-xs font-mono-num text-amber-300 shrink-0">{tx.totalCoins} coins</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Create PK Modal */}
      {showCreatePk && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#120E1D] border border-purple-400/20 p-6">
            <h3 className="text-lg font-semibold text-white mb-4">Launch PK Battle Challenge</h3>
            {allUsers.length === 0 ? (
              <div className="space-y-4">
                <p className="text-sm text-slate-400">
                  Another registered player is required to start a 1v1 PK Battle. Invite a friend or open another browser session to register a second player.
                </p>
                <button
                  onClick={() => setShowCreatePk(false)}
                  className="w-full h-10 rounded-xl bg-white/10 text-sm text-white"
                >
                  Close
                </button>
              </div>
            ) : (
              <form onSubmit={handleCreatePk} className="space-y-4">
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Opponent</label>
                  <select
                    required
                    value={opponentId || allUsers[0]?.id}
                    onChange={(e) => setOpponentId(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl bg-[#09070F] border border-white/10 text-sm text-white"
                  >
                    {allUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.displayName} (@{u.username})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Battle Title</label>
                  <input
                    value={pkTitle}
                    onChange={(e) => setPkTitle(e.target.value)}
                    placeholder="Crown Duel Showdown"
                    className="w-full h-11 px-3.5 rounded-xl bg-[#09070F] border border-white/10 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Duration</label>
                  <select
                    value={pkDuration}
                    onChange={(e) => setPkDuration(Number(e.target.value))}
                    className="w-full h-11 px-3 rounded-xl bg-[#09070F] border border-white/10 text-sm text-white"
                  >
                    <option value={60}>60 Seconds</option>
                    <option value={90}>90 Seconds</option>
                    <option value={120}>120 Seconds</option>
                  </select>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setShowCreatePk(false)} className="h-10 px-4 rounded-xl bg-white/5 text-sm text-slate-300">
                    Cancel
                  </button>
                  <button
                    type="submit"
                    onClick={() => {
                      if (!opponentId && allUsers[0]) setOpponentId(allUsers[0].id);
                    }}
                    className="h-10 px-5 rounded-xl bg-purple-600 hover:bg-purple-500 text-sm font-semibold text-white"
                  >
                    Send Challenge
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Send Gift Modal */}
      {giftModalTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#120E1D] border border-purple-400/20 p-6">
            <h3 className="text-base font-semibold text-white mb-1">Send Gift</h3>
            <p className="text-xs text-slate-400 mb-4">
              Your balance: <span className="font-mono-num text-amber-300">{currentUser?.coins.toLocaleString()}</span> coins
            </p>
            <form onSubmit={handleSendGiftSubmit} className="space-y-4">
              {!giftModalTarget.battleId && (
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Recipient</label>
                  <select
                    value={giftModalTarget.recipientId}
                    onChange={(e) => {
                      const u = allUsers.find((x) => x.id === e.target.value);
                      if (u) setGiftModalTarget({ recipientId: u.id, recipientName: u.displayName });
                    }}
                    className="w-full h-10 px-3 rounded-xl bg-[#09070F] border border-white/10 text-sm text-white"
                  >
                    {allUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.displayName} (@{u.username})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="grid grid-cols-3 gap-2.5">
                {gifts.map((g) => (
                  <button
                    type="button"
                    key={g.id}
                    onClick={() => setSelectedGiftId(g.id)}
                    className={`p-2.5 rounded-xl border text-center transition-colors ${
                      selectedGiftId === g.id ? 'bg-purple-600/25 border-purple-400' : 'bg-[#0A0812] border-white/10 hover:border-white/25'
                    }`}
                  >
                    <div className="flex justify-center mb-1.5">
                      <GiftIcon iconKey={g.iconKey} imageUrl={g.imageUrl} name={g.name} className="w-14 h-14" />
                    </div>
                    <div className="text-xs font-medium text-white truncate">{g.name}</div>
                    <div className="text-[11px] font-mono-num text-amber-300">{g.price}</div>
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between">
                <label className="text-xs text-slate-300">Quantity</label>
                <input
                  type="number"
                  min={1}
                  max={25}
                  value={giftQty}
                  onChange={(e) => setGiftQty(Math.max(1, Number(e.target.value)))}
                  className="w-24 h-10 px-3 rounded-xl bg-[#09070F] border border-white/10 text-sm text-white font-mono-num"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setGiftModalTarget(null)} className="h-10 px-4 rounded-xl bg-white/5 text-sm text-slate-300">
                  Cancel
                </button>
                <button type="submit" className="h-10 px-5 rounded-xl bg-amber-500 text-black text-sm font-semibold">
                  Send Gift
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
