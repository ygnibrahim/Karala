import { useT } from '../../i18n';

/** Engellenen oyuncunun içeriğinin yerine görünen kutu. */
export default function BlockedNotice({ className = '', hint }: { className?: string; hint?: string }) {
  const t = useT();
  return (
    <div className={`blocked-notice ${className}`}>
      <span>🚫 {t('blocked.hidden')}</span>
      {hint && <small>{hint}</small>}
    </div>
  );
}
