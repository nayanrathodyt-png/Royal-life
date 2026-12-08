import React, { useEffect, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import {
  CheckCircle2,
  Crown,
  Dices,
  Flame,
  Gamepad2,
  Gem,
  HelpCircle,
  Mic,
  Play,
  RotateCcw,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-react';
import { apiFetch, getSocket } from '../lib/api.ts';
import { Avatar } from './Avatar.tsx';
import { GAME_MEDIA, type GameCatalogItem, type GameResultItem, type PublicUser } from '../shared/types.ts';

interface GamesViewProps {
  currentUser: PublicUser | null;
  initialGameId?: GameCatalogItem['id'] | null;
  onRefreshUser: () => void;
  onOpenAuth: () => void;
}

const CHESS_UNICODE: Record<string, string> = {
  wp: '♙', wn: '♘', wb: '♗', wr: '♖', wq: '♕', wk: '♔',
  bp: '♟', bn: '♞', bb: '♝', br: '♜', bq: '♛', bk: '♚',
};

export const GamesView: React.FC<GamesViewProps> = ({ currentUser, initialGameId, onRefreshUser, onOpenAuth }) => {
  const [games, setGames] = useState<GameCatalogItem[]>([]);
  const [history, setHistory] = useState<GameResultItem[]>([]);
  const [liveMatches, setLiveMatches] = useState<any[]>([]);
  const [activeMatch, setActiveMatch] = useState<any | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Chess square selection state
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [nowMs, setNowMs] = useState(Date.now());

  async function loadGames() {
    const res = await apiFetch<{ games: GameCatalogItem[]; history: GameResultItem[]; liveMatches: any[] }>('/api/games');
    setGames(res.games);
    setHistory(res.history);
    setLiveMatches(res.liveMatches);
  }

  useEffect(() => {
    loadGames().catch(() => {});
  }, []);

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;

    const onJoined = (m: any) => {
      setActiveMatch(m);
      setErrorMsg(null);
    };
    const onState = (m: any) => {
      setActiveMatch((prev: any) => (prev?.id === m.id ? m : prev));
      if (m.status === 'finished') {
        loadGames();
        onRefreshUser();
      }
    };
    const onLobby = (list: any[]) => setLiveMatches(list);
    const onErr = ({ error }: { error: string }) => setErrorMsg(error);

    socket.on('game:joined', onJoined);
    socket.on('game:state', onState);
    socket.on('game:lobby:updated', onLobby);
    socket.on('game:error', onErr);

    return () => {
      socket.off('game:joined', onJoined);
      socket.off('game:state', onState);
      socket.off('game:lobby:updated', onLobby);
      socket.off('game:error', onErr);
    };
  }, [currentUser?.id]);

  // If jumped directly from Home card, filter or highlight
  useEffect(() => {
    if (initialGameId) setSelectedCategory(initialGameId);
  }, [initialGameId]);

  function createMatch(gameId: GameCatalogItem['id']) {
    if (!currentUser) return onOpenAuth();
    setErrorMsg(null);
    getSocket()?.emit('game:create', { gameId });
  }

  function joinMatch(matchId: string) {
    if (!currentUser) return onOpenAuth();
    setErrorMsg(null);
    getSocket()?.emit('game:join', { matchId });
  }

  function leaveMatch() {
    if (!activeMatch) return;
    getSocket()?.emit('game:leave', { matchId: activeMatch.id });
    setActiveMatch(null);
    setSelectedSquare(null);
  }

  // =========================
  // ACTIVE MATCH RENDERERS
  // =========================
  if (activeMatch) {
    const isHost = activeMatch.hostId === currentUser?.id;
    const socket = getSocket();

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold text-white uppercase">{activeMatch.gameId.replace('_', ' ')}</h1>
            <p className="text-xs text-slate-400">
              Match {activeMatch.id} · {activeMatch.players.length}/{activeMatch.maxPlayers} players ·{' '}
              <span className="capitalize text-purple-300">{activeMatch.status}</span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            {activeMatch.status === 'waiting' && isHost && (
              <button
                onClick={() => socket?.emit('game:start', { matchId: activeMatch.id })}
                className="h-10 px-5 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white inline-flex items-center gap-1.5"
              >
                <Play className="w-4 h-4" /> Start Match
              </button>
            )}
            <button
              onClick={leaveMatch}
              className="h-10 px-4 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-slate-200"
            >
              Exit Match
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="px-4 py-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-sm text-rose-200">
            {errorMsg}
          </div>
        )}

        {/* Players Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {activeMatch.players.map((p: any, idx: number) => (
            <div
              key={p.userId}
              className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                activeMatch.winnerId === p.userId
                  ? 'bg-amber-500/15 border-amber-400/50'
                  : 'bg-[#110D1B] border-white/10'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Avatar name={p.displayName} src={p.avatarUrl} size="sm" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white truncate">{p.displayName}</div>
                  <div className="text-[11px] text-slate-400">
                    {activeMatch.gameId === 'chess' ? (idx === 0 ? 'White' : 'Black') : `Player ${idx + 1}`}
                  </div>
                </div>
              </div>
              <span className="font-mono-num text-sm font-bold text-amber-300">{p.score}</span>
            </div>
          ))}
        </div>

        {/* Waiting Room */}
        {activeMatch.status === 'waiting' && (
          <div className="rounded-2xl bg-[#110D1B] border border-white/10 p-8 text-center space-y-3">
            <Users className="w-8 h-8 text-purple-400 mx-auto" />
            <h3 className="text-base font-semibold text-white">Lobby Ready</h3>
            <p className="text-sm text-slate-400 max-w-md mx-auto">
              Other players can join this match from the Game Arcade lobby, or the host can start right now.
            </p>
            {isHost && (
              <button
                onClick={() => socket?.emit('game:start', { matchId: activeMatch.id })}
                className="h-11 px-6 rounded-xl bg-purple-600 hover:bg-purple-500 text-sm font-semibold text-white inline-flex items-center gap-2"
              >
                <Play className="w-4 h-4" /> Start Game Now
              </button>
            )}
          </div>
        )}

        {/* GAME 1: ASTRA */}
        {activeMatch.status !== 'waiting' && activeMatch.gameId === 'astra' && activeMatch.astra && (
          <AstraBoard match={activeMatch} currentUserId={currentUser?.id || ''} />
        )}

        {/* GAME 2: CHESS */}
        {activeMatch.status !== 'waiting' && activeMatch.gameId === 'chess' && activeMatch.chess && (
          <ChessBoardPanel
            match={activeMatch}
            currentUserId={currentUser?.id || ''}
            selectedSquare={selectedSquare}
            setSelectedSquare={setSelectedSquare}
          />
        )}

        {/* GAME 3: LUCKY CATCH */}
        {activeMatch.status !== 'waiting' && activeMatch.gameId === 'lucky_catch' && activeMatch.luckyCatch && (
          <LuckyCatchArena match={activeMatch} nowMs={nowMs} />
        )}

        {/* GAME 4: MIC GRAB */}
        {activeMatch.status !== 'waiting' && activeMatch.gameId === 'mic_grab' && activeMatch.micGrab && (
          <MicGrabArena match={activeMatch} />
        )}

        {/* GAME 5: CROWN CARD DUEL */}
        {activeMatch.status !== 'waiting' && activeMatch.gameId === 'royal_cards' && activeMatch.royalCards && (
          <RoyalCardsArena match={activeMatch} currentUserId={currentUser?.id || ''} />
        )}

        {/* GAME 6: CROWN DICE ROLL */}
        {activeMatch.status !== 'waiting' && activeMatch.gameId === 'royal_dice' && activeMatch.royalDice && (
          <RoyalDiceArena match={activeMatch} currentUserId={currentUser?.id || ''} />
        )}

        {/* GAME 7: RUNE MEMORY */}
        {activeMatch.status !== 'waiting' && activeMatch.gameId === 'memory_vault' && activeMatch.memoryVault && (
          <RuneMemoryArena match={activeMatch} currentUserId={currentUser?.id || ''} nowMs={nowMs} />
        )}

        {/* GAME 8: ROYAL QUIZ BLITZ */}
        {activeMatch.status !== 'waiting' && activeMatch.gameId === 'word_blitz' && activeMatch.wordBlitz && (
          <QuizBlitzArena match={activeMatch} currentUserId={currentUser?.id || ''} nowMs={nowMs} />
        )}

        {/* Finished Summary */}
        {activeMatch.status === 'finished' && (
          <div className="rounded-2xl bg-[#161026] border border-amber-400/35 p-6 text-center space-y-3">
            <Trophy className="w-8 h-8 text-amber-400 mx-auto" />
            <h3 className="font-display text-xl font-bold text-white">
              {activeMatch.winnerId
                ? `Winner: ${activeMatch.players.find((p: any) => p.userId === activeMatch.winnerId)?.displayName || 'Champion'}`
                : 'Match Ended in a Draw'}
            </h3>
            <p className="text-xs text-slate-300">Coins and XP have been credited to your Royal Life account.</p>
            <div className="flex justify-center gap-3 pt-2">
              <button
                onClick={() => {
                  const gId = activeMatch.gameId;
                  leaveMatch();
                  createMatch(gId);
                }}
                className="h-10 px-5 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Play Again
              </button>
              <button onClick={leaveMatch} className="h-10 px-4 rounded-xl bg-white/10 text-xs text-white">
                Back to Arcade
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ARCADE DIRECTORY VIEW
  const categories = ['all', ...Array.from(new Set(games.map((g) => g.category)))];
  const visibleGames =
    selectedCategory === 'all'
      ? games
      : games.filter((g) => g.id === selectedCategory || g.category === selectedCategory);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">Royal Games Arcade</h1>
          <p className="text-sm text-slate-400">
            8 distinct game genres: Strategy, Board, Card, Dice, Arcade, Party, Puzzle &amp; Trivia
          </p>
        </div>

        <div className="flex flex-wrap gap-1 p-1 rounded-xl bg-[#110D1B] border border-white/10">
          {categories.map((f) => (
            <button
              key={f}
              onClick={() => setSelectedCategory(f)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                selectedCategory === f ? 'bg-purple-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {f === 'all' ? 'All Games' : f}
            </button>
          ))}
        </div>
      </div>

      {/* Game Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {visibleGames.map((g) => (
          <div
            key={g.id}
            className="rounded-2xl bg-[#110D1B] border border-white/10 overflow-hidden flex flex-col sm:flex-row"
          >
            <div className="sm:w-48 h-40 sm:h-auto shrink-0 bg-[#181229]">
              <img
                src={GAME_MEDIA[g.id] || GAME_MEDIA.astra}
                alt={g.name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="p-5 flex-1 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center justify-between text-xs text-purple-300 mb-1">
                  <span>{g.category}</span>
                  <span className="font-mono-num text-amber-300">+{g.rewardCoins} coins win</span>
                </div>
                <h3 className="text-lg font-semibold text-white mb-1">{g.name}</h3>
                <p className="text-xs text-slate-400 leading-relaxed">{g.description}</p>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400 font-mono-num">
                  {g.minPlayers}–{g.maxPlayers} players
                </span>
                <button
                  onClick={() => createMatch(g.id)}
                  className="h-10 px-4 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white inline-flex items-center gap-1.5"
                >
                  <Gamepad2 className="w-4 h-4" /> Create Match
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Open Multiplayer Lobbies */}
      <div className="rounded-2xl bg-[#110D1B] border border-white/10 p-5">
        <h3 className="text-base font-semibold text-white mb-3">Open Multiplayer Lobbies ({liveMatches.length})</h3>
        {liveMatches.length === 0 ? (
          <p className="text-sm text-slate-400">No open lobbies right now. Create a match above to invite players.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {liveMatches.map((m) => (
              <div key={m.id} className="p-4 rounded-xl bg-[#181229] border border-white/10 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-white uppercase">{m.gameId.replace('_', ' ')}</div>
                  <div className="text-xs text-slate-400 truncate">
                    Host: {m.players[0]?.displayName} · {m.players.length}/{m.maxPlayers}
                  </div>
                </div>
                <button
                  onClick={() => joinMatch(m.id)}
                  disabled={m.status !== 'waiting'}
                  className="h-9 px-3.5 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-40 text-xs font-semibold text-white shrink-0"
                >
                  {m.status === 'waiting' ? 'Join' : 'Live'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Match History */}
      <div className="rounded-2xl bg-[#110D1B] border border-white/10 p-5">
        <h3 className="text-base font-semibold text-white mb-3">Recent Match Results</h3>
        {history.length === 0 ? (
          <p className="text-sm text-slate-400">No completed matches yet.</p>
        ) : (
          <div className="divide-y divide-white/5">
            {history.slice(0, 10).map((h) => (
              <div key={h.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm">
                <div>
                  <span className="font-semibold text-white">{h.gameName || h.gameId}</span>{' '}
                  <span className="text-xs text-slate-400">
                    · {h.players.map((p) => `${p.displayName} (${p.score ?? 0})`).join(' vs ')}
                  </span>
                </div>
                <div className="text-xs font-mono-num text-amber-300">
                  {h.winnerName ? `Winner: ${h.winnerName}` : 'Draw'} · {h.durationSec}s
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

// =========================
// 1. ASTRA BOARD
// =========================
const AstraBoard: React.FC<{ match: any; currentUserId: string }> = ({ match, currentUserId }) => {
  const { board, turnIndex, turnsTaken, maxTurns } = match.astra;
  const activePlayer = match.players[turnIndex];
  const isMyTurn = activePlayer?.userId === currentUserId && match.status === 'playing';
  const colors = ['bg-purple-600/40 border-purple-400', 'bg-amber-500/35 border-amber-400', 'bg-emerald-500/35 border-emerald-400', 'bg-rose-500/35 border-rose-400'];

  return (
    <div className="rounded-2xl bg-[#110D1B] border border-white/10 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm font-medium text-white">
          {match.status === 'playing'
            ? isMyTurn
              ? 'Your Turn — Claim a Star Node'
              : `Waiting for ${activePlayer?.displayName}...`
            : 'Match Complete'}
        </div>
        <div className="text-xs font-mono-num text-purple-300">
          Turn {turnsTaken}/{maxTurns}
        </div>
      </div>

      <div className="grid grid-cols-5 gap-2.5 max-w-md mx-auto">
        {board.map((ownerId: string | null, idx: number) => {
          const ownerIdx = ownerId ? match.players.findIndex((p: any) => p.userId === ownerId) : -1;
          const isCenter = idx === 12;
          return (
            <button
              key={idx}
              disabled={!isMyTurn || ownerId !== null}
              onClick={() => getSocket()?.emit('game:astra:claim', { matchId: match.id, cellIndex: idx })}
              className={`aspect-square rounded-xl border flex flex-col items-center justify-center transition-transform active:scale-95 ${
                ownerId
                  ? colors[ownerIdx % colors.length]
                  : isMyTurn
                    ? 'bg-[#181229] border-purple-400/25 hover:border-purple-400'
                    : 'bg-[#140F22] border-white/10 opacity-75'
              }`}
            >
              {ownerId ? (
                <Sparkles className="w-5 h-5 text-white" />
              ) : (
                <span className="text-[11px] font-mono-num text-slate-400">{isCenter ? '+20' : '+10'}</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};

// =========================
// 2. ROYAL CHESS BOARD
// =========================
const ChessBoardPanel: React.FC<{
  match: any;
  currentUserId: string;
  selectedSquare: Square | null;
  setSelectedSquare: (sq: Square | null) => void;
}> = ({ match, currentUserId, selectedSquare, setSelectedSquare }) => {
  const chess = new Chess(match.chess.fen);
  const board = chess.board();
  const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const ranks = ['8', '7', '6', '5', '4', '3', '2', '1'];

  const myColor =
    match.chess.blackId === null
      ? chess.turn()
      : currentUserId === match.chess.whiteId
        ? 'w'
        : currentUserId === match.chess.blackId
          ? 'b'
          : null;

  const isMyTurn = match.status === 'playing' && myColor === chess.turn();
  const legalTargets = selectedSquare
    ? chess.moves({ square: selectedSquare, verbose: true }).map((m) => m.to)
    : [];

  function handleSquareClick(sq: Square) {
    if (!isMyTurn) return;
    if (selectedSquare && legalTargets.includes(sq)) {
      getSocket()?.emit('game:chess:move', {
        matchId: match.id,
        from: selectedSquare,
        to: sq,
        promotion: 'q',
      });
      setSelectedSquare(null);
      return;
    }
    const piece = chess.get(sq);
    if (piece && piece.color === chess.turn()) {
      setSelectedSquare(sq);
    } else {
      setSelectedSquare(null);
    }
  }

  function formatMs(ms: number) {
    const s = Math.max(0, Math.floor(ms / 1000));
    const min = Math.floor(s / 60);
    const rem = s % 60;
    return `${min}:${rem.toString().padStart(2, '0')}`;
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-7 rounded-2xl bg-[#110D1B] border border-white/10 p-4 sm:p-5">
        <div className="flex items-center justify-between mb-3 text-xs">
          <div className="font-semibold text-white">
            Turn: {chess.turn() === 'w' ? 'White' : 'Black'}
            {chess.isCheck() && <span className="text-rose-400 ml-2">Check!</span>}
          </div>
          <div className="flex items-center gap-4 font-mono-num">
            <span className="text-slate-200">White {formatMs(match.chess.whiteTimeMs)}</span>
            <span className="text-amber-300">Black {formatMs(match.chess.blackTimeMs)}</span>
          </div>
        </div>

        <div className="grid grid-cols-8 aspect-square max-w-[440px] mx-auto rounded-xl overflow-hidden border border-purple-400/25">
          {ranks.map((r, rIdx) =>
            files.map((f, fIdx) => {
              const sq = `${f}${r}` as Square;
              const piece = board[rIdx][fIdx];
              const isDark = (rIdx + fIdx) % 2 === 1;
              const isSelected = selectedSquare === sq;
              const isTarget = legalTargets.includes(sq);
              const symbol = piece ? CHESS_UNICODE[`${piece.color}${piece.type}`] : '';

              return (
                <button
                  key={sq}
                  onClick={() => handleSquareClick(sq)}
                  className={`relative flex items-center justify-center text-2xl sm:text-3xl select-none transition-colors ${
                    isSelected
                      ? 'bg-purple-600'
                      : isDark
                        ? 'bg-[#1B152C]'
                        : 'bg-[#2C2446]'
                  }`}
                >
                  {isTarget && (
                    <span className="absolute w-3 h-3 rounded-full bg-amber-400/75 pointer-events-none" />
                  )}
                  <span className={piece?.color === 'w' ? 'text-white drop-shadow' : 'text-amber-300 drop-shadow'}>
                    {symbol}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>

      <div className="lg:col-span-5 rounded-2xl bg-[#110D1B] border border-white/10 p-5 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-white">Move History</h3>
            {match.status === 'playing' && (
              <button
                onClick={() => getSocket()?.emit('game:chess:resign', { matchId: match.id })}
                className="px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-xs font-semibold text-rose-200"
              >
                Resign
              </button>
            )}
          </div>
          {match.chess.moves.length === 0 ? (
            <p className="text-xs text-slate-400">White to open. Select any White piece to view legal moves.</p>
          ) : (
            <div className="grid grid-cols-2 gap-1.5 max-h-64 overflow-y-auto font-mono-num text-xs">
              {match.chess.moves.map((m: string, i: number) => (
                <div key={i} className="px-2.5 py-1.5 rounded-lg bg-[#181229] text-slate-200">
                  {Math.floor(i / 2) + 1}.{i % 2 === 0 ? '' : '..'} {m}
                </div>
              ))}
            </div>
          )}
        </div>
        {match.chess.resultReason && (
          <div className="mt-4 px-3 py-2 rounded-xl bg-amber-500/15 text-xs text-amber-200">
            Result: {match.chess.resultReason}
          </div>
        )}
      </div>
    </div>
  );
};

// =========================
// 3. LUCKY CATCH ARENA
// =========================
const LuckyCatchArena: React.FC<{ match: any; nowMs: number }> = ({ match, nowMs }) => {
  const { endsAt, items } = match.luckyCatch;
  const remainingSec = Math.max(0, Math.ceil((endsAt - nowMs) / 1000));

  return (
    <div className="rounded-2xl bg-[#110D1B] border border-white/10 p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div className="text-sm font-semibold text-white">Tap Falling Royal Relics (Avoid Flames!)</div>
        <div className="font-mono-num text-base font-bold text-amber-300">{remainingSec}s left</div>
      </div>

      <div className="relative h-72 rounded-2xl bg-gradient-to-b from-[#161029] to-[#09070F] border border-purple-400/20 overflow-hidden p-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 h-full items-center">
          {items.map((item: any) => (
            <button
              key={item.id}
              onClick={() => getSocket()?.emit('game:lucky:catch', { matchId: match.id, itemId: item.id })}
              className="h-24 rounded-2xl bg-[#1E1633] hover:bg-[#281E44] active:scale-95 border border-white/15 flex flex-col items-center justify-center gap-1.5 transition-transform"
            >
              {item.kind === 'crown' && <Crown className="w-8 h-8 text-amber-400" />}
              {item.kind === 'gem' && <Gem className="w-8 h-8 text-purple-400" />}
              {item.kind === 'star' && <Sparkles className="w-8 h-8 text-sky-300" />}
              {item.kind === 'bomb' && <Flame className="w-8 h-8 text-rose-500" />}
              <span
                className={`text-xs font-mono-num font-bold ${
                  item.points > 0 ? 'text-emerald-300' : 'text-rose-400'
                }`}
              >
                {item.points > 0 ? `+${item.points}` : item.points}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

// =========================
// 4. MIC GRAB ARENA
// =========================
const MicGrabArena: React.FC<{ match: any }> = ({ match }) => {
  const { round, totalRounds, phase, claimedBy, reactionMs } = match.micGrab;
  const claimer = claimedBy ? match.players.find((p: any) => p.userId === claimedBy) : null;

  return (
    <div className="rounded-2xl bg-[#110D1B] border border-white/10 p-6 text-center space-y-5">
      <div className="text-xs font-mono-num text-purple-300">
        Round {round} of {totalRounds}
      </div>

      <div className="py-4">
        {phase === 'countdown' && (
          <div className="space-y-3">
            <div className="w-24 h-24 rounded-full bg-white/5 border border-white/15 mx-auto flex items-center justify-center">
              <Mic className="w-10 h-10 text-slate-400" />
            </div>
            <h3 className="text-lg font-semibold text-slate-300">Hold Steady... Wait for the Golden Mic!</h3>
          </div>
        )}

        {phase === 'open' && (
          <div className="space-y-4">
            <button
              onClick={() => getSocket()?.emit('game:micgrab:claim', { matchId: match.id })}
              className="w-36 h-36 rounded-full bg-amber-500 hover:bg-amber-400 active:scale-95 text-black mx-auto flex flex-col items-center justify-center shadow-[0_0_40px_rgba(245,158,11,0.45)] transition-transform"
            >
              <Mic className="w-12 h-12 mb-1" />
              <span className="text-sm font-bold">GRAB MIC!</span>
            </button>
          </div>
        )}

        {phase === 'round_end' && (
          <div className="space-y-2">
            <h3 className="text-xl font-bold text-amber-300">
              {claimer ? `${claimer.displayName} grabbed the mic!` : 'Nobody grabbed in time!'}
            </h3>
            {reactionMs && <p className="text-sm font-mono-num text-slate-300">Reaction speed: {reactionMs} ms</p>}
          </div>
        )}
      </div>
    </div>
  );
};

// =========================
// 5. CROWN CARD DUEL
// =========================
const SUIT_SYMBOL: Record<string, string> = {
  spades: '♠',
  hearts: '♥',
  diamonds: '♦',
  clubs: '♣',
};

const RoyalCardsArena: React.FC<{ match: any; currentUserId: string }> = ({ match, currentUserId }) => {
  const { round, totalRounds, hands, tablePlays, dealerCard, lastRoundSummary } = match.royalCards;
  const myHand = hands?.[currentUserId] || [];
  const myPlay = tablePlays?.[currentUserId];

  return (
    <div className="rounded-2xl bg-[#110D1B] border border-white/10 p-5 space-y-5">
      <div className="flex items-center justify-between">
        <div className="text-sm font-semibold text-white">Crown Card Duel · Round {round}/{totalRounds}</div>
        <div className="text-xs text-purple-300">Pick your highest tactical card</div>
      </div>

      {lastRoundSummary && (
        <div className="px-4 py-2 rounded-xl bg-amber-500/10 border border-amber-400/25 text-xs text-amber-200 text-center">
          {lastRoundSummary}
        </div>
      )}

      {/* Table Play Area */}
      <div className="rounded-2xl bg-[#0D3B26]/50 border border-emerald-400/20 p-5 flex flex-wrap items-center justify-center gap-6 min-h-[140px]">
        {Object.entries(tablePlays || {}).map(([uid, card]: [string, any]) => {
          const player = match.players.find((p: any) => p.userId === uid);
          const isRed = card.suit === 'hearts' || card.suit === 'diamonds';
          return (
            <div key={uid} className="text-center space-y-1.5">
              <div className="w-20 h-28 rounded-xl bg-white text-slate-900 border border-amber-400 flex flex-col items-center justify-center shadow-lg">
                <span className={`text-2xl font-bold ${isRed ? 'text-rose-600' : 'text-slate-900'}`}>{card.label}</span>
                <span className={`text-xl ${isRed ? 'text-rose-600' : 'text-slate-900'}`}>{SUIT_SYMBOL[card.suit]}</span>
              </div>
              <div className="text-[11px] text-slate-200">{player?.displayName}</div>
            </div>
          );
        })}
        {dealerCard && (
          <div className="text-center space-y-1.5">
            <div className="w-20 h-28 rounded-xl bg-amber-50 text-slate-900 border-2 border-amber-400 flex flex-col items-center justify-center shadow-lg">
              <span className="text-2xl font-bold text-slate-900">{dealerCard.label}</span>
              <span className="text-xl text-rose-600">{SUIT_SYMBOL[dealerCard.suit]}</span>
            </div>
            <div className="text-[11px] text-amber-300">Royal Dealer</div>
          </div>
        )}
        {Object.keys(tablePlays || {}).length === 0 && (
          <div className="text-xs text-slate-300">Select a card from your hand below to play this round.</div>
        )}
      </div>

      {/* Player Hand */}
      <div>
        <div className="text-xs text-slate-400 mb-2.5">Your Hand</div>
        <div className="flex flex-wrap justify-center gap-3">
          {myHand.map((card: any) => {
            const isRed = card.suit === 'hearts' || card.suit === 'diamonds';
            return (
              <button
                key={card.id}
                disabled={Boolean(myPlay) || match.status !== 'playing'}
                onClick={() => getSocket()?.emit('game:cards:play', { matchId: match.id, cardId: card.id })}
                className="w-24 h-32 rounded-xl bg-white hover:-translate-y-1 disabled:opacity-45 text-slate-900 border-2 border-purple-400/50 flex flex-col items-center justify-center shadow-md transition-transform"
              >
                <span className={`text-3xl font-bold ${isRed ? 'text-rose-600' : 'text-slate-900'}`}>{card.label}</span>
                <span className={`text-2xl ${isRed ? 'text-rose-600' : 'text-slate-900'}`}>{SUIT_SYMBOL[card.suit]}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

// =========================
// 6. CROWN DICE ROLL
// =========================
const RoyalDiceArena: React.FC<{ match: any; currentUserId: string }> = ({ match, currentUserId }) => {
  const { round, totalRounds, rolls, lastRoundSummary } = match.royalDice;
  const myRoll = rolls?.[currentUserId];

  return (
    <div className="rounded-2xl bg-[#110D1B] border border-white/10 p-5 space-y-5">
      <div className="flex items-center justify-between">
        <div className="text-sm font-semibold text-white flex items-center gap-2">
          <Dices className="w-4 h-4 text-amber-400" /> Crown Dice Roll · Round {round}/{totalRounds}
        </div>
        <div className="text-xs text-purple-300">Doubles +20 · Lucky 7 or 11 +15</div>
      </div>

      {lastRoundSummary && (
        <div className="px-4 py-2 rounded-xl bg-amber-500/10 border border-amber-400/25 text-xs text-amber-200 text-center">
          {lastRoundSummary}
        </div>
      )}

      <div className="rounded-2xl bg-[#181229] border border-purple-400/20 p-6 text-center space-y-5">
        {myRoll ? (
          <>
            <div className="flex justify-center gap-4">
              {myRoll.dice.map((val: number, idx: number) => (
                <div
                  key={idx}
                  className="w-20 h-20 rounded-2xl bg-[#241B3D] border-2 border-amber-400/60 flex items-center justify-center font-mono-num text-3xl font-bold text-amber-300"
                >
                  {val}
                </div>
              ))}
            </div>
            <div className="text-sm text-slate-300 font-mono-num">
              Total: {myRoll.dice[0] + myRoll.dice[1]}
              {myRoll.dice[0] === myRoll.dice[1] ? ' · Doubles (+20)' : ''}
              {myRoll.dice[0] + myRoll.dice[1] === 7 || myRoll.dice[0] + myRoll.dice[1] === 11 ? ' · Lucky (+15)' : ''}
            </div>
            {!myRoll.locked ? (
              <div className="flex justify-center gap-3">
                <button
                  onClick={() => getSocket()?.emit('game:dice:roll', { matchId: match.id, reroll: false })}
                  className="h-10 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
                >
                  Lock Score
                </button>
                {!myRoll.rerolled && (
                  <button
                    onClick={() => getSocket()?.emit('game:dice:roll', { matchId: match.id, reroll: true })}
                    className="h-10 px-5 rounded-xl bg-amber-500 hover:bg-amber-400 text-xs font-bold text-black"
                  >
                    Reroll Once
                  </button>
                )}
              </div>
            ) : (
              <div className="text-xs text-emerald-300 font-semibold">
                Locked (+{myRoll.pointsAwarded} pts) · Waiting for next round...
              </div>
            )}
          </>
        ) : (
          <button
            onClick={() => getSocket()?.emit('game:dice:roll', { matchId: match.id })}
            className="h-12 px-8 rounded-xl bg-purple-600 hover:bg-purple-500 text-sm font-semibold text-white inline-flex items-center gap-2"
          >
            <Dices className="w-5 h-5" /> Roll Royal Dice
          </button>
        )}
      </div>
    </div>
  );
};

// =========================
// 7. RUNE MEMORY
// =========================
const RuneMemoryArena: React.FC<{ match: any; currentUserId: string; nowMs: number }> = ({
  match,
  currentUserId,
  nowMs,
}) => {
  const { endsAt, cards, openIndices, activePlayerIndex } = match.memoryVault;
  const activePlayer = match.players[activePlayerIndex];
  const isMyTurn = activePlayer?.userId === currentUserId && match.status === 'playing';
  const remainingSec = Math.max(0, Math.ceil((endsAt - nowMs) / 1000));

  return (
    <div className="rounded-2xl bg-[#110D1B] border border-white/10 p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div className="text-sm font-semibold text-white">
          {isMyTurn ? 'Your Turn — Match Two Runes (+30 pts)' : `Waiting for ${activePlayer?.displayName}...`}
        </div>
        <div className="font-mono-num text-sm font-bold text-amber-300">{remainingSec}s</div>
      </div>

      <div className="grid grid-cols-4 gap-3 max-w-md mx-auto">
        {cards.map((card: any) => {
          const isOpen = card.matchedBy !== null || openIndices.includes(card.index);
          return (
            <button
              key={card.index}
              disabled={!isMyTurn || isOpen}
              onClick={() => getSocket()?.emit('game:memory:flip', { matchId: match.id, cardIndex: card.index })}
              className={`aspect-square rounded-xl border flex flex-col items-center justify-center transition-transform active:scale-95 ${
                card.matchedBy
                  ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                  : isOpen
                    ? 'bg-purple-600/35 border-purple-400 text-white'
                    : 'bg-[#181229] border-white/10 hover:border-purple-400/50 text-slate-500'
              }`}
            >
              {isOpen ? (
                <span className="text-xs font-semibold capitalize text-white">{card.rune}</span>
              ) : (
                <Sparkles className="w-5 h-5 text-purple-400/45" />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};

// =========================
// 8. ROYAL QUIZ BLITZ
// =========================
const QuizBlitzArena: React.FC<{ match: any; currentUserId: string; nowMs: number }> = ({
  match,
  currentUserId,
  nowMs,
}) => {
  const { questionIndex, totalQuestions, question, correctIndex, questionOpenedAt, answers, phase } = match.wordBlitz;
  const myAnswer = answers?.[currentUserId];
  const elapsedSec = Math.min(12, Math.max(0, Math.floor((nowMs - questionOpenedAt) / 1000)));
  const remainingSec = Math.max(0, 12 - elapsedSec);

  return (
    <div className="rounded-2xl bg-[#110D1B] border border-white/10 p-5 space-y-5">
      <div className="flex items-center justify-between text-xs">
        <span className="text-purple-300 font-semibold">
          Question {questionIndex + 1}/{totalQuestions} · {question.category}
        </span>
        <span className="font-mono-num text-amber-300 font-bold">{remainingSec}s</span>
      </div>

      <div className="p-5 rounded-2xl bg-[#181229] border border-white/10 space-y-4">
        <div className="flex items-start gap-3">
          <HelpCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <h3 className="text-base sm:text-lg font-semibold text-white">{question.prompt}</h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {question.options.map((opt: string, idx: number) => {
            const picked = myAnswer?.choiceIndex === idx;
            const isCorrect = phase === 'reveal' && correctIndex === idx;
            const isWrong = phase === 'reveal' && picked && correctIndex !== idx;
            return (
              <button
                key={idx}
                disabled={Boolean(myAnswer) || phase !== 'question'}
                onClick={() => getSocket()?.emit('game:quiz:answer', { matchId: match.id, choiceIndex: idx })}
                className={`min-h-[48px] px-4 py-3 rounded-xl border text-left text-sm font-medium flex items-center justify-between gap-2 transition-colors ${
                  isCorrect
                    ? 'bg-emerald-500/25 border-emerald-400 text-emerald-100'
                    : isWrong
                      ? 'bg-rose-500/25 border-rose-400 text-rose-100'
                      : picked
                        ? 'bg-purple-600/40 border-purple-400 text-white'
                        : 'bg-[#120D1F] border-white/10 hover:border-purple-400/50 text-slate-200'
                }`}
              >
                <span>{opt}</span>
                {isCorrect && <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />}
              </button>
            );
          })}
        </div>

        {myAnswer && (
          <div className="text-xs text-slate-300 font-mono-num">
            {phase === 'reveal'
              ? myAnswer.correct
                ? `Correct! +${myAnswer.points} points`
                : 'Incorrect this round'
              : 'Answer locked — waiting for round reveal...'}
          </div>
        )}
      </div>
    </div>
  );
};
