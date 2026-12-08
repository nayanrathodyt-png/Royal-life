import React, { useState } from 'react';
import { Bird, Crown, Feather, Flame, Sparkles } from 'lucide-react';
import { ANIMAL_GIFT_MEDIA, type GiftTransaction } from '../shared/types.ts';

interface GiftIconProps {
  iconKey: string;
  imageUrl?: string;
  className?: string;
  name?: string;
}

export const GiftIcon: React.FC<GiftIconProps> = ({ iconKey, imageUrl, className = 'w-12 h-12', name }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const resolvedUrl = imageUrl || ANIMAL_GIFT_MEDIA[iconKey]?.imageUrl;

  if (resolvedUrl && !imgFailed) {
    return (
      <div className={`${className} rounded-xl overflow-hidden bg-[#120D1F] border border-purple-400/25 shrink-0`}>
        <img
          src={resolvedUrl}
          alt={name || ANIMAL_GIFT_MEDIA[iconKey]?.label || '3D Royal Animal Gift'}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
          onError={() => setImgFailed(true)}
        />
      </div>
    );
  }

  switch (iconKey) {
    case 'swan':
    case 'peacock':
      return <Feather className={`${className} text-purple-300`} />;
    case 'owl':
    case 'eagle':
      return <Bird className={`${className} text-amber-300`} />;
    case 'lion':
      return <Crown className={`${className} text-amber-400`} />;
    case 'phoenix':
      return <Flame className={`${className} text-fuchsia-400`} />;
    default:
      return <Sparkles className={`${className} text-purple-300`} />;
  }
};

export const Gift3DCardFrame: React.FC<{
  imageUrl?: string;
  iconKey: string;
  title: string;
  className?: string;
}> = ({ imageUrl, iconKey, title, className = '' }) => {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });
  const resolvedUrl = imageUrl || ANIMAL_GIFT_MEDIA[iconKey]?.imageUrl;

  function handleMove(e: React.MouseEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ rx: -py * 14, ry: px * 16 });
  }

  return (
    <div
      onMouseMove={handleMove}
      onMouseLeave={() => setTilt({ rx: 0, ry: 0 })}
      style={{
        transform: `perspective(800px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
        transition: 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)',
      }}
      className={`relative aspect-square rounded-2xl overflow-hidden bg-[#0E0A19] border border-purple-400/25 shadow-xl ${className}`}
    >
      {resolvedUrl ? (
        <img
          src={resolvedUrl}
          alt={title}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
      ) : (
        <div className="w-full h-full flex items-center justify-center">
          <GiftIcon iconKey={iconKey} className="w-12 h-12" />
        </div>
      )}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-black/30 via-transparent to-white/10" />
    </div>
  );
};

export const GiftAnimationOverlay: React.FC<{ events: GiftTransaction[] }> = ({ events }) => {
  if (events.length === 0) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-16 z-50 flex flex-col items-center gap-3 px-4">
      {events.map((ev) => {
        const meta = ANIMAL_GIFT_MEDIA[ev.iconKey];
        return (
          <div
            key={ev.id}
            className="animate-gift-float flex items-center gap-4 px-5 py-3.5 rounded-2xl bg-[#140E24]/95 border border-amber-400/40 shadow-2xl backdrop-blur-md max-w-md w-full"
          >
            <div className="animate-gift-3d shrink-0">
              <GiftIcon iconKey={ev.iconKey} imageUrl={ev.imageUrl} name={ev.giftName} className="w-16 h-16" />
            </div>
            <div className="text-left min-w-0 flex-1">
              <div className="text-[11px] font-medium text-purple-300 truncate">
                {meta?.species || '3D Royal Collectible'}
              </div>
              <div className="text-sm font-semibold text-white truncate">
                {ev.senderName} <span className="text-slate-300 font-normal">sent</span> {ev.quantity}× {ev.giftName}
              </div>
              <div className="text-xs text-amber-300 font-mono-num">
                To {ev.recipientName} · {ev.totalCoins.toLocaleString()} coins
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};
