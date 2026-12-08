import React, { useEffect, useState } from 'react';
import { Award, Coins, Crown, Gift, Trophy } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { Avatar } from './Avatar.tsx';
import type { PublicUser, RankingEntry, RankingsPayload } from '../shared/types.ts';

interface RankingsViewProps {
  currentUser: PublicUser | null;
  onInspectUser: (userId: string) => void;
}

type RankingCategory = 'topPlayers' | 'topGifters' | 'topWinners' | 'topWealth';

const CATEGORY_TABS: {
  id: RankingCategory;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'topPlayers', label: 'Level & XP', subtitle: 'Highest ranked Royal Life players', icon: Crown },
  { id: 'topGifters', label: 'Top Gifters', subtitle: 'Generous patrons across voice rooms', icon: Gift },
  { id: 'topWinners', label: 'Game Champions', subtitle: 'Most multiplayer & arena victories', icon: Trophy },
  { id: 'topWealth', label: 'Royal Coins', subtitle: 'Largest Royal Coin treasuries', icon: Coins },
];

export const RankingsView: React.FC<RankingsViewProps> = ({ currentUser, onInspectUser }) => {
  const [data, setData] = useState<RankingsPayload | null>(null);
  const [category, setCategory] = useState<RankingCategory>('topPlayers');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiFetch<RankingsPayload>('/api/rankings')
      .then((res) => setData(res))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const entries: RankingEntry[] = data ? data[category] || [] : [];
  const topThree = entries.slice(0, 3);
  const restEntries = entries.slice(3);
  const activeMeta = CATEGORY_TABS.find((t) => t.id === category) || CATEGORY_TABS[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">Royal Rankings</h1>
          <p className="text-sm text-slate-400">{activeMeta.subtitle}</p>
        </div>

        <div className="flex flex-wrap gap-1 p-1 rounded-xl bg-[#110D1B] border border-white/10">
          {CATEGORY_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = category === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setCategory(tab.id)}
                className={`h-9 px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors ${
                  active ? 'bg-purple-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {loading ? (
        <div className="rounded-2xl bg-[#110D1B] border border-white/10 p-10 text-center text-sm text-slate-400">
          Loading live leaderboards...
        </div>
      ) : entries.length === 0 ? (
        <div className="rounded-2xl bg-[#110D1B] border border-white/10 p-10 text-center space-y-2">
          <Award className="w-8 h-8 text-purple-400 mx-auto" />
          <div className="text-base font-semibold text-white">No Ranked Players Yet</div>
          <p className="text-sm text-slate-400">
            Play mini-games, send gifts, or level up in voice rooms to claim the #1 spot.
          </p>
        </div>
      ) : (
        <>
          {/* Top 3 Podium */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {topThree.map((entry) => {
              const isMe = currentUser?.id === entry.userId;
              const rankColors =
                entry.rank === 1
                  ? 'border-amber-400/45 bg-gradient-to-b from-[#1E1530] to-[#110D1B]'
                  : entry.rank === 2
                    ? 'border-slate-300/30 bg-[#130F20]'
                    : 'border-amber-700/35 bg-[#120E1D]';
              return (
                <button
                  key={entry.userId}
                  onClick={() => onInspectUser(entry.userId)}
                  className={`rounded-2xl border p-5 text-left flex flex-col justify-between gap-4 hover:border-purple-400/50 transition-colors ${rankColors}`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`font-mono-num text-sm font-bold ${
                        entry.rank === 1
                          ? 'text-amber-300'
                          : entry.rank === 2
                            ? 'text-slate-200'
                            : 'text-amber-500'
                      }`}
                    >
                      #{entry.rank}
                    </span>
                    <span className="text-xs text-slate-400 font-mono-num">
                      Lv.{entry.level}
                      {isMe ? ' · You' : ''}
                    </span>
                  </div>

                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar
                      name={entry.displayName}
                      src={entry.avatarUrl}
                      frame={entry.avatarFrame}
                      size="md"
                      online={entry.isOnline}
                    />
                    <div className="min-w-0">
                      <div className="text-base font-semibold text-white truncate">{entry.displayName}</div>
                      <div className="text-xs text-slate-400 truncate">@{entry.username}</div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-white/10 flex items-center justify-between">
                    <span className="text-xs text-slate-400">{entry.metricLabel}</span>
                    <span className="font-mono-num text-base font-bold text-amber-300">
                      {entry.metricValue.toLocaleString()}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Remaining Leaderboard Table */}
          {restEntries.length > 0 && (
            <div className="rounded-2xl bg-[#110D1B] border border-white/10 overflow-hidden">
              <div className="divide-y divide-white/5">
                {restEntries.map((entry) => {
                  const isMe = currentUser?.id === entry.userId;
                  return (
                    <button
                      key={entry.userId}
                      onClick={() => onInspectUser(entry.userId)}
                      className={`w-full px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-[#181326] transition-colors text-left ${
                        isMe ? 'bg-purple-600/10' : ''
                      }`}
                    >
                      <div className="flex items-center gap-4 min-w-0">
                        <span className="w-7 text-xs font-mono-num font-semibold text-slate-400 shrink-0">
                          #{entry.rank}
                        </span>
                        <Avatar
                          name={entry.displayName}
                          src={entry.avatarUrl}
                          frame={entry.avatarFrame}
                          size="sm"
                          online={entry.isOnline}
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-white truncate">
                            {entry.displayName}
                            {isMe ? ' (You)' : ''}
                          </div>
                          <div className="text-xs text-slate-400 truncate">
                            @{entry.username} · Lv.{entry.level}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono-num text-sm font-bold text-amber-300">
                          {entry.metricValue.toLocaleString()}
                        </div>
                        <div className="text-[11px] text-slate-400">{entry.metricLabel}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
