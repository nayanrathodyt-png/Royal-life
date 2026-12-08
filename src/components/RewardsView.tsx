import React, { useEffect, useState } from 'react';
import { Award, CalendarCheck, Coins, ShoppingBag, Sparkles, Target } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { AchievementItem, CoinTransaction, MissionItem, PublicUser, ShopItem } from '../shared/types.ts';

interface RewardsViewProps {
  currentUser: PublicUser | null;
  initialSection?: 'tasks' | 'shop';
  onUserUpdated: (user: PublicUser) => void;
  onOpenAuth: () => void;
}

export const RewardsView: React.FC<RewardsViewProps> = ({
  currentUser,
  initialSection = 'tasks',
  onUserUpdated,
  onOpenAuth,
}) => {
  const [section, setSection] = useState<'tasks' | 'shop'>(initialSection);
  const [canClaimDaily, setCanClaimDaily] = useState(false);
  const [loginStreak, setLoginStreak] = useState(0);
  const [missions, setMissions] = useState<MissionItem[]>([]);
  const [achievements, setAchievements] = useState<AchievementItem[]>([]);
  const [shopItems, setShopItems] = useState<ShopItem[]>([]);
  const [transactions, setTransactions] = useState<CoinTransaction[]>([]);
  const [banner, setBanner] = useState<string | null>(null);

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  async function loadRewards() {
    if (!currentUser) return;
    const res = await apiFetch<any>('/api/rewards');
    setCanClaimDaily(res.canClaimDaily);
    setLoginStreak(res.loginStreak);
    setMissions(res.missions);
    setAchievements(res.achievements);
    setShopItems(res.shopItems);
    setTransactions(res.transactions);
  }

  useEffect(() => {
    loadRewards().catch(() => {});
  }, [currentUser?.id]);

  if (!currentUser) {
    return (
      <div className="rounded-2xl bg-[#110D1B] border border-white/10 p-10 text-center space-y-3">
        <Coins className="w-8 h-8 text-amber-400 mx-auto" />
        <h2 className="text-lg font-semibold text-white">Sign in to open Tasks, Rewards &amp; Royal Shop</h2>
        <button onClick={onOpenAuth} className="h-10 px-5 rounded-xl bg-purple-600 text-xs font-semibold text-white">
          Sign In
        </button>
      </div>
    );
  }

  async function claimDaily() {
    setBanner(null);
    try {
      const res = await apiFetch<{ reward: number; user: PublicUser }>('/api/rewards/daily', { method: 'POST' });
      onUserUpdated(res.user);
      setBanner(`Claimed +${res.reward} Royal Coins for your daily check-in.`);
      loadRewards();
    } catch (err: any) {
      setBanner(err.message);
    }
  }

  async function claimMission(key: string) {
    setBanner(null);
    try {
      const res = await apiFetch<{ rewardCoins: number; user: PublicUser }>(`/api/rewards/missions/${key}/claim`, {
        method: 'POST',
      });
      onUserUpdated(res.user);
      setBanner(`Mission complete! Earned +${res.rewardCoins} Royal Coins.`);
      loadRewards();
    } catch (err: any) {
      setBanner(err.message);
    }
  }

  async function buyOrEquipItem(item: ShopItem) {
    setBanner(null);
    try {
      const res = await apiFetch<{ user: PublicUser; equipped?: boolean }>(`/api/shop/${item.id}/buy`, { method: 'POST' });
      onUserUpdated(res.user);
      setBanner(res.equipped ? `Equipped ${item.name}.` : `Purchased & equipped ${item.name}!`);
      loadRewards();
    } catch (err: any) {
      setBanner(err.message);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">
            {section === 'shop' ? 'Royal Cosmetic Shop' : 'Tasks, Missions & Coins'}
          </h1>
          <p className="text-sm text-slate-400">
            {section === 'shop'
              ? 'Unlock avatar frames, profile badges, and voice room themes with Royal Coins'
              : 'Complete daily check-ins, missions, and achievements to earn Royal Coins'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#110D1B] border border-white/10">
            <button
              onClick={() => setSection('tasks')}
              className={`h-9 px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                section === 'tasks' ? 'bg-purple-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Tasks &amp; Coins
            </button>
            <button
              onClick={() => setSection('shop')}
              className={`h-9 px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                section === 'shop' ? 'bg-purple-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Royal Shop
            </button>
          </div>

          <div className="px-4 py-2 rounded-xl bg-[#161026] border border-amber-400/30 flex items-center gap-2">
            <Coins className="w-4 h-4 text-amber-400" />
            <span className="font-mono-num text-base font-bold text-amber-300">{currentUser.coins.toLocaleString()}</span>
          </div>
        </div>
      </div>

      {banner && (
        <div className="px-4 py-3 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-sm text-emerald-200">
          {banner}
        </div>
      )}

      {section === 'tasks' && (
        <>
          {/* Daily Check-In Card */}
          <div className="rounded-2xl bg-gradient-to-r from-[#1A1130] to-[#120D1F] border border-purple-400/25 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center shrink-0">
                <CalendarCheck className="w-6 h-6 text-amber-400" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-white">Daily Login Reward · {loginStreak} Day Streak</h2>
                <p className="text-xs text-slate-300">Check in daily to build your streak bonus up to 500 coins per day.</p>
              </div>
            </div>
            <button
              disabled={!canClaimDaily}
              onClick={claimDaily}
              className="h-11 px-5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-white/10 disabled:text-slate-400 text-black text-xs font-bold whitespace-nowrap shrink-0"
            >
              {canClaimDaily ? 'Claim Daily Coins' : 'Claimed Today'}
            </button>
          </div>

      {/* Daily Missions & Achievements */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-[#110D1B] border border-white/10 p-5 space-y-3">
          <h3 className="text-base font-semibold text-white flex items-center gap-2">
            <Target className="w-4 h-4 text-purple-400" /> Daily Missions
          </h3>
          <div className="space-y-3">
            {missions.map((m) => {
              const ready = m.progress >= m.target && !m.claimed;
              return (
                <div key={m.key} className="p-3.5 rounded-xl bg-[#181229] border border-white/5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white">{m.title}</div>
                    <div className="text-xs text-slate-400">{m.description}</div>
                    <div className="text-xs font-mono-num text-purple-300 mt-1">
                      Progress: {m.progress}/{m.target} · +{m.rewardCoins} coins
                    </div>
                  </div>
                  <button
                    disabled={!ready}
                    onClick={() => claimMission(m.key)}
                    className={`h-9 px-3.5 rounded-lg text-xs font-semibold shrink-0 ${
                      m.claimed
                        ? 'bg-white/5 text-slate-500'
                        : ready
                          ? 'bg-purple-600 hover:bg-purple-500 text-white'
                          : 'bg-white/5 text-slate-400'
                    }`}
                  >
                    {m.claimed ? 'Claimed' : ready ? 'Claim' : 'In Progress'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl bg-[#110D1B] border border-white/10 p-5 space-y-3">
          <h3 className="text-base font-semibold text-white flex items-center gap-2">
            <Award className="w-4 h-4 text-amber-400" /> Achievements
          </h3>
          <div className="space-y-3">
            {achievements.map((a) => (
              <div
                key={a.key}
                className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${
                  a.unlocked ? 'bg-amber-500/10 border-amber-400/30' : 'bg-[#181229] border-white/5 opacity-80'
                }`}
              >
                <div>
                  <div className="text-sm font-semibold text-white">{a.title}</div>
                  <div className="text-xs text-slate-400">{a.description}</div>
                </div>
                <span className="text-xs font-mono-num text-amber-300 shrink-0">
                  {a.unlocked ? 'Unlocked' : `+${a.rewardCoins}`}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Reward & Coin Ledger */}
      <div className="rounded-2xl bg-[#110D1B] border border-white/10 p-5">
        <h3 className="text-base font-semibold text-white mb-3">Coin & Reward History</h3>
        {transactions.length === 0 ? (
          <p className="text-sm text-slate-400">No coin transactions yet.</p>
        ) : (
          <div className="divide-y divide-white/5">
            {transactions.map((tx) => (
              <div key={tx.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                <div>
                  <div className="text-white">{tx.description}</div>
                  <div className="text-xs text-slate-500 font-mono-num">
                    {new Date(tx.createdAt).toLocaleString()}
                  </div>
                </div>
                <span
                  className={`font-mono-num font-semibold ${
                    tx.amount >= 0 ? 'text-emerald-300' : 'text-rose-300'
                  }`}
                >
                  {tx.amount >= 0 ? `+${tx.amount}` : tx.amount}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
        </>
      )}

      {/* Virtual Cosmetic Shop */}
      {section === 'shop' && (
        <div className="rounded-2xl bg-[#110D1B] border border-white/10 p-5 space-y-4">
          <h3 className="text-base font-semibold text-white flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 text-purple-400" /> Virtual Cosmetic Shop
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {shopItems.map((item) => (
              <div key={item.id} className="p-4 rounded-xl bg-[#181229] border border-white/10 flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center justify-between text-xs text-purple-300 mb-1">
                    <span className="capitalize">{item.type.replace('_', ' ')}</span>
                    <Sparkles className="w-3.5 h-3.5" />
                  </div>
                  <div className="text-sm font-semibold text-white">{item.name}</div>
                  <p className="text-xs text-slate-400 mt-1">{item.description}</p>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-white/5">
                  <span className="font-mono-num text-sm font-bold text-amber-300">{item.price} coins</span>
                  <button
                    onClick={() => buyOrEquipItem(item)}
                    className={`h-9 px-3.5 rounded-lg text-xs font-semibold ${
                      item.owned ? 'bg-white/10 hover:bg-white/15 text-white' : 'bg-purple-600 hover:bg-purple-500 text-white'
                    }`}
                  >
                    {item.owned ? (item.type === 'frame' ? 'Equip' : 'Owned') : 'Unlock'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
