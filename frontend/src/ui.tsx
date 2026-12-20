import { listingPath } from "./paths";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useData, type Listing } from "./api";
import { useAuth } from "./auth";
import { useLang } from "./i18n";

// Icons and artwork exported from the Figma file live in public/figma.
export const Icon = ({ name, size = 24 }: { name: string; size?: number }) => (
  <img className="icon" src={`/figma/${name}.svg`} alt="" style={{ width: size, height: size }} />
);

export const Logo = ({ big }: { big?: boolean }) => (
  <span className={big ? "logo logo-big" : "logo"}><img src="/figma/logo.webp" alt="Shar Mal" /></span>
);

const tabs = [
  { to: "/", label: "Home", icon: "nav-home" },
  { to: "/explore", label: "Explore", icon: "nav-explore" },
  { to: "/townships", label: "Townships", icon: "nav-townships" },
  { to: "/profile", label: "Profile", icon: "nav-profile" },
];

export function LangSwitch() {
  const { lang, setLang } = useLang();
  return (
    <button className="lang-switch" onClick={() => setLang(lang === "en" ? "my" : "en")}
      aria-label={lang === "en" ? "Switch to Burmese" : "Switch to English"}>
      {lang === "en" ? "မြန်မာ" : "English"}
    </button>
  );
}

const footerLinks: [string, [string, string][]][] = [
  ["Explore", [["/explore", "Find a home"], ["/compare", "Compare rooms"], ["/roommates", "Find a roommate"], ["/townships", "Townships"], ["/nearby", "Near my uni or work"]]],
  ["For agents", [["/agent-register", "Become an agent"], ["/pricing", "Prices for landlords"]]],
  ["Support", [["/help", "Help center"], ["/about", "About us"], ["/support", "Contact Shar Mal"], ["/privacy", "Privacy policy"]]],
];

function Footer() {
  const { t } = useLang();
  return (
    <footer className="footer">
      <div className="footer-brand">
        <Logo />
        <p className="muted">{t("Find rooms and apartments in Yangon by township, budget and commute.")}</p>
      </div>
      {footerLinks.map(([title, links]) => (
        <nav key={title} aria-label={title}>
          <h3>{t(title)}</h3>
          {links.map(([to, label]) => <Link key={to} to={to}>{t(label)}</Link>)}
        </nav>
      ))}
      <small className="muted">© {new Date().getFullYear()} Shar Mal. {t("Some listings are marked demo/sample records; check each listing’s status and details.")}</small>
    </footer>
  );
}

export function Screen({ title, back, nav = true, action, children }: {
  title: string; back?: boolean; nav?: boolean; action?: ReactNode; children: ReactNode;
}) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { t } = useLang();
  const { offline } = useData();
  const { user } = useAuth();
  // A page opened directly has no history to go back to.
  const goBack = () => (window.history.state?.idx > 0 ? navigate(-1) : navigate("/"));

  return (
    <div className={nav ? "screen page has-nav" : "screen page"}>
      <header className="topbar">
        {back ? (
          <button className="back" onClick={goBack} aria-label="Back"><Icon name="back" /></button>
        ) : (
          <Link to="/" aria-label="Shar Mal home"><Logo /></Link>
        )}
        <h1>{t(title)}</h1>
        <span className="topbar-end">{action ?? (nav && <LangSwitch />)}</span>
      </header>
      {offline && <p className="notice" role="status">Can’t reach the server. Showing sample listings.</p>}
      <main>{children}</main>
      {pathname !== "/" && <Link className="btn outline home-link" to="/">{t("Back to home")}</Link>}
      {nav && <Footer />}
      {/* Bottom pill on phones (main screens only), top bar on desktop (every screen). */}
      <nav className={nav ? "tabbar" : "tabbar desktop-only"} aria-label="Main">
        <Link className="brand desktop-only" to="/" aria-label="Shar Mal home"><Logo /></Link>
        {tabs.map(({ to, label, icon }) => {
          const active = to === "/" ? pathname === "/" : pathname.startsWith(to);
          return (
            // Signed-out visitors get the registration links on desktop instead of the browsing tabs.
            <NavLink key={to} className={!user && to !== "/" ? "tab phone-tab" : to === "/profile" ? "tab phone-tab" : "tab"} to={to} end={to === "/"} aria-label={t(label)}>
              <Icon name={active ? `${icon}-on` : icon} /><span>{t(label)}</span>
            </NavLink>
          );
        })}
        <NavLink className="tab desktop-link" to="/about"><span>{t("About us")}</span></NavLink>
        <NavLink className="tab desktop-link" to="/pricing"><span>{t("For landlords")}</span></NavLink>
        <NavLink className="tab desktop-link" to="/help"><span>{t("Help center")}</span></NavLink>
        <span className="nav-sep desktop-only" aria-hidden="true" />
        {!user && (
          <span className="join desktop-only">
            <NavLink className="tab desktop-link" to="/agent-register"><span>{t("Agent register")}</span></NavLink>
            <NavLink className="tab desktop-link" to="/signup"><span>{t("Customer register")}</span></NavLink>
          </span>
        )}
        <span className="desktop-only"><LangSwitch /></span>
        <Link
          className={`signin desktop-only${user?.profilePhoto ? " has-profile-photo" : ""}`}
          to={user ? "/profile" : "/signin"}
          aria-label={user ? `${t("Profile")}: ${user.name}` : t("Login")}
        >
          {user
            ? user.profilePhoto
              ? <img className="signin-photo" src={user.profilePhoto} alt="" />
              : user.name.split(" ")[0]
            : t("Login")}
        </Link>
      </nav>
    </div>
  );
}

