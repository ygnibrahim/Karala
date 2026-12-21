// İlk açılış: kullanım koşulları onaylanmadan oyun (ve odaya otomatik dönüş) başlamaz.
import { type ReactNode, useState } from 'react';
import LangSwitch from '../components/common/LangSwitch';
import { useLang, useT } from '../i18n';
import { privacyUrl, termsUrl } from '../lib/session';
import { acceptTerms, termsAccepted } from '../lib/terms';

/** Koşullar onaylandıysa içeriği, onaylanmadıysa onay ekranını gösterir. */
export default function TermsGate({ children }: { children: ReactNode }) {
  const [accepted, setAccepted] = useState(termsAccepted);
  if (accepted) return children;
  return (
    <Terms
      onAccept={() => {
        acceptTerms();
        setAccepted(true);
      }}
    />
  );
}

function Terms({ onAccept }: { onAccept: () => void }) {
  const t = useT();
  const lang = useLang();
  return (
    <div className="home terms">
      <div className="corner home-corner">
        <LangSwitch />
      </div>
      <h1 className="logo">
        Çiz<span>bil</span> <span className="logo-icon">✏️</span>
      </h1>
      <main className="card home-card terms-card">
        <h2>{t('terms.title')}</h2>
        <p>{t('terms.intro')}</p>
        <ul>
          <li>{t('terms.rule')}</li>
          <li>{t('terms.consequence')}</li>
          <li>{t('terms.reports')}</li>
        </ul>
        <p className="terms-links">
          <a href={termsUrl(lang)} target="_blank" rel="noopener">
            {t('home.terms')}
          </a>
          <a href={privacyUrl(lang)} target="_blank" rel="noopener">
            {t('home.privacy')}
          </a>
        </p>
        <button type="button" className="btn btn-primary btn-big" onClick={onAccept}>
          {t('terms.accept')}
        </button>
        <p className="muted small center">{t('terms.acceptNote')}</p>
      </main>
    </div>
  );
}
