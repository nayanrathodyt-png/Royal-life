import React, { useEffect, useRef, useState } from 'react';
import {
  Flag,
  Gift,
  Hand,
  Lock,
  LogOut,
  Mic,
  MicOff,
  Palette,
  Plus,
  Send,
  Shield,
  Smile,
  UserCheck,
  UserX,
  Users,
  Volume2,
} from 'lucide-react';
import { apiFetch, getSocket } from '../lib/api.ts';
import { Avatar } from './Avatar.tsx';
import { GiftIcon } from './GiftIcon.tsx';
import {
  ROOM_BACKGROUNDS,
  type ChatMessage,
  type GiftItem,
  type PublicUser,
  type RoomDetail,
  type RoomSummary,
} from '../shared/types.ts';

interface VoiceRoomViewProps {
  currentUser: PublicUser | null;
  rooms: RoomSummary[];
  activeRoom: RoomDetail | null;
  onSetActiveRoom: (room: RoomDetail | null) => void;
  onRefreshRooms: () => void;
  onUserCoinsUpdated: (user: PublicUser) => void;
  onInspectUser: (userId: string) => void;
  onOpenAuth: () => void;
}

const EMOJI_QUICK = ['👑', '🔥', '👏', '💜', '💎', '⚔️', '🎉', '🎙️'];

