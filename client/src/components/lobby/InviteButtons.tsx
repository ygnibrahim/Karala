// Lobide davet: doğrudan WhatsApp, paylaşım menüsü ve ayrı "linki kopyala". Menü gecikse ya da açılmasa da davet gönderilebilsin.
import { useEffect, useRef, useState } from 'react';
import { useT } from '../../i18n';
import { inviteLink } from '../../lib/session';
import { copyLink, shareLink, whatsappUrl } from '../../lib/share';

type Status = 'idle' | 'opening' | 'copied' | 'failed';

/** Bu süre sonunda düğme her durumda eski hâline döner: sistem yanıt vermese de takılı kalmaz. */
const RESET_MS = { opening: 4_000, copied: 1_800, failed: 6_000 } as const;

export default function InviteButtons({ code }: { code: string }) {
  const t = useT();
  const [status, setStatus] = useState<Status>('idle');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const show = (next: Status) => {
    clearTimeout(timer.current);
    setStatus(next);
    if (next !== 'idle') timer.current = setTimeout(() => setStatus('idle'), RESET_MS[next]);
  };

  const share = async () => {
    show('opening');
    try {
      show((await shareLink(t('lobby.shareText'), inviteLink(code))) === 'copied' ? 'copied' : 'idle');
    } catch {
      show('failed');
    }
  };

  const copy = async () => {
    try {
      await copyLink(inviteLink(code));
      show('copied');
    } catch {
      show('failed');
    }
  };

  return (
    <div className="invite-row">
      <a
        className="btn btn-whatsapp"
        href={whatsappUrl(t('lobby.shareText'), inviteLink(code))}
        target="_blank"
        rel="noopener noreferrer"
      >
        {t('lobby.whatsapp')}
      </a>
      <button type="button" className="btn btn-secondary" disabled={status === 'opening'} onClick={share}>
        {t(status === 'opening' ? 'lobby.opening' : 'lobby.invite')}
      </button>
      <button type="button" className="btn btn-ghost" onClick={copy}>
        {t(status === 'copied' ? 'lobby.copied' : 'lobby.copyLink')}
      </button>
      {status === 'failed' && (
        <p className="error" role="alert">
          {t('lobby.shareFailed', { code })}
        </p>
      )}
    </div>
  );
}
