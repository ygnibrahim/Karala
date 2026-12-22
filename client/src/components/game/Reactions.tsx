// Tepkiler: tahmin edenlerin 👍/👎 butonları ve tuvalin üstünde uçuşan emojiler.
import type { ReactionKind } from '@shared';
import { useEffect, useRef, useState } from 'react';
import { play } from '../../effects/sound';
import { useT } from '../../i18n';
import { blockedPlayers } from '../../lib/blocked';
import { socket } from '../../lib/socket';

const EMOJI: Record<ReactionKind, string> = { like: '👍', dislike: '👎' };
/** Uçan emojinin ekranda kalma süresi (CSS animasyonuyla aynı). */
const FLOAT_MS = 2200;
/** İki tepki arası en kısa süre (sunucudaki REACTIONS.cooldownMs ile aynı). */
const COOLDOWN_MS = 600;

interface Floater {
  id: number;
  emoji: string;
  name: string;
  left: number;
}

let nextId = 0;

/** Odadaki herkesin tepkilerini tuvalin üstünde uçurur. */
export function ReactionLayer() {
  const [floaters, setFloaters] = useState<Floater[]>([]);

  useEffect(() => {
    const onReaction = ({ kind, name, fromKey }: { kind: ReactionKind; name: string; fromKey: string }) => {
      if (blockedPlayers().has(fromKey)) return;
      const f = { id: ++nextId, emoji: EMOJI[kind], name, left: 10 + Math.random() * 80 };
      setFloaters((list) => [...list, f]);
      setTimeout(() => setFloaters((list) => list.filter((x) => x.id !== f.id)), FLOAT_MS);
      play('pop');
    };
    socket.on('reaction', onReaction);
    return () => {
      socket.off('reaction', onReaction);
    };
  }, []);

  return (
    <div className="floaters" aria-hidden="true">
      {floaters.map((f) => (
        <span key={f.id} className="floater" style={{ left: `${f.left}%` }}>
          {f.emoji}
          <small>{f.name}</small>
        </span>
      ))}
    </div>
  );
}

interface BarProps {
  drawerName: string | undefined;
  guessed: boolean;
}

/** Tahmin edenlerin tepki butonları: sınırsız, basışlar arası kısa bekleme ile. */
export function ReactionBar({ drawerName, guessed }: BarProps) {
  const t = useT();
  const [cooling, setCooling] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <div className="react-row">
      <span className="muted small">
        {t('game.isDrawing', { name: drawerName ?? '' })}
        {guessed ? t('game.youGuessed') : ''}
      </span>
      <span className="react-btns">
        {(['like', 'dislike'] as const).map((kind) => (
          <button
            type="button"
            key={kind}
            className="icon-btn"
            aria-label={kind === 'like' ? t('game.like') : t('game.dislike')}
            disabled={cooling}
            onClick={() => {
              socket.emit('react', kind);
              setCooling(true);
              timer.current = setTimeout(() => setCooling(false), COOLDOWN_MS);
            }}
          >
            {EMOJI[kind]}
          </button>
        ))}
      </span>
    </div>
  );
}
