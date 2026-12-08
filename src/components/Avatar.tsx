import React from 'react';

interface AvatarProps {
  name: string;
  src?: string;
  frame?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  speaking?: boolean;
  online?: boolean;
}

const SIZE_MAP = {
  xs: 'w-7 h-7 text-[11px]',
  sm: 'w-9 h-9 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-14 h-14 text-base',
  xl: 'w-20 h-20 text-xl',
};

const FRAME_CLASSES: Record<string, string> = {
  obsidian: 'ring-2 ring-purple-400/25',
  amethyst: 'ring-2 ring-purple-500 shadow-[0_0_16px_rgba(168,85,247,0.35)]',
  gold: 'ring-2 ring-amber-400 shadow-[0_0_16px_rgba(245,158,11,0.35)]',
  astral: 'ring-2 ring-violet-300 shadow-[0_0_20px_rgba(196,181,253,0.4)]',
};

export const Avatar: React.FC<AvatarProps> = ({
  name,
  src,
  frame = 'obsidian',
  size = 'md',
  speaking = false,
  online = false,
}) => {
  const initials = (name || 'RL')
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const frameRing = speaking
    ? 'ring-[3px] ring-emerald-400 shadow-[0_0_18px_rgba(52,211,153,0.45)]'
    : FRAME_CLASSES[frame] || FRAME_CLASSES.obsidian;

  return (
    <div className="relative inline-flex shrink-0">
      <div
        className={`${SIZE_MAP[size]} ${frameRing} rounded-full overflow-hidden bg-gradient-to-br from-[#2B1B4D] to-[#120D1F] flex items-center justify-center font-semibold text-purple-100 select-none transition-all duration-150`}
      >
        {src ? (
          <img
            src={src}
            alt={name}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).style.display = 'none';
            }}
          />
        ) : (
          <span>{initials}</span>
        )}
      </div>
      {online && (
        <span
          title="Online"
          className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-400 border-2 border-[#0B0914]"
        />
      )}
    </div>
  );
};