const badges = {
  AVAILABLE: { label: "Available", tone: "green", icon: "check" },
  PENDING_CONFIRMATION: { label: "Pending Confirmation", tone: "amber", icon: "clock" },
  ACCEPTED: { label: "Available according to website data", tone: "green", icon: "check" },
  NOT_CHECKED: { label: "Availability needs confirmation", tone: "grey", icon: "clock-grey" },
  RENTED: { label: "Rented", tone: "grey", icon: "clock-grey" },
  LIMITED_LISTINGS: { label: "Limited Listings", tone: "amber", icon: "info-amber" },
  COMING_SOON: { label: "Coming Soon", tone: "grey", icon: "clock-grey" },
};

export function Badge({ status }: { status: keyof typeof badges }) {
  const { t } = useLang();
  const { label, tone, icon } = badges[status];
  return (
    <span className={`badge ${tone}`}><i><Icon name={icon} size={20} /></i>{t(label)}</span>
  );
}

export function ListingState({ status, note, checked }: { status: Listing["status"]; note?: boolean; checked?: string | null }) {
  const { t } = useLang();
  if (status === "AVAILABLE") {
    return (
      <span className="state">
        <Badge status="ACCEPTED" />
        {!note && <small className="muted">{checked ? `${t("Reviewed according to website data")} · ${new Date(checked).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}` : t("Availability date not provided")}</small>}
      </span>
    );
  }
  if (status === "RENTED") return <Badge status="RENTED" />;
  if (note) return <p className="muted">{t("Availability needs confirmation. Ask the agent before visiting.")}</p>;
  return (
    <span className="state">
      <Badge status="NOT_CHECKED" />
      <small className="muted">{t("Availability needs confirmation")}</small>
    </span>
  );
}

export const typeLabel = { ROOM: "Room", APARTMENT: "Apartment", HOUSE: "House" };
export const money = (n: number) => `${n.toLocaleString("en-US")} MMK`;

// Shows the Figma sample artwork until a listing has real photos.
export function Picture({ src, alt = "", height, offset = -93 }: {
  src?: string; alt?: string; height?: number; offset?: number;
}) {
  const [failedSrc, setFailedSrc] = useState<string>();
  const failed = Boolean(src && src === failedSrc);
  const { t } = useLang();
  const style = { "--h": height ? `${height}px` : undefined, "--y": `${offset}px` } as CSSProperties;
  const label = failed ? t("Photo unavailable") : t("No photo yet");
  return (
    <div className="picture" style={style}>
      {src && !failed
        ? <img key={src} className="photo" src={src} alt={alt} loading="lazy" decoding="async" onError={() => setFailedSrc(src)} />
        : <div className="photo-placeholder" role="img" aria-label={alt ? `${alt}: ${label}` : label}>
            <svg viewBox="0 0 48 48" fill="none" aria-hidden="true"><path d="m8 22 16-13 16 13M12 20v19h24V20M20 39V27h8v12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /><path d="M29 12V8h6v9" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /></svg>
            <strong>{label}</strong>
            <p>{t("Ask the agent for current photos.")}</p>
          </div>}
    </div>
  );
}

