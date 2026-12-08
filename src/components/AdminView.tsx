import React, { useEffect, useState } from 'react';
import { Activity, Ban, CheckCircle2, Gamepad2, Gift, Lock, Megaphone, Mic, Shield, Trash2, Users } from 'lucide-react';
import { apiFetch, setAuthToken } from '../lib/api.ts';
import { GiftIcon } from './GiftIcon.tsx';
import type { PublicUser } from '../shared/types.ts';

interface AdminViewProps {
  currentUser: PublicUser | null;
  onUserUpdated: (user: PublicUser) => void;
  onOpenAuth: () => void;
}

export const AdminView: React.FC<AdminViewProps> = ({ currentUser, onUserUpdated, onOpenAuth }) => {
  const [adminStatus, setAdminStatus] = useState<{
    configuredViaEnv: boolean;
    claimedInDb: boolean;
    isAdmin: boolean;
  } | null>(null);
  const [passcode, setPasscode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);

  const [tab, setTab] = useState<'users' | 'rooms' | 'gifts' | 'games' | 'reports' | 'announcements' | 'logs'>('users');
  const [overview, setOverview] = useState<any | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Create gift state
  const [giftName, setGiftName] = useState('');
  const [giftPrice, setGiftPrice] = useState(200);
  const [giftIcon, setGiftIcon] = useState('lion');

  // Create announcement state
  const [annTitle, setAnnTitle] = useState('');
  const [annContent, setAnnContent] = useState('');

  async function checkStatus() {
    if (!currentUser) return;
    const st = await apiFetch<any>('/api/admin/status');
    setAdminStatus(st);
    if (st.isAdmin) {
      loadOverview();
    }
  }

  async function loadOverview() {
    const data = await apiFetch<any>('/api/admin/overview');
    setOverview(data);
  }

  useEffect(() => {
    checkStatus().catch(() => {});
  }, [currentUser?.id, currentUser?.role]);

  if (!currentUser) {
    return (
      <div className="rounded-2xl bg-[#110D1B] border border-white/10 p-10 text-center space-y-3">
        <Shield className="w-8 h-8 text-purple-400 mx-auto" />
        <h2 className="text-lg font-semibold text-white">Admin Console</h2>
        <p className="text-sm text-slate-400">Sign in first to access or claim Admin access.</p>
        <button onClick={onOpenAuth} className="h-10 px-5 rounded-xl bg-purple-600 text-xs font-semibold text-white">
          Sign In
        </button>
      </div>
    );
  }

  if (adminStatus && !adminStatus.isAdmin) {
    const isFirstRunSetup = !adminStatus.configuredViaEnv && !adminStatus.claimedInDb;
    return (
      <div className="max-w-md mx-auto rounded-2xl bg-[#110D1B] border border-purple-400/25 p-6 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-purple-600/20 flex items-center justify-center">
            <Lock className="w-5 h-5 text-purple-300" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-white">
              {isFirstRunSetup ? 'Set Initial Admin Passcode' : 'Admin Verification Required'}
            </h2>
            <p className="text-xs text-slate-400">
              {isFirstRunSetup
                ? 'Choose a passcode (min 6 chars) to claim Admin privileges for this Royal Life instance.'
                : 'Enter the server admin passcode to unlock moderation controls.'}
            </p>
          </div>
        </div>

        {authError && (
          <div className="px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200">
            {authError}
          </div>
        )}

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setAuthError(null);
            try {
              const res = await apiFetch<{ user: PublicUser; token: string }>('/api/admin/claim', {
                method: 'POST',
                body: JSON.stringify({ passcode }),
              });
              setAuthToken(res.token);
              onUserUpdated(res.user);
              setPasscode('');
            } catch (err: any) {
              setAuthError(err.message);
            }
          }}
          className="space-y-3"
        >
          <input
            type="password"
            required
            minLength={6}
            value={passcode}
            onChange={(e) => setPasscode(e.target.value)}
            placeholder={isFirstRunSetup ? 'Create admin passcode' : 'Enter admin passcode'}
            className="w-full h-11 px-3.5 rounded-xl bg-[#09070F] border border-white/10 text-sm text-white"
          />
          <button
            type="submit"
            className="w-full h-11 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white"
          >
            {isFirstRunSetup ? 'Claim Admin Access' : 'Verify Passcode'}
          </button>
        </form>
      </div>
    );
  }

  if (!overview) {
    return <div className="text-sm text-slate-400 py-10 text-center">Loading Admin Console...</div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-white">Admin Control Center</h1>
        <p className="text-sm text-slate-400">Manage users, voice rooms, gifts, mini-games, reports, and announcements</p>
      </div>

      {feedback && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-xs text-emerald-200">
          {feedback}
        </div>
      )}

      {/* Admin Tabs */}
      <div className="flex flex-wrap gap-1 p-1 rounded-xl bg-[#110D1B] border border-white/10">
        {[
          { id: 'users', label: `Users (${overview.users.length})`, icon: Users },
          { id: 'rooms', label: `Rooms (${overview.rooms.length})`, icon: Mic },
          { id: 'gifts', label: `Gifts (${overview.gifts.length})`, icon: Gift },
          { id: 'games', label: `Games (${overview.games.length})`, icon: Gamepad2 },
          { id: 'reports', label: `Reports (${overview.reports.length})`, icon: Ban },
          { id: 'announcements', label: 'Announcements', icon: Megaphone },
          { id: 'logs', label: 'Activity Logs', icon: Activity },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id as any)}
              className={`px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap ${
                tab === t.id ? 'bg-purple-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {/* USERS */}
      {tab === 'users' && (
        <div className="rounded-2xl bg-[#110D1B] border border-white/10 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-white/10 text-xs text-slate-400">
              <tr>
                <th className="p-3.5">Player</th>
                <th className="p-3.5">ID</th>
                <th className="p-3.5">Role</th>
                <th className="p-3.5 text-right">Coins</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {overview.users.map((u: PublicUser) => (
                <tr key={u.id} className="hover:bg-white/[0.02]">
                  <td className="p-3.5">
                    <div className="font-medium text-white">{u.displayName}</div>
                    <div className="text-xs text-slate-400">@{u.username}</div>
                  </td>
                  <td className="p-3.5 font-mono-num text-xs text-purple-300">{u.id}</td>
                  <td className="p-3.5">
                    <select
                      value={u.role}
                      disabled={u.id === currentUser.id}
                      onChange={async (e) => {
                        await apiFetch(`/api/admin/users/${u.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ role: e.target.value }),
                        });
                        loadOverview();
                      }}
                      className="h-8 px-2 rounded-lg bg-[#09070F] border border-white/10 text-xs text-white"
                    >
                      <option value="user">user</option>
                      <option value="moderator">moderator</option>
                      <option value="admin">admin</option>
                    </select>
                  </td>
                  <td className="p-3.5 text-right font-mono-num text-amber-300">{u.coins.toLocaleString()}</td>
                  <td className="p-3.5 text-xs">
                    {u.isSuspended ? (
                      <span className="text-rose-300">Suspended</span>
                    ) : u.isOnline ? (
                      <span className="text-emerald-300">Online</span>
                    ) : (
                      <span className="text-slate-400">Active</span>
                    )}
                  </td>
                  <td className="p-3.5 text-right space-x-2 whitespace-nowrap">
                    <button
                      onClick={async () => {
                        await apiFetch(`/api/admin/users/${u.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ coinDelta: 500 }),
                        });
                        setFeedback(`Granted +500 coins to ${u.displayName}`);
                        loadOverview();
                      }}
                      className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-xs text-amber-300"
                    >
                      +500 Coins
                    </button>
                    {u.id !== currentUser.id && (
                      <button
                        onClick={async () => {
                          await apiFetch(`/api/admin/users/${u.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({
                              isSuspended: !u.isSuspended,
                              suspendedReason: !u.isSuspended ? 'Moderated by admin' : null,
                            }),
                          });
                          loadOverview();
                        }}
                        className={`px-2.5 py-1 rounded-lg text-xs ${
                          u.isSuspended ? 'bg-emerald-600/20 text-emerald-200' : 'bg-rose-600/20 text-rose-200'
                        }`}
                      >
                        {u.isSuspended ? 'Unsuspend' : 'Suspend'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ROOMS */}
      {tab === 'rooms' && (
        <div className="rounded-2xl bg-[#110D1B] border border-white/10 p-5 divide-y divide-white/5">
          {overview.rooms.map((r: any) => (
            <div key={r.id} className="py-3 flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold text-white">
                  {r.title} {!r.isActive && <span className="text-rose-400 text-xs">(Closed)</span>}
                </div>
                <div className="text-xs text-slate-400">
                  Host: {r.ownerName} · {r.category} · {r.seatCount} seats
                </div>
              </div>
              {r.isActive && (
                <button
                  onClick={async () => {
                    await apiFetch(`/api/admin/rooms/${r.id}`, { method: 'DELETE' });
                    loadOverview();
                  }}
                  className="h-9 px-3 rounded-lg bg-rose-600/20 text-xs font-semibold text-rose-200 inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Close Room
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* GIFTS */}
      {tab === 'gifts' && (
        <div className="space-y-5">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiFetch('/api/admin/gifts', {
                method: 'POST',
                body: JSON.stringify({ name: giftName, price: giftPrice, iconKey: giftIcon, description: 'Custom admin gift' }),
              });
              setGiftName('');
              setFeedback('Added new virtual gift.');
              loadOverview();
            }}
            className="rounded-2xl bg-[#110D1B] border border-white/10 p-5 flex flex-wrap items-end gap-3"
          >
            <div className="flex-1 min-w-[160px]">
              <label className="block text-xs text-slate-300 mb-1">New 3D Gift Name</label>
              <input
                required
                value={giftName}
                onChange={(e) => setGiftName(e.target.value)}
                placeholder="Golden Falcon"
                className="w-full h-10 px-3 rounded-xl bg-[#09070F] border border-white/10 text-sm text-white"
              />
            </div>
            <div className="w-28">
              <label className="block text-xs text-slate-300 mb-1">Price</label>
              <input
                type="number"
                min={1}
                value={giftPrice}
                onChange={(e) => setGiftPrice(Number(e.target.value))}
                className="w-full h-10 px-3 rounded-xl bg-[#09070F] border border-white/10 text-sm text-white font-mono-num"
              />
            </div>
            <div className="w-40">
              <label className="block text-xs text-slate-300 mb-1">3D Animal / Bird Model</label>
              <select
                value={giftIcon}
                onChange={(e) => setGiftIcon(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-[#09070F] border border-white/10 text-sm text-white"
              >
                <option value="swan">3D Crystal Swan</option>
                <option value="owl">3D Sapphire Owl</option>
                <option value="peacock">3D Jeweled Peacock</option>
                <option value="eagle">3D Golden Eagle</option>
                <option value="lion">3D Crowned Lion</option>
                <option value="phoenix">3D Royal Phoenix</option>
              </select>
            </div>
            <button type="submit" className="h-10 px-4 rounded-xl bg-purple-600 text-xs font-semibold text-white">
              Add 3D Gift
            </button>
          </form>

          <div className="rounded-2xl bg-[#110D1B] border border-white/10 p-5 divide-y divide-white/5">
            {overview.gifts.map((g: any) => (
              <div key={g.id} className="py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <GiftIcon iconKey={g.iconKey} imageUrl={g.imageUrl} name={g.name} className="w-10 h-10" />
                  <div>
                    <div className="text-sm font-semibold text-white">{g.name}</div>
                    <div className="text-xs font-mono-num text-amber-300">{g.price} coins</div>
                  </div>
                </div>
                <button
                  onClick={async () => {
                    await apiFetch(`/api/admin/gifts/${g.id}`, {
                      method: 'PATCH',
                      body: JSON.stringify({ isActive: !g.isActive }),
                    });
                    loadOverview();
                  }}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold ${
                    g.isActive ? 'bg-emerald-600/20 text-emerald-200' : 'bg-white/10 text-slate-400'
                  }`}
                >
                  {g.isActive ? 'Active' : 'Disabled'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* GAMES */}
      {tab === 'games' && (
        <div className="rounded-2xl bg-[#110D1B] border border-white/10 p-5 divide-y divide-white/5">
          {overview.games.map((g: any) => (
            <div key={g.id} className="py-3 flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold text-white">{g.name}</div>
                <div className="text-xs text-slate-400">
                  {g.category} · Reward: <span className="font-mono-num text-amber-300">{g.rewardCoins} coins</span>
                </div>
              </div>
              <button
                onClick={async () => {
                  await apiFetch(`/api/admin/games/${g.id}`, {
                    method: 'PATCH',
                    body: JSON.stringify({ isEnabled: !g.isEnabled }),
                  });
                  loadOverview();
                }}
                className={`h-8 px-3 rounded-lg text-xs font-semibold ${
                  g.isEnabled ? 'bg-emerald-600/20 text-emerald-200' : 'bg-rose-600/20 text-rose-200'
                }`}
              >
                {g.isEnabled ? 'Enabled' : 'Disabled'}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* REPORTS */}
      {tab === 'reports' && (
        <div className="rounded-2xl bg-[#110D1B] border border-white/10 p-5 divide-y divide-white/5">
          {overview.reports.length === 0 ? (
            <p className="text-sm text-slate-400">No reports filed.</p>
          ) : (
            overview.reports.map((rep: any) => (
              <div key={rep.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-white">
                    {rep.targetType.toUpperCase()} ({rep.targetId}) — <span className="text-amber-300">{rep.status}</span>
                  </div>
                  <div className="text-xs text-slate-400">
                    By {rep.reporterName}: {rep.reason}
                  </div>
                </div>
                {rep.status === 'open' && (
                  <div className="flex gap-2">
                    <button
                      onClick={async () => {
                        await apiFetch(`/api/admin/reports/${rep.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ status: 'resolved', resolutionNote: 'Reviewed by admin' }),
                        });
                        loadOverview();
                      }}
                      className="h-8 px-3 rounded-lg bg-emerald-600/25 text-xs text-emerald-200 inline-flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Resolve
                    </button>
                    <button
                      onClick={async () => {
                        await apiFetch(`/api/admin/reports/${rep.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ status: 'dismissed', resolutionNote: 'No action needed' }),
                        });
                        loadOverview();
                      }}
                      className="h-8 px-3 rounded-lg bg-white/10 text-xs text-slate-300"
                    >
                      Dismiss
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* ANNOUNCEMENTS */}
      {tab === 'announcements' && (
        <div className="space-y-5">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiFetch('/api/admin/announcements', {
                method: 'POST',
                body: JSON.stringify({ title: annTitle, content: annContent }),
              });
              setAnnTitle('');
              setAnnContent('');
              setFeedback('Published platform announcement.');
              loadOverview();
            }}
            className="rounded-2xl bg-[#110D1B] border border-white/10 p-5 space-y-3"
          >
            <h3 className="text-sm font-semibold text-white">Broadcast Announcement</h3>
            <input
              required
              value={annTitle}
              onChange={(e) => setAnnTitle(e.target.value)}
              placeholder="Announcement title"
              className="w-full h-10 px-3.5 rounded-xl bg-[#09070F] border border-white/10 text-sm text-white"
            />
            <textarea
              required
              rows={2}
              value={annContent}
              onChange={(e) => setAnnContent(e.target.value)}
              placeholder="Message for all Royal Life players..."
              className="w-full p-3.5 rounded-xl bg-[#09070F] border border-white/10 text-sm text-white"
            />
            <button type="submit" className="h-10 px-4 rounded-xl bg-purple-600 text-xs font-semibold text-white">
              Publish Announcement
            </button>
          </form>

          <div className="rounded-2xl bg-[#110D1B] border border-white/10 p-5 divide-y divide-white/5">
            {overview.announcements.map((a: any) => (
              <div key={a.id} className="py-3 flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-white">{a.title}</div>
                  <div className="text-xs text-slate-400">{a.content}</div>
                </div>
                {a.isActive && (
                  <button
                    onClick={async () => {
                      await apiFetch(`/api/admin/announcements/${a.id}`, { method: 'DELETE' });
                      loadOverview();
                    }}
                    className="h-8 px-3 rounded-lg bg-white/10 text-xs text-slate-300"
                  >
                    Archive
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ACTIVITY LOGS */}
      {tab === 'logs' && (
        <div className="rounded-2xl bg-[#110D1B] border border-white/10 p-5 divide-y divide-white/5">
          {overview.activityLogs.map((log: any) => (
            <div key={log.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
              <div>
                <span className="font-semibold text-white">{log.actorName}</span>{' '}
                <span className="text-purple-300">{log.action}</span>{' '}
                <span className="text-slate-400">({log.target}) {log.details}</span>
              </div>
              <span className="font-mono-num text-slate-500 shrink-0">
                {new Date(log.createdAt).toLocaleString()}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