export const VoiceRoomView: React.FC<VoiceRoomViewProps> = ({
  currentUser,
  rooms,
  activeRoom,
  onSetActiveRoom,
  onRefreshRooms,
  onUserCoinsUpdated,
  onInspectUser,
  onOpenAuth,
}) => {
  const [showCreate, setShowCreate] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newCat, setNewCat] = useState('Chill & Talk');
  const [newBg, setNewBg] = useState('throne');
  const [newPrivate, setNewPrivate] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [seatCount, setSeatCount] = useState(8);

  const [passwordModalRoom, setPasswordModalRoom] = useState<RoomSummary | null>(null);
  const [joinPass, setJoinPass] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatText, setChatText] = useState('');
  const [showEmojis, setShowEmojis] = useState(false);
  const [showMembers, setShowMembers] = useState(false);

  // Gift modal inside room
  const [gifts, setGifts] = useState<GiftItem[]>([]);
  const [giftTargetId, setGiftTargetId] = useState<string | null>(null);
  const [selectedGiftId, setSelectedGiftId] = useState<string>('');
  const [giftQty, setGiftQty] = useState(1);

  // Real WebRTC Audio state
  const [micEnabled, setMicEnabled] = useState(false);
  const [audioStatus, setAudioStatus] = useState<'idle' | 'active' | 'denied'>('idle');
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const localStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const audioCtxRef = useRef<AudioContext | null>(null);
  const speakingTimerRef = useRef<number | null>(null);
  const lastSpeakingRef = useRef<boolean>(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const myMember = activeRoom?.members.find((m) => m.userId === currentUser?.id) || null;
  const isHostOrMod = Boolean(
    currentUser &&
      activeRoom &&
      (activeRoom.ownerId === currentUser.id ||
        myMember?.role === 'moderator' ||
        currentUser.role === 'admin')
  );
  const isSeated = myMember?.seatIndex !== null && myMember?.seatIndex !== undefined;

  // Load gifts catalog
  useEffect(() => {
    apiFetch<{ catalog: GiftItem[] }>('/api/gifts')
      .then((res) => {
        setGifts(res.catalog);
        if (res.catalog.length > 0 && !selectedGiftId) setSelectedGiftId(res.catalog[0].id);
      })
      .catch(() => {});
  }, []);

  // Load messages + subscribe to Socket.IO room & WebRTC events when activeRoom changes
  useEffect(() => {
    const socket = getSocket();
    if (!activeRoom || !socket || !currentUser) return;

    apiFetch<{ messages: ChatMessage[] }>(`/api/rooms/${activeRoom.id}/messages`)
      .then((res) => setMessages(res.messages))
      .catch(() => {});

    socket.emit('room:join', { roomId: activeRoom.id });
    socket.emit('webrtc:ready', { roomId: activeRoom.id });

    const onRoomState = (detail: RoomDetail) => {
      if (detail.id === activeRoom.id) onSetActiveRoom(detail);
    };
    const onSpeakingUpdate = ({ userId, speaking }: { userId: string; speaking: boolean }) => {
      setSpeakingUser(userId, speaking);
    };
    const onChatMsg = (msg: ChatMessage) => {
      if (msg.channelType === 'room' && msg.channelId === activeRoom.id) {
        setMessages((prev) => (prev.some((p) => p.id === msg.id) ? prev : [...prev, msg]));
      }
    };

    const createPeer = (remoteSocketId: string, initiator: boolean) => {
      let pc = peersRef.current.get(remoteSocketId);
      if (pc) return pc;
      pc = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }],
      });
      if (localStreamRef.current) {
        for (const track of localStreamRef.current.getTracks()) {
          pc.addTrack(track, localStreamRef.current);
        }
      }
      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          socket.emit('webrtc:ice', { roomId: activeRoom.id, targetSocketId: remoteSocketId, candidate: ev.candidate });
        }
      };
      pc.ontrack = (ev) => {
        const [stream] = ev.streams;
        if (stream) {
          setRemoteStreams((prev) => ({ ...prev, [remoteSocketId]: stream }));
        }
      };
      peersRef.current.set(remoteSocketId, pc);

      if (initiator) {
        pc.createOffer()
          .then((offer) => pc!.setLocalDescription(offer).then(() => offer))
          .then((offer) => {
            socket.emit('webrtc:offer', { roomId: activeRoom.id, targetSocketId: remoteSocketId, sdp: offer });
          })
          .catch(() => {});
      }
      return pc;
    };

    const onPeerReady = ({ socketId }: { socketId: string }) => {
      createPeer(socketId, true);
    };
    const onOffer = async ({ fromSocketId, sdp }: { fromSocketId: string; sdp: RTCSessionDescriptionInit }) => {
      const pc = createPeer(fromSocketId, false);
      await pc.setRemoteDescription(new RTCSessionDescription(sdp));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      socket.emit('webrtc:answer', { roomId: activeRoom.id, targetSocketId: fromSocketId, sdp: answer });
    };
    const onAnswer = async ({ fromSocketId, sdp }: { fromSocketId: string; sdp: RTCSessionDescriptionInit }) => {
      const pc = peersRef.current.get(fromSocketId);
      if (pc) await pc.setRemoteDescription(new RTCSessionDescription(sdp));
    };
    const onIce = async ({ fromSocketId, candidate }: { fromSocketId: string; candidate: RTCIceCandidateInit }) => {
      const pc = peersRef.current.get(fromSocketId);
      if (pc) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          // ignore late candidate
        }
      }
    };
    const onPeerLeft = ({ socketId }: { socketId: string }) => {
      const pc = peersRef.current.get(socketId);
      if (pc) {
        pc.close();
        peersRef.current.delete(socketId);
      }
      setRemoteStreams((prev) => {
        const next = { ...prev };
        delete next[socketId];
        return next;
      });
    };

    socket.on('room:state', onRoomState);
    socket.on('room:speaking:update', onSpeakingUpdate);
    socket.on('chat:message', onChatMsg);
    socket.on('webrtc:peer-ready', onPeerReady);
    socket.on('webrtc:offer', onOffer);
    socket.on('webrtc:answer', onAnswer);
    socket.on('webrtc:ice', onIce);
    socket.on('webrtc:peer-left', onPeerLeft);

    return () => {
      socket.off('room:state', onRoomState);
      socket.off('room:speaking:update', onSpeakingUpdate);
      socket.off('chat:message', onChatMsg);
      socket.off('webrtc:peer-ready', onPeerReady);
      socket.off('webrtc:offer', onOffer);
      socket.off('webrtc:answer', onAnswer);
      socket.off('webrtc:ice', onIce);
      socket.off('webrtc:peer-left', onPeerLeft);
      socket.emit('room:leave', { roomId: activeRoom.id });
      stopLocalAudio();
      for (const pc of peersRef.current.values()) pc.close();
      peersRef.current.clear();
      setRemoteStreams({});
    };
  }, [activeRoom?.id, currentUser?.id]);

  // Keep a local speaking map so individual seat rings animate immediately without full room overwrite
  const [speakingUsers, setSpeakingUsers] = useState<Record<string, boolean>>({});
  function setSpeakingUser(userId: string, speaking: boolean) {
    setSpeakingUsers((prev) => (prev[userId] === speaking ? prev : { ...prev, [userId]: speaking }));
  }

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Automatically attach microphone when user takes a seat, and stop when unseated
  useEffect(() => {
    if (!activeRoom || !currentUser) return;
    if (isSeated && !myMember?.isMuted) {
      startLocalAudio();
    } else if (!isSeated) {
      stopLocalAudio();
    } else if (myMember?.isMuted && localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((t) => (t.enabled = false));
      setMicEnabled(false);
    }
  }, [isSeated, myMember?.isMuted]);

  async function startLocalAudio() {
    if (!activeRoom) return;
    try {
      if (!localStreamRef.current) {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
        localStreamRef.current = stream;

        // Add tracks to existing peers & renegotiate
        const socket = getSocket();
        for (const [remoteSocketId, pc] of peersRef.current.entries()) {
          for (const track of stream.getTracks()) {
            pc.addTrack(track, stream);
          }
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          socket?.emit('webrtc:offer', { roomId: activeRoom.id, targetSocketId: remoteSocketId, sdp: offer });
        }

        // Web Audio API voice activity detection
        const ctx = new AudioContext();
        audioCtxRef.current = ctx;
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        const buf = new Uint8Array(analyser.frequencyBinCount);

        speakingTimerRef.current = window.setInterval(() => {
          analyser.getByteFrequencyData(buf);
          let sum = 0;
          for (let i = 0; i < buf.length; i++) sum += buf[i];
          const avg = sum / buf.length;
          const isNowSpeaking = avg > 14 && (localStreamRef.current?.getAudioTracks()[0]?.enabled ?? false);
          if (isNowSpeaking !== lastSpeakingRef.current) {
            lastSpeakingRef.current = isNowSpeaking;
            getSocket()?.emit('room:speaking', { roomId: activeRoom.id, speaking: isNowSpeaking });
          }
        }, 160);
      }

      localStreamRef.current.getAudioTracks().forEach((t) => (t.enabled = true));
      setMicEnabled(true);
      setAudioStatus('active');
    } catch {
      setAudioStatus('denied');
      setMicEnabled(false);
    }
  }

  function stopLocalAudio() {
    if (speakingTimerRef.current) {
      clearInterval(speakingTimerRef.current);
      speakingTimerRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    lastSpeakingRef.current = false;
    setMicEnabled(false);
    setAudioStatus('idle');
  }

  async function handleCreateRoom(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUser) return onOpenAuth();
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ room: RoomDetail }>('/api/rooms', {
        method: 'POST',
        body: JSON.stringify({
          title: newTitle,
          description: newDesc,
          category: newCat,
          backgroundKey: newBg,
          isPrivate: newPrivate,
          password: newPrivate ? newPassword : '',
          seatCount,
        }),
      });
      setShowCreate(false);
      setNewTitle('');
      setNewDesc('');
      setNewPassword('');
      onRefreshRooms();
      onSetActiveRoom(res.room);
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  }

  async function attemptJoinRoom(room: RoomSummary, password?: string) {
    if (!currentUser) return onOpenAuth();
    setErrorMsg(null);
    if (room.isPrivate && room.hasPassword && !password && room.ownerId !== currentUser.id) {
      setPasswordModalRoom(room);
      return;
    }
    try {
      const res = await apiFetch<{ room: RoomDetail }>(`/api/rooms/${room.id}/join`, {
        method: 'POST',
        body: JSON.stringify({ password }),
      });
      setPasswordModalRoom(null);
      setJoinPass('');
      onSetActiveRoom(res.room);
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  }

  function handleSendChat(e: React.FormEvent) {
    e.preventDefault();
    if (!activeRoom || !chatText.trim()) return;
    getSocket()?.emit('chat:send', {
      channelType: 'room',
      channelId: activeRoom.id,
      content: chatText.trim(),
      messageType: 'text',
    });
    setChatText('');
  }

  async function handleSendGift(e: React.FormEvent) {
    e.preventDefault();
    if (!activeRoom || !giftTargetId || !selectedGiftId) return;
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ user: PublicUser }>('/api/gifts/send', {
        method: 'POST',
        body: JSON.stringify({
          giftId: selectedGiftId,
          recipientId: giftTargetId,
          roomId: activeRoom.id,
          quantity: giftQty,
        }),
      });
      onUserCoinsUpdated(res.user);
      setGiftTargetId(null);
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  }

  async function handleReportRoom() {
    if (!activeRoom || !currentUser) return;
    try {
      await apiFetch('/api/reports', {
        method: 'POST',
        body: JSON.stringify({ targetType: 'room', targetId: activeRoom.id, reason: 'Inappropriate room content' }),
      });
      setErrorMsg('Report submitted to moderation team.');
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  }

  // ROOM DIRECTORY VIEW
  if (!activeRoom) {
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-white">Voice Rooms</h1>
            <p className="text-sm text-slate-400">Real-time WebRTC audio stages, mic queues, and live chat</p>
          </div>
          <button
            onClick={() => (currentUser ? setShowCreate(true) : onOpenAuth())}
            className="h-11 px-5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" /> Create Voice Room
          </button>
        </div>

        {errorMsg && (
          <div className="px-4 py-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-sm text-rose-200">
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {rooms.map((room) => {
            const bg = ROOM_BACKGROUNDS[room.backgroundKey] || ROOM_BACKGROUNDS.throne;
            return (
              <div
                key={room.id}
                className="rounded-2xl bg-[#110D1B] border border-white/10 overflow-hidden flex flex-col justify-between hover:border-purple-400/40 transition-colors"
              >
                <div className={`relative h-36 bg-gradient-to-br ${bg.gradient} p-4 flex flex-col justify-between`}>
                  {bg.imageUrl && (
                    <img
                      src={bg.imageUrl}
                      alt={room.title}
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover opacity-50"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#110D1B] via-[#110D1B]/30 to-transparent" />
                  <div className="relative z-10 flex items-center justify-between text-xs text-slate-200">
                    <span className="flex items-center gap-1.5 font-medium">
                      {room.isPrivate && <Lock className="w-3.5 h-3.5 text-amber-300" />}
                      {room.category}
                    </span>
                    <span className="font-mono-num">
                      {room.onlineCount} online · {room.speakersCount}/{room.seatCount} mics
                    </span>
                  </div>
                  <div className="relative z-10">
                    <h3 className="text-lg font-semibold text-white truncate">{room.title}</h3>
                    <p className="text-xs text-slate-300 truncate">{room.description || 'Open audio lounge'}</p>
                  </div>
                </div>

                <div className="p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar name={room.ownerName} src={room.ownerAvatar} size="sm" />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-white truncate">{room.ownerName}</div>
                      <div className="text-xs text-slate-400">Host</div>
                    </div>
                  </div>
                  <button
                    onClick={() => attemptJoinRoom(room)}
                    className="h-10 px-4 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white whitespace-nowrap shrink-0"
                  >
                    Join Voice
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Create Room Modal */}
        {showCreate && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
            <div className="w-full max-w-lg rounded-2xl bg-[#120E1D] border border-purple-400/20 p-6">
              <h2 className="text-lg font-semibold text-white mb-4">Create Voice Room</h2>
              <form onSubmit={handleCreateRoom} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Room Title</label>
                  <input
                    required
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="Midnight Royal Lounge"
                    className="w-full h-11 px-3.5 rounded-xl bg-[#09070F] border border-white/10 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Description</label>
                  <input
                    value={newDesc}
                    onChange={(e) => setNewDesc(e.target.value)}
                    placeholder="Music, voice chat, and PK battles"
                    className="w-full h-11 px-3.5 rounded-xl bg-[#09070F] border border-white/10 text-sm text-white"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">Category</label>
                    <select
                      value={newCat}
                      onChange={(e) => setNewCat(e.target.value)}
                      className="w-full h-11 px-3 rounded-xl bg-[#09070F] border border-white/10 text-sm text-white"
                    >
                      <option>Chill & Talk</option>
                      <option>Gaming</option>
                      <option>Music</option>
                      <option>PK Arena</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">Mic Seats</label>
                    <select
                      value={seatCount}
                      onChange={(e) => setSeatCount(Number(e.target.value))}
                      className="w-full h-11 px-3 rounded-xl bg-[#09070F] border border-white/10 text-sm text-white"
                    >
                      <option value={4}>4 Seats</option>
                      <option value={6}>6 Seats</option>
                      <option value={8}>8 Seats</option>
                      <option value={12}>12 Seats</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Room Background</label>
                  <select
                    value={newBg}
                    onChange={(e) => setNewBg(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl bg-[#09070F] border border-white/10 text-sm text-white"
                  >
                    {Object.entries(ROOM_BACKGROUNDS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center justify-between pt-1">
                  <label className="flex items-center gap-2 text-sm text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newPrivate}
                      onChange={(e) => setNewPrivate(e.target.checked)}
                      className="rounded border-white/20 bg-[#09070F]"
                    />
                    Private Room (Password Protected)
                  </label>
                </div>
                {newPrivate && (
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">Room Password</label>
                    <input
                      type="password"
                      required
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Enter access passcode"
                      className="w-full h-11 px-3.5 rounded-xl bg-[#09070F] border border-white/10 text-sm text-white"
                    />
                  </div>
                )}
                <div className="flex justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowCreate(false)}
                    className="h-10 px-4 rounded-xl bg-white/5 hover:bg-white/10 text-sm text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="h-10 px-5 rounded-xl bg-purple-600 hover:bg-purple-500 text-sm font-semibold text-white"
                  >
                    Launch Room
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Password Prompt Modal */}
        {passwordModalRoom && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
            <div className="w-full max-w-sm rounded-2xl bg-[#120E1D] border border-purple-400/20 p-6">
              <h3 className="text-base font-semibold text-white mb-1">{passwordModalRoom.title}</h3>
              <p className="text-xs text-slate-400 mb-4">This private room requires a password to join.</p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  attemptJoinRoom(passwordModalRoom, joinPass);
                }}
                className="space-y-4"
              >
                <input
                  type="password"
                  required
                  value={joinPass}
                  onChange={(e) => setJoinPass(e.target.value)}
                  placeholder="Room password"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#09070F] border border-white/10 text-sm text-white"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPasswordModalRoom(null);
                      setJoinPass('');
                    }}
                    className="h-10 px-4 rounded-xl bg-white/5 text-sm text-slate-300"
                  >
                    Cancel
                  </button>
                  <button type="submit" className="h-10 px-4 rounded-xl bg-purple-600 text-sm font-semibold text-white">
                    Unlock & Join
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  // LIVE ROOM STAGE VIEW
  const bgTheme = ROOM_BACKGROUNDS[activeRoom.backgroundKey] || ROOM_BACKGROUNDS.throne;
  const micQueue = activeRoom.members.filter((m) => m.micRequested && m.seatIndex === null);
  const socket = getSocket();

  return (
    <div className="space-y-5">
      {/* Hidden audio elements for real WebRTC remote peer streams */}
      {Object.entries(remoteStreams).map(([peerSocketId, stream]) => (
        <RemoteAudio key={peerSocketId} stream={stream} />
      ))}

      {/* Room Stage Header & Background */}
      <div className={`relative rounded-3xl border border-purple-400/20 overflow-hidden bg-gradient-to-br ${bgTheme.gradient}`}>
        {bgTheme.imageUrl && (
          <img
            src={bgTheme.imageUrl}
            alt={activeRoom.title}
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-35"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-[#09070F]/70 via-[#0C0915]/75 to-[#0B0813]" />

        <div className="relative z-10 p-4 sm:p-6 space-y-6">
          {/* Top Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-purple-300 mb-0.5">
                <span>{activeRoom.category}</span>
                <span>·</span>
                <span className="font-mono-num">{activeRoom.onlineCount} online</span>
                {audioStatus === 'active' && (
                  <>
                    <span>·</span>
                    <span className="text-emerald-300 flex items-center gap-1">
                      <Volume2 className="w-3.5 h-3.5" /> WebRTC Audio Live
                    </span>
                  </>
                )}
              </div>
              <h1 className="font-display text-xl sm:text-2xl font-bold text-white truncate">{activeRoom.title}</h1>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isHostOrMod && (
                <div className="relative flex items-center">
                  <Palette className="w-4 h-4 text-purple-300 absolute left-3 pointer-events-none" />
                  <select
                    value={activeRoom.backgroundKey}
                    onChange={(e) =>
                      socket?.emit('room:background:update', { roomId: activeRoom.id, backgroundKey: e.target.value })
                    }
                    aria-label="Room Background"
                    className="h-10 pl-9 pr-3 rounded-xl bg-[#161124] border border-white/15 text-xs text-white"
                  >
                    {Object.entries(ROOM_BACKGROUNDS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <button
                onClick={() => setShowMembers(!showMembers)}
                className="h-10 px-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-white inline-flex items-center gap-1.5"
              >
                <Users className="w-4 h-4" /> Members ({activeRoom.members.length})
              </button>

              <button
                onClick={handleReportRoom}
                title="Report Room"
                className="h-10 w-10 rounded-xl bg-white/10 hover:bg-rose-500/20 text-slate-300 hover:text-rose-200 flex items-center justify-center"
              >
                <Flag className="w-4 h-4" />
              </button>

              <button
                onClick={() => {
                  stopLocalAudio();
                  onSetActiveRoom(null);
                }}
                className="h-10 px-3.5 rounded-xl bg-rose-600/20 hover:bg-rose-600/35 border border-rose-500/30 text-xs font-semibold text-rose-200 inline-flex items-center gap-1.5"
              >
                <LogOut className="w-4 h-4" /> Leave
              </button>
            </div>
          </div>

          {errorMsg && (
            <div className="px-3.5 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}

          {audioStatus === 'denied' && (
            <div className="px-3.5 py-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-xs text-amber-200">
              Microphone permission was denied in your browser. Allow microphone access to broadcast voice audio.
            </div>
          )}

          {/* Microphone Seats Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
            {activeRoom.seats.map((seat) => {
              const isOccupied = Boolean(seat.userId);
              const isMe = seat.userId === currentUser?.id;
              const isLiveSpeaking = Boolean(seat.userId && (speakingUsers[seat.userId] || seat.isSpeaking) && !seat.isMuted);

              return (
                <div
                  key={seat.seatIndex}
                  className="rounded-2xl bg-[#130E21]/85 border border-white/10 p-3.5 flex flex-col items-center text-center gap-2"
                >
                  {isOccupied ? (
                    <>
                      <button onClick={() => onInspectUser(seat.userId!)} className="focus:outline-none">
                        <Avatar
                          name={seat.displayName || 'Speaker'}
                          src={seat.avatarUrl}
                          frame={seat.avatarFrame}
                          size="lg"
                          speaking={isLiveSpeaking}
                        />
                      </button>
                      <div className="w-full min-w-0">
                        <div className="text-xs font-semibold text-white truncate flex items-center justify-center gap-1">
                          {seat.role === 'owner' && <Shield className="w-3 h-3 text-amber-400 shrink-0" />}
                          {seat.displayName}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {seat.isMuted ? 'Muted' : isLiveSpeaking ? 'Speaking' : `Seat ${seat.seatIndex + 1}`}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {!isMe && (
                          <button
                            onClick={() => setGiftTargetId(seat.userId!)}
                            className="h-8 px-2.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 text-xs inline-flex items-center gap-1"
                          >
                            <Gift className="w-3.5 h-3.5" /> Gift
                          </button>
                        )}
                        {isHostOrMod && !isMe && (
                          <>
                            <button
                              onClick={() =>
                                socket?.emit('room:mic:toggleMute', {
                                  roomId: activeRoom.id,
                                  targetUserId: seat.userId,
                                  muted: !seat.isMuted,
                                })
                              }
                              title={seat.isMuted ? 'Unmute speaker' : 'Mute speaker'}
                              className="h-8 w-8 rounded-lg bg-white/10 hover:bg-white/15 text-slate-200 flex items-center justify-center"
                            >
                              {seat.isMuted ? <MicOff className="w-3.5 h-3.5 text-rose-300" /> : <Mic className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              onClick={() =>
                                socket?.emit('room:mic:kick', { roomId: activeRoom.id, targetUserId: seat.userId })
                              }
                              title="Remove from seat"
                              className="h-8 w-8 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 flex items-center justify-center"
                            >
                              <UserX className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </>
                  ) : (
                    <button
                      onClick={() => {
                        if (isHostOrMod || !activeRoom.isPrivate) {
                          socket?.emit('room:seat:take', { roomId: activeRoom.id, seatIndex: seat.seatIndex });
                        } else {
                          socket?.emit('room:mic:request', { roomId: activeRoom.id });
                        }
                      }}
                      className="w-full h-full min-h-[112px] flex flex-col items-center justify-center gap-2 text-slate-400 hover:text-purple-200 transition-colors"
                    >
                      <div className="w-12 h-12 rounded-full border border-dashed border-purple-400/35 flex items-center justify-center">
                        <Mic className="w-5 h-5" />
                      </div>
                      <span className="text-xs font-medium">Seat {seat.seatIndex + 1} · Join Mic</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Speaker Action Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
            <div className="flex flex-wrap items-center gap-2.5">
              {isSeated ? (
                <>
                  <button
                    onClick={() => {
                      const nextMuted = !myMember?.isMuted;
                      socket?.emit('room:mic:toggleMute', { roomId: activeRoom.id, muted: nextMuted });
                    }}
                    className={`h-11 px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-colors ${
                      myMember?.isMuted
                        ? 'bg-rose-600/25 border border-rose-500/40 text-rose-200'
                        : 'bg-emerald-600/25 border border-emerald-500/40 text-emerald-200'
                    }`}
                  >
                    {myMember?.isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                    {myMember?.isMuted ? 'Unmute Mic' : micEnabled ? 'Mic Live' : 'Enable Mic'}
                  </button>
                  <button
                    onClick={() => socket?.emit('room:seat:leave', { roomId: activeRoom.id })}
                    className="h-11 px-4 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-slate-200"
                  >
                    Step Down
                  </button>
                </>
              ) : (
                <button
                  onClick={() => socket?.emit('room:mic:request', { roomId: activeRoom.id })}
                  className="h-11 px-4 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white inline-flex items-center gap-2"
                >
                  <Hand className="w-4 h-4" />
                  {myMember?.micRequested ? 'Mic Requested' : 'Request Microphone'}
                </button>
              )}
            </div>

            {activeRoom.members.find((m) => m.userId !== currentUser?.id) && (
              <button
                onClick={() => {
                  const firstOther = activeRoom.seats.find((s) => s.userId && s.userId !== currentUser?.id)?.userId ||
                    activeRoom.members.find((m) => m.userId !== currentUser?.id)?.userId ||
                    null;
                  setGiftTargetId(firstOther);
                }}
                className="h-11 px-4 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/30 text-xs font-semibold text-amber-300 inline-flex items-center gap-2"
              >
                <Gift className="w-4 h-4" /> Send Gift
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Host / Moderator Mic Request Queue */}
      {isHostOrMod && micQueue.length > 0 && (
        <div className="rounded-2xl bg-[#130E21] border border-amber-400/25 p-4">
          <div className="text-xs font-semibold text-amber-300 mb-3">Microphone Requests ({micQueue.length})</div>
          <div className="flex flex-wrap gap-3">
            {micQueue.map((req) => (
              <div
                key={req.userId}
                className="flex items-center gap-3 px-3 py-2 rounded-xl bg-[#1A132C] border border-white/10"
              >
                <Avatar name={req.displayName} src={req.avatarUrl} size="xs" />
                <span className="text-xs font-medium text-white">{req.displayName}</span>
                <button
                  onClick={() =>
                    socket?.emit('room:mic:approve', { roomId: activeRoom.id, targetUserId: req.userId })
                  }
                  className="px-2.5 py-1 rounded-lg bg-emerald-600 text-xs font-semibold text-white"
                >
                  Accept
                </button>
                <button
                  onClick={() =>
                    socket?.emit('room:mic:reject', { roomId: activeRoom.id, targetUserId: req.userId })
                  }
                  className="px-2.5 py-1 rounded-lg bg-rose-600/30 text-xs font-semibold text-rose-200"
                >
                  Reject
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Room Chat + Optional Members Drawer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className={`${showMembers ? 'lg:col-span-8' : 'lg:col-span-12'} rounded-2xl bg-[#110D1B] border border-white/10 flex flex-col h-[340px]`}>
          <div className="px-4 py-3 border-b border-white/10 text-sm font-semibold text-white">Room Live Chat</div>
          <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
            {messages.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-8">Say hello to start the room conversation.</p>
            ) : (
              messages.map((m) => (
                <div key={m.id} className="flex items-start gap-2.5 text-sm">
                  <Avatar name={m.senderName} src={m.senderAvatar} size="xs" />
                  <div className="min-w-0">
                    <span className="font-semibold text-purple-300 mr-2">{m.senderName}</span>
                    <span className={m.messageType === 'gift' ? 'text-amber-300 font-medium' : 'text-slate-200'}>
                      {m.content}
                    </span>
                  </div>
                </div>
              ))
            )}
            <div ref={chatEndRef} />
          </div>

          {showEmojis && (
            <div className="px-4 py-2 border-t border-white/10 flex flex-wrap gap-2 bg-[#0C0915]">
              {EMOJI_QUICK.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => {
                    setChatText((t) => t + em);
                    setShowEmojis(false);
                  }}
                  className="w-9 h-9 rounded-lg hover:bg-white/10 text-lg"
                >
                  {em}
                </button>
              ))}
            </div>
          )}

          <form onSubmit={handleSendChat} className="p-3 border-t border-white/10 flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowEmojis(!showEmojis)}
              className="h-10 w-10 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 flex items-center justify-center shrink-0"
            >
              <Smile className="w-4 h-4" />
            </button>
            <input
              value={chatText}
              onChange={(e) => setChatText(e.target.value)}
              placeholder="Message room..."
              className="flex-1 h-10 px-3.5 rounded-xl bg-[#09070F] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-purple-500"
            />
            <button
              type="submit"
              className="h-10 px-4 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
            >
              <Send className="w-3.5 h-3.5" /> Send
            </button>
          </form>
        </div>

        {showMembers && (
          <div className="lg:col-span-4 rounded-2xl bg-[#110D1B] border border-white/10 p-4 h-[340px] overflow-y-auto">
            <div className="text-sm font-semibold text-white mb-3">Room Members ({activeRoom.members.length})</div>
            <div className="space-y-2.5">
              {activeRoom.members.map((m) => (
                <div key={m.userId} className="flex items-center justify-between gap-2 p-2 rounded-xl bg-[#181326]">
                  <button
                    onClick={() => onInspectUser(m.userId)}
                    className="flex items-center gap-2.5 min-w-0 text-left"
                  >
                    <Avatar name={m.displayName} src={m.avatarUrl} frame={m.avatarFrame} size="xs" online />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white truncate">{m.displayName}</div>
                      <div className="text-[11px] text-slate-400">
                        {m.role} · Lv.{m.level}
                      </div>
                    </div>
                  </button>
                  <div className="flex items-center gap-1">
                    {activeRoom.ownerId === currentUser?.id && m.userId !== currentUser.id && (
                      <button
                        onClick={() =>
                          socket?.emit('room:moderator:set', {
                            roomId: activeRoom.id,
                            targetUserId: m.userId,
                            isMod: m.role !== 'moderator',
                          })
                        }
                        title={m.role === 'moderator' ? 'Remove Moderator' : 'Make Moderator'}
                        className="h-8 px-2 rounded-lg bg-white/10 text-[11px] text-purple-200 inline-flex items-center gap-1"
                      >
                        <UserCheck className="w-3 h-3" /> {m.role === 'moderator' ? 'Demote' : 'Mod'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Send Gift Modal inside Room */}
      {giftTargetId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#120E1D] border border-purple-400/20 p-6">
            <h3 className="text-base font-semibold text-white mb-1">Send Royal Gift</h3>
            <p className="text-xs text-slate-400 mb-4">
              Your balance: <span className="text-amber-300 font-mono-num">{currentUser?.coins.toLocaleString()}</span> coins
            </p>
            <form onSubmit={handleSendGift} className="space-y-4">
              <div>
                <label className="block text-xs text-slate-300 mb-1.5">Recipient</label>
                <select
                  value={giftTargetId}
                  onChange={(e) => setGiftTargetId(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-[#09070F] border border-white/10 text-sm text-white"
                >
                  {activeRoom.members
                    .filter((m) => m.userId !== currentUser?.id)
                    .map((m) => (
                      <option key={m.userId} value={m.userId}>
                        {m.displayName} (@{m.username})
                      </option>
                    ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                {gifts.map((g) => (
                  <button
                    type="button"
                    key={g.id}
                    onClick={() => setSelectedGiftId(g.id)}
                    className={`p-2.5 rounded-xl border text-center transition-colors ${
                      selectedGiftId === g.id
                        ? 'bg-purple-600/25 border-purple-400'
                        : 'bg-[#0A0812] border-white/10 hover:border-white/25'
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
              <div className="flex items-center justify-between gap-3">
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
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setGiftTargetId(null)}
                  className="h-10 px-4 rounded-xl bg-white/5 text-sm text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-10 px-5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-sm font-semibold"
                >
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

const RemoteAudio: React.FC<{ stream: MediaStream }> = ({ stream }) => {
  const ref = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    if (ref.current) {
      ref.current.srcObject = stream;
    }
  }, [stream]);
  return <audio ref={ref} autoPlay playsInline className="hidden" />;
};