export function ListingCard({ listing, compact }: { listing: Listing; compact?: boolean }) {
  const { t } = useLang();
  const label = listing.status === "AVAILABLE" ? "Listed available" : listing.status === "RENTED" ? "Rented" : "Check availability";
  return (
    <Link to={listingPath(listing.id)} className={`card listing rental-card${compact ? " is-compact" : ""}`}>
      <Picture src={listing.photos[0]?.url} alt={listing.title} height={compact ? 70 : 180} />
      <div className="rental-copy">
        <p className="rental-location"><Icon name="pin-muted" size={15} />{listing.township.name} · {t(typeLabel[listing.propertyType])}</p>
        <h3>{listing.title}</h3>
        <p className="rental-price"><strong>{money(listing.monthlyRent)}</strong><span>/ {t("month")}</span></p>
      </div>
      <div className="rental-card-footer"><span className={`rental-status ${listing.status.toLowerCase()}`}><i aria-hidden="true" />{t(label)}</span><span className="rental-view">{t("View home")}<span aria-hidden="true">→</span></span></div>
    </Link>
  );
}

export function Row({ to, href, icon, title, sub }: {
  to?: string; href?: string; icon: string; title: string; sub?: string;
}) {
  const body = (
    <>
      <Icon name={icon} />
      <span className="row-text">
        <strong>{title}</strong>
        {sub && <small>{sub}</small>}
      </span>
      {(to || href) && <Icon name="next" />}
    </>
  );
  if (to) return <Link className="row" to={to}>{body}</Link>;
  if (href) return <a className="row" href={href} target="_blank" rel="noreferrer">{body}</a>;
  return <div className="row">{body}</div>;
}

export function Empty({ title, text, action, to, icon = "search" }: {
  title: string; text: string; action: string; to: string; icon?: string;
}) {
  const { t } = useLang();
  return (
    <div className="card empty">
      <span className="empty-icon"><Icon name={icon} /></span>
      <h2>{t(title)}</h2>
      <p className="muted">{text}</p>
      <Link className="btn" to={to}>{t(action)}</Link>
    </div>
  );
}

// Emoji faces as profile pictures; each device draws them in its own style (Memoji-like on Apple).
const faces = { MALE: ["👨🏻", "👨🏽", "🧔🏻"], FEMALE: ["👩🏻", "👩🏽", "👱🏻‍♀️"], ANY: ["🧑🏻", "🧑🏽", "🧑🏼"] };

export function Avatar({ id, gender = "ANY", photo, agent }: { id: number; gender?: keyof typeof faces; photo?: string | null; agent?: boolean }) {
  if (photo) return <img className="avatar" src={photo} alt="" />;
  if (agent) return <img className="avatar agent-avatar" src="/figma/agent-avatar.svg" alt="" />;
  return <span className="avatar emoji" aria-hidden="true">{faces[gender][id % faces[gender].length]}</span>;
}

export function ConfirmDialog({ title, text, confirm, busy, onCancel, onConfirm }: {
  title: string; text: string; confirm: string; busy?: boolean; onCancel: () => void; onConfirm: () => void;
}) {
  const { t } = useLang();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog
      ref={ref}
      className="confirm-dialog"
      aria-labelledby="confirm-title"
      aria-describedby="confirm-text"
      onClose={onCancel}
      onClick={(event) => { if (event.target === event.currentTarget) ref.current?.close(); }}
    >
      <h2 id="confirm-title">{t(title)}</h2>
      <p id="confirm-text">{t(text)}</p>
      <div className="dialog-actions">
        <button type="button" className="btn outline" disabled={busy} onClick={() => ref.current?.close()}>{t("Cancel")}</button>
        <button type="button" className="btn" disabled={busy} onClick={onConfirm}>{t(busy ? "Please wait…" : confirm)}</button>
      </div>
    </dialog>
  );
}
