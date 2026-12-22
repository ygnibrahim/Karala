import { LANGUAGES } from '@shared';
import { setLang, useLang, useT } from '../../i18n';

/** TR / EN düğmesi. */
export default function LangSwitch() {
  const t = useT();
  const lang = useLang();
  return (
    <fieldset className="lang-switch" aria-label={t('lang.switch')}>
      {LANGUAGES.map((l) => (
        <button
          type="button"
          key={l}
          className={l === lang ? 'active' : ''}
          aria-pressed={l === lang}
          title={t(`lang.${l}`)}
          onClick={() => setLang(l)}
        >
          {l.toUpperCase()}
        </button>
      ))}
    </fieldset>
  );
}
