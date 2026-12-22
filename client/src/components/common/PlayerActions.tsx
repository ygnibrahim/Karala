// Oyuncu listelerindeki "⋯" butonu: engelle, bildir ve (oda sahibi için) odadan çıkar.
// Menü ekranın ortasında açılır: kaydırılan dar listelerde kesilmez.
import type { ReportReason } from '@shared';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { type Key, useT } from '../../i18n';
import { blockPlayer, unblockPlayer, useBlocked } from '../../lib/blocked';
import { socket } from '../../lib/socket';

interface Props {
  /** Bakan kişi oda sahibi mi? */
  viewerIsHost: boolean;
  viewerId: string;
  targetId: string;
  targetName: string;
  /** Oyuncunun odalar arasında değişmeyen engelleme kodu. */
  targetKey: string;
}

const REASONS: { id: ReportReason; label: Key }[] = [
  { id: 'abuse', label: 'report.abuse' },
  { id: 'drawing', label: 'report.drawing' },
  { id: 'spam', label: 'report.spam' },
  { id: 'other', label: 'report.other' },
];

export default function PlayerActions({ viewerIsHost, viewerId, targetId, targetName, targetKey }: Props) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const blocked = useBlocked();
  if (viewerId === targetId) return null;
  const isBlocked = blocked.has(targetKey);

  return (
    <>
      {isBlocked && (
        <span className="muted-badge" title={t('actions.blocked')}>
          🚫
        </span>
      )}
      <button
        type="button"
        className="kick-btn"
        title={t('actions.options', { name: targetName })}
        aria-label={t('actions.options', { name: targetName })}
        aria-haspopup="dialog"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
      >
        ⋯
      </button>
      {open &&
        createPortal(
          <ActionSheet
            name={targetName}
            isBlocked={isBlocked}
            canKick={viewerIsHost}
            onBlock={() => blockPlayer(targetKey, targetName)}
            onUnblock={() => unblockPlayer(targetKey)}
            onReport={(reason) => socket.emit('player:report', targetId, reason)}
            onKick={() => socket.emit('room:kick', targetId)}
            onClose={() => setOpen(false)}
          />,
          document.body,
        )}
    </>
  );
}

interface SheetProps {
  name: string;
  isBlocked: boolean;
  canKick: boolean;
  onBlock: () => void;
  onUnblock: () => void;
  onReport: (reason: ReportReason) => void;
  onKick: () => void;
  onClose: () => void;
}

function ActionSheet({ name, isBlocked, canKick, onBlock, onUnblock, onReport, onKick, onClose }: SheetProps) {
  const t = useT();
  const [step, setStep] = useState<'menu' | 'report' | 'kick' | 'blocked'>('menu');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const done = (fn: () => void) => () => {
    fn();
    onClose();
  };

  return (
    <div className="sheet-layer">
      {/* Arka plana dokununca kapanır (klavyede Escape). */}
      <button type="button" className="sheet-backdrop" aria-label={t('common.close')} tabIndex={-1} onClick={onClose} />
      <div className="card sheet" role="dialog" aria-modal="true" aria-label={t('actions.options', { name })}>
        <h3 className="sheet-title">{name}</h3>
        {step === 'menu' && (
          <div className="sheet-actions">
            {isBlocked ? (
              <button type="button" className="btn btn-secondary" onClick={done(onUnblock)}>
                {t('actions.unblock')}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  onBlock();
                  setStep('blocked');
                }}
              >
                {t('actions.block')}
              </button>
            )}
            <p className="muted small">{isBlocked ? t('actions.unblockHint') : t('actions.blockHint')}</p>
            <button type="button" className="btn btn-ghost sheet-danger" onClick={() => setStep('report')}>
              {t('actions.report')}
            </button>
            {canKick && (
              <button type="button" className="btn btn-ghost sheet-danger" onClick={() => setStep('kick')}>
                {t('actions.kick')}
              </button>
            )}
          </div>
        )}
        {step === 'blocked' && (
          <div className="sheet-actions" role="status">
            <p>{t('actions.blockedDone', { name })}</p>
            <p className="muted small">{t('actions.blockedWhere')}</p>
            <button type="button" className="btn btn-secondary" onClick={done(onUnblock)}>
              {t('actions.blockUndo')}
            </button>
          </div>
        )}
        {step === 'report' && (
          <div className="sheet-actions">
            <p className="small">{t('actions.reportWhy')}</p>
            {REASONS.map((r) => (
              <button key={r.id} type="button" className="btn btn-secondary" onClick={done(() => onReport(r.id))}>
                {t(r.label)}
              </button>
            ))}
          </div>
        )}
        {step === 'kick' && (
          <div className="sheet-actions">
            <p className="small">{t('actions.kickConfirm', { name })}</p>
            <button type="button" className="btn btn-primary" onClick={done(onKick)}>
              {t('actions.kickYes')}
            </button>
          </div>
        )}
        <button
          type="button"
          className="btn btn-ghost"
          onClick={step === 'menu' || step === 'blocked' ? onClose : () => setStep('menu')}
        >
          {step === 'menu' || step === 'blocked' ? t('common.close') : t('common.back')}
        </button>
      </div>
    </div>
  );
}
