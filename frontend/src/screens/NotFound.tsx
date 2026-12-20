import { Link } from "react-router-dom";
import { Icon, LangSwitch, Logo } from "../ui";
import { useLang } from "../i18n";

export function NotFound() {
  const { t } = useLang();
  return (
    <div className="lost-page">
      <header className="lost-header">
        <Link to="/" aria-label="Shar Mal home"><Logo /></Link>
        <LangSwitch />
      </header>
      <main className="lost-main">
        <section className="lost-card" aria-labelledby="lost-title">
          <div className="lost-art" aria-hidden="true">
            <span className="lost-number">404</span>
            <svg viewBox="0 0 480 310" fill="none" focusable="false">
              <ellipse cx="242" cy="277" rx="177" ry="16" fill="#ccd9f4" opacity=".6" />
              <path d="M53 251h373" stroke="#a6bce8" strokeWidth="2" strokeLinecap="round" />
              <path d="M105 251V145l66-44 65 44v106" fill="#dfe9ff" stroke="#1748b8" strokeWidth="3" strokeLinejoin="round" />
              <path d="m89 150 82-56 81 56" stroke="#1748b8" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
              <rect x="127" y="161" width="28" height="32" rx="5" fill="white" />
              <rect x="183" y="161" width="28" height="32" rx="5" fill="white" />
              <path d="M158 251v-39a14 14 0 0 1 28 0v39" fill="#1748b8" />
              <path d="M243 251V187l48-36 48 36v64" fill="#fff" stroke="#5e80c5" strokeWidth="3" strokeLinejoin="round" />
              <path d="m234 190 57-44 58 44" stroke="#5e80c5" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
              <rect x="277" y="206" width="29" height="45" rx="5" fill="#e4edff" />
              <path d="M365 251v-62" stroke="#1748b8" strokeWidth="4" />
              <path d="M347 179h48l14 13-14 13h-48z" fill="#1748b8" />
              <path d="m374 186 7 6-7 6m-15-6h22" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M103 250c-18-26-17-45-7-45 10 0 11 19 7 45Z" fill="#99b6ee" />
              <path d="M378 251c17-23 17-40 7-40-9 0-10 17-7 40Z" fill="#99b6ee" />
              <path d="M202 280c22 9 78 11 101 2" stroke="#8aa6dc" strokeWidth="2" strokeDasharray="5 7" strokeLinecap="round" />
            </svg>
            <span className="lost-address"><span />{t("A little off the map")}</span>
          </div>
          <div className="lost-copy">
            <span className="lost-eyebrow">{t("Wrong address. Fresh start.")}</span>
            <h1 id="lost-title">{t("Let’s get you")}<br /><em>{t("back home.")}</em></h1>
            <p>{t("We couldn’t find this page. It may have moved, or the link might be out of date. Your next home is still out there.")}</p>
            <div className="lost-actions">
              <Link className="btn" to="/explore">{t("Explore housing")}<svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M7 17 17 7M7 7h10v10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg></Link>
              <Link className="btn outline" to="/">{t("Back to home")}</Link>
            </div>
            <Link className="lost-help" to="/help">{t("Need a hand?")} <span>{t("Visit the help center")} →</span></Link>
          </div>
        </section>
        <nav className="lost-shortcuts" aria-label="Helpful places">
          <span>{t("A good place to start")}</span>
          <Link to="/townships"><Icon name="pin" size={19} />{t("Explore by township")}<span aria-hidden="true">→</span></Link>
          <Link to="/nearby"><Icon name="bus" size={19} />{t("Near my uni or work")}<span aria-hidden="true">→</span></Link>
        </nav>
      </main>
      <footer className="lost-footer">{t("Find a rental near campus or work")} · Yangon, Myanmar</footer>
    </div>
  );
}
