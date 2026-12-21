// Engellenenler listesi: ana ekrandaki bağlantıyla açılır, engel buradan kaldırılır.
import { useState } from 'react';
import { useLang, useT } from '../../i18n';
import { unblockPlayer, useBlocked } from '../../lib/blocked';
import Sheet from './Sheet';

export default function BlockedListButton() {
  const t = useT();
  const blocked = useBlocked();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="link-btn" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {blocked.size > 0 ? t('blocked.openCount', { n: blocked.size }) : t('blocked.title')}
      </button>
      {open && (
        <Sheet label={t('blocked.title')} onClose={() => setOpen(false)}>
          <BlockedList />
          <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>
            {t('common.close')}
          </button>
        </Sheet>
      )}
    </>
  );
}

export function BlockedList() {
  const t = useT();
  const lang = useLang();
  const blocked = useBlocked();
  // En son engellenen üstte.
  const list = [...blocked.values()].reverse();
  return (
    <>
      <h3 className="sheet-title">{t('blocked.title')}</h3>
      <p className="muted small">{list.length > 0 ? t('blocked.about') : t('blocked.empty')}</p>
      {list.length > 0 && (
        <ul className="blocked-list">
          {list.map((p) => (
            <li key={p.key}>
              <span>
                <b>{p.name}</b>
                <small className="muted">{new Date(p.at).toLocaleDateString(lang)}</small>
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-small"
                aria-label={t('blocked.unblockName', { name: p.name })}
                onClick={() => unblockPlayer(p.key)}
              >
                {t('blocked.unblock')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
