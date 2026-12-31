// Lobide "Davet et": davet linkini kopyalar. Paylaşım menüsü bilerek yok: iPhone'da WhatsApp seçilince yüklenirken takılıyordu.
import { useEffect, useRef, useState } from 'react';
import { useT } from '../../i18n';
import { inviteLink } from '../../lib/session';
import { copyLink } from '../../lib/share';

/** Sonuç ekranda bu kadar kalır. */
const SHOW_MS = { copied: 3_500, failed: 6_000 } as const;

export default function CopyInvite({ code }: { code: string }) {
  const t = useT();
  const [result, setResult] = useState<keyof typeof SHOW_MS | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    const next = await copyLink(inviteLink(code)).then(
      () => 'copied' as const,
      () => 'failed' as const,
    );
    clearTimeout(timer.current);
    setResult(next);
    timer.current = setTimeout(() => setResult(null), SHOW_MS[next]);
  };

  return (
    <div className="invite-row">
      <button type="button" className="btn btn-secondary" onClick={copy}>
        {t(result === 'copied' ? 'lobby.copied' : 'lobby.invite')}
      </button>
      {result === 'failed' && (
        <p className="error" role="alert">
          {t('lobby.copyFailed', { code })}
        </p>
      )}
    </div>
  );
}
