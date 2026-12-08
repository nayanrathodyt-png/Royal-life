import React, { useState } from 'react';
import { Crown, X } from 'lucide-react';
import { apiFetch, setAuthToken } from '../lib/api.ts';
import type { PublicUser } from '../shared/types.ts';

interface AuthModalProps {
  open: boolean;
  onClose?: () => void;
  onSuccess: (user: PublicUser, token: string) => void;
  allowClose?: boolean;
}

export const AuthModal: React.FC<AuthModalProps> = ({ open, onClose, onSuccess, allowClose = true }) => {
  const [mode, setMode] = useState<'login' | 'register'>('register');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'register') {
        const res = await apiFetch<{ token: string; user: PublicUser }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ username, displayName: displayName || username, email, password }),
        });
        setAuthToken(res.token);
        onSuccess(res.user, res.token);
      } else {
        const res = await apiFetch<{ token: string; user: PublicUser }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ identifier, password }),
        });
        setAuthToken(res.token);
        onSuccess(res.user, res.token);
      }
    } catch (err: any) {
      setError(err.message || 'Authentication failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-2xl bg-[#120E1D] border border-purple-400/20 p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-purple-600/20 border border-purple-400/30 flex items-center justify-center">
              <Crown className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-white tracking-wide">Royal Life</h2>
              <p className="text-xs text-slate-400">Voice rooms, gifts & live multiplayer</p>
            </div>
          </div>
          {allowClose && onClose && (
            <button
              onClick={onClose}
              aria-label="Close sign in"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-white/5"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#0A0812] border border-white/5 mb-5">
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
              mode === 'register' ? 'bg-purple-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Create Account
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
              mode === 'login' ? 'bg-purple-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Sign In
          </button>
        </div>

        {error && (
          <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-sm text-rose-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' ? (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Username</label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="royal_ace"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#09070F] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-purple-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Display Name</label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Ace Sovereign"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#09070F] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-purple-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Email Address</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#09070F] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-purple-500"
                />
              </div>
            </>
          ) : (
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Username or Email</label>
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="royal_ace or you@example.com"
                className="w-full h-11 px-3.5 rounded-xl bg-[#09070F] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-purple-500"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Password</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 6 characters"
              className="w-full h-11 px-3.5 rounded-xl bg-[#09070F] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-purple-500"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full h-11 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-60 text-white font-semibold text-sm transition-colors"
          >
            {loading ? 'Please wait...' : mode === 'register' ? 'Create Account & Claim 1,500 Coins' : 'Sign In to Royal Life'}
          </button>
        </form>
      </div>
    </div>
  );
};
