import { listingId, listingPath } from "../paths";
import { useEffect, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { getAllListings, useData, useListing, type Listing } from "../api";
import { request, useAuth } from "../auth";
import { useLang } from "../i18n";
import { ReportListing } from "./Report";
import { lazy, Suspense } from "react";
import { busStop } from "../busStops";
import { PhotoCredit } from "../credits";
import { ConfirmDialog, Empty, ListingCard, ListingState, Icon, Picture, Row, Screen, money, typeLabel } from "../ui";

function WithListing({ title, children }: { title: string; children: (l: Listing) => ReactNode }) {
  const result = useListing(listingId(useParams().id));
  return (
    <Screen title={title} back nav={false}>
      {result.status === "loading" && <p className="muted center" role="status">Loading…</p>}
      {result.status === "missing" && <Empty title="Listing not found" text="It may have been removed." action="Explore housing" to="/explore" />}
      {result.status === "error" && <Empty title="Couldn’t load this listing" text="Try again in a moment." action="Explore housing" to="/explore" />}
      {result.status === "ready" && <>
        {result.offline && <p className="notice" role="status">Server unavailable. Showing a sample listing.</p>}
        {children(result.listing)}
      </>}
    </Screen>
  );
}

// The map library is only downloaded when someone opens a map.
const RouteMap = lazy(() => import("./RouteMap").then((m) => ({ default: m.RouteMap })));

const mapsLink = (l: Listing) =>
  l.googleMapsUrl && /^https?:\/\//i.test(l.googleMapsUrl)
    ? l.googleMapsUrl
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${l.township.name} Township, Yangon`)}`;

// Other rentals worth a look: same township first, then same type, then the closest rent. Rented ones are left out.
function Suggestions({ current }: { current: Listing }) {
  const { t } = useLang();
  const { listings: all, loading, offline } = useData();
  // Opened from a direct link, the full list isn't loaded, so ask only for this township.
  const [nearby, setNearby] = useState<Listing[]>([]);
  const township = current.township.name;
  useEffect(() => {
    if (!loading) return;
    const controller = new AbortController();
    getAllListings(`township=${encodeURIComponent(township)}`, controller.signal)
      .then(setNearby)
      .catch(() => {});
    return () => controller.abort();
  }, [loading, township]);
  if (offline) return null;
  const listings = loading ? nearby : all;
  const score = (l: Listing) =>
    (l.township.name === current.township.name ? 2 : 0) + (l.propertyType === current.propertyType ? 1 : 0);
  const gap = (l: Listing) => Math.abs(l.monthlyRent - current.monthlyRent);
  const picks = listings
    .filter((l) => l.id !== current.id && l.status !== "RENTED")
    .sort((a, b) => score(b) - score(a) || gap(a) - gap(b))
    .slice(0, 3);
  if (!picks.length) return null;
  return (
    <section className="suggestions">
      <h2>{t("You may also like")}</h2>
      <div className="grid">{picks.map((l) => <ListingCard key={l.id} listing={l} />)}</div>
    </section>
  );
}

export function Details() {
  const { t } = useLang();
  return (
    <WithListing title="Property details">
      {(l) => {
        const facts: [string, string][] = [
          ["Bedrooms", l.bedrooms != null ? String(l.bedrooms) : "Not provided"],
          ["Deposit", l.deposit != null ? money(l.deposit) : "Not provided"],
          ["Additional fees", l.additionalFees || "Not provided"],
          ["Facilities", l.facilities.join(", ") || "Not provided"],
          ["Rental conditions", l.rentalConditions || "Not provided"],
        ];
        return (
          <>
          <div className="detail">
            <div>
              <Link to="photos" aria-label="View photos"><Picture src={l.photos[0]?.url} alt={l.title} height={206} /></Link>
              <PhotoCredit url={l.photos[0]?.url} />
            </div>
            <div className="stack">
              <div className="card summary">
                <h2 className="title">{l.title}</h2>
                <p className="price">{money(l.monthlyRent)} / month</p>
                <p className="muted">{l.township.name} · {t(typeLabel[l.propertyType])}</p>
                <ListingState status={l.status} note />
                <small className="muted">
                  Last checked · {l.lastCheckedAt ? new Date(l.lastCheckedAt).toLocaleDateString("en-GB", { dateStyle: "medium" }) : "Not provided"}
                </small>
              </div>
              <div className="card movein">
                <h3>Cost to move in</h3>
                <dl>
                  <div><dt>First month’s rent</dt><dd>{money(l.monthlyRent)}</dd></div>
                  <div><dt>Deposit</dt><dd>{l.deposit != null ? money(l.deposit) : "Not provided"}</dd></div>
                  <div className="total">
                    <dt>{l.deposit != null ? "Total" : "Total so far"}</dt>
                    <dd>{money(l.monthlyRent + (l.deposit ?? 0))}</dd>
                  </div>
                </dl>
                <small className="muted">
                  {l.additionalFees ? `Plus additional fees: ${l.additionalFees}` : "Other fees aren’t listed. Ask the agent before you pay."}
                </small>
              </div>
              {l.description && <p>{l.description}</p>}
              <div className="card facts">
                <h3>Facilities and rental conditions</h3>
                {facts.every(([, v]) => v === "Not provided")
                  ? <p className="muted">Bedrooms, amenities, and terms · Not provided</p>
                  : <dl>{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
              </div>
              <div className="card list tinted">
                <Row to="map" icon="bus" title="Nearest bus stop" sub={l.nearestBusStop || "View location and bus stop details"} />
              </div>
              <Link className="btn" to="contact">{t("View contact details")}</Link>
              <Link className="btn outline" to={`/compare?ids=${l.id}`}>{t("Compare with other places")}</Link>
              <ReportListing key={l.id} id={l.id} />
              <AdminListingActions id={l.id} />
            </div>
          </div>
          <Suggestions current={l} />
          </>
        );
      }}
    </WithListing>
  );
}

export function Photos() {
  const [index, setIndex] = useState(0);
  return (
    <WithListing title="Property photos">
      {(l) => {
        const count = l.photos.length;
        if (!count) return <div className="stack"><Picture /><p className="muted center">No photos yet.</p></div>;
        const move = (d: number) => setIndex((index + d + count) % count);
        return (
          <div className="stack gallery">
            <Picture src={l.photos[index].url} alt={`${l.title}, photo ${index + 1}`} />
            <PhotoCredit url={l.photos[index].url} />
            <div className="pager">
              <button className="round" onClick={() => move(-1)} aria-label="Previous photo"><Icon name="back" /></button>
              <span>{index + 1} / {count}</span>
              <button className="round" onClick={() => move(1)} aria-label="Next photo"><Icon name="next" /></button>
            </div>
            <div className="thumbs">
              {l.photos.map((p, i) => (
                <button key={p.id} onClick={() => setIndex(i)} aria-label={`Photo ${i + 1}`} aria-current={i === index}>
                  <Picture src={p.url} />
                </button>
              ))}
            </div>
          </div>
        );
      }}
    </WithListing>
  );
}

export function MapView() {
  return (
    <WithListing title="Map and bus stop">
      {(l) => {
        const stop = busStop(l.nearestBusStop);
        return (
        <div className="stack">
          <div className="card">
            {stop ? (
              <Suspense fallback={<div className="real-map" />}>
                <RouteMap route={stop} stopName={l.nearestBusStop!} />
              </Suspense>
            ) : (
            <div className="map" role="img" aria-label="Illustrative map">
              <img src="/figma/map.svg" alt="" />
              {/* Traced along the streets in map.svg, using the same 368×156 coordinates. */}
              <svg className="route" viewBox="0 0 368 156" preserveAspectRatio="none" aria-hidden="true">
                <path d="M135 69.1C166.7 70.2 201.5 71.9 245.1 71.1L254 28" />
              </svg>
              <span className="marker marker-pin"><Icon name="pin" /></span>
              <span className="marker marker-bus"><Icon name="bus" /></span>
            </div>
            )}
            <h3>{l.township.name} Township</h3>
            <p className="muted">Nearest bus stop · {l.nearestBusStop || "Not provided"}</p>
            {stop && <p className="walk"><Icon name="bus" size={20} /><strong>{stop.minutes} min walk</strong> · {stop.metres} m from the room</p>}
            <a className="btn outline" href={stop?.link ?? mapsLink(l)} target="_blank" rel="noreferrer">
              {stop ? "Open walking directions" : "Open in maps"}
            </a>
          </div>
          <div className="card list">
            <Row href={stop ? `https://www.google.com/maps/search/?api=1&query=${stop.room}` : mapsLink(l)} icon="pin" title="Room location" sub={l.address || `${l.township.name} Township, Yangon`} />
            <Row href={stop ? `https://www.google.com/maps/search/?api=1&query=${stop.stop}` : undefined} icon="bus" title="Nearest bus stop" sub={l.nearestBusStop || "Not provided"} />
          </div>
          <small className="muted">
            {stop ? "The bus stop and streets are real. This is a demo listing, so the room’s position is an example." : "Illustrative map preview"}
          </small>
        </div>
        );
      }}
    </WithListing>
  );
}

function AdminListingActions({ id }: { id: number }) {
  const { t } = useLang();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (user?.role !== "ADMIN") return null;
  return (
    <>
      {error && <p className="notice" role="alert">{error}</p>}
      <button type="button" className="btn outline" onClick={() => setOpen(true)}>{t("Delete listing")}</button>
      {open && (
        <ConfirmDialog
          title="Delete this listing?"
          text="The listing will be hidden from search and its page. You can restore it later."
          confirm="Delete listing"
          busy={busy}
          onCancel={() => { if (!busy) setOpen(false); }}
          onConfirm={async () => {
            setBusy(true);
            try {
              await request(`/api/admin/listings/${id}`, undefined, "DELETE");
              window.location.assign("/admin");
            } catch (err) {
              setError((err as Error).message);
              setBusy(false);
              setOpen(false);
            }
          }}
        />
      )}
    </>
  );
}

const dial = (phone: string) => phone.replace(/[^\d+]/g, "");

export function Contact() {
  const { user, checking } = useAuth();
  if (checking) return <Screen title="Rental contact" back><p role="status">Loading…</p></Screen>;
  if (!user) return <Screen title="Rental contact" back><Empty title="Sign in to view contact details" text="Sign in to contact the landlord or agent for this rental." action="Sign in" to="/signin" /></Screen>;
  return (
    <WithListing title="Rental contact">
      {(l) => (
        <div className="stack">
          <div className="card summary">
            <h2 className="title">{l.title}</h2>
            <p className="muted">{l.township.name} · {money(l.monthlyRent)} / month</p>
            <ListingState status={l.status} note />
          </div>
          {l.contactPhone ? (
            <div className="card empty success" role="status">
              <span className="success-icon"><Icon name="check" size={36} /></span>
              <h2>You’re connected</h2>
              <p className="muted">Contact the landlord or agent for this rental.</p>
              <p className="phone">{l.contactPhone}</p>
              <a className="btn" href={`tel:${dial(l.contactPhone)}`}>Call now</a>
              <a className="btn outline" href={`sms:${dial(l.contactPhone)}?body=${encodeURIComponent(`Hello, I’m interested in “${l.title}” on Shar Mal.`)}`}>
                Send message
              </a>
              <Link to={listingPath(l.id)}>Back to rental</Link>
            </div>
          ) : (
            <div className="card empty">
              <span className="empty-icon"><Icon name="phone" /></span>
              <h2>Contact details unavailable</h2>
              <p className="muted">This listing has no phone number or external contact link yet.</p>
              <Link className="btn" to={listingPath(l.id)}>Back to rental</Link>
            </div>
          )}
        </div>
      )}
    </WithListing>
  );
}
