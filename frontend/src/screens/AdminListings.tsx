import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { request } from "../auth";
import { useData, type Listing } from "../api";
import { listingPath } from "../paths";
import { Icon, Picture, Screen, money, typeLabel } from "../ui";

interface ManagedListing extends Listing {
  townshipId: number;
  contactConsent: boolean;
  informationStatus: "REVIEWED" | "UNCONFIRMED";
  isSample: boolean;
  updatedAt: string;
  deletedAt: string | null;
}
const statusLabel = { AVAILABLE: "Available", PENDING_CONFIRMATION: "Needs confirmation", RENTED: "Rented" };
const localTime = (date: string) => {
  const d = new Date(date);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

function ListingEditor({ initial, onCancel, onSaved }: {
  initial: ManagedListing | null; onCancel: () => void; onSaved: (listing: ManagedListing) => void;
}) {
  const { townships } = useData();
  const heading = useRef<HTMLHeadingElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [phone, setPhone] = useState(initial?.contactPhone ?? "");
  const [consent, setConsent] = useState(initial?.contactConsent ?? false);
  const [reviewed, setReviewed] = useState(initial?.informationStatus === "REVIEWED");
  const [photos, setPhotos] = useState(initial?.photos.map(p => p.url).join("\n") ?? "");
  const initialPhotos = initial?.photos.map(p => p.url).join("\n") ?? "";
  useEffect(() => { heading.current?.focus(); }, []);

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (key: string) => String(form.get(key) ?? "").trim();
    const optional = (key: string) => text(key) || null;
    const optionalNumber = (key: string) => text(key) === "" ? null : Number(text(key));
    const photoUrls = photos.split("\n").map(s => s.trim()).filter(Boolean);
    const photosChanged = photos !== initialPhotos;
    if (photosChanged && (photoUrls.length > 10 || photoUrls.some(value => {
      try { const url = new URL(value); return url.protocol !== "https:" || Boolean(url.username || url.password); } catch { return true; }
    }))) { setError("Add up to 10 public HTTPS photo URLs, one per line."); return; }
    const lastChecked = text("lastCheckedAt");
    if (lastChecked && new Date(lastChecked).getTime() > Date.now()) { setError("The last checked date cannot be in the future."); return; }
    const payload = {
      title: text("title"), description: optional("description"), townshipId: Number(text("townshipId")),
      ward: text("ward"), address: optional("address"), propertyType: text("propertyType"),
      monthlyRent: Number(text("monthlyRent")), deposit: optionalNumber("deposit"), bedrooms: optionalNumber("bedrooms"),
      facilities: [...new Set(text("facilities").split(",").map(v => v.trim()).filter(Boolean))],
      additionalFees: optional("additionalFees"), rentalConditions: optional("rentalConditions"),
      contactPhone: phone.trim() || null, contactConsent: consent,
      googleMapsUrl: optional("googleMapsUrl"), nearestBusStop: optional("nearestBusStop"),
      status: text("status"), informationStatus: reviewed ? "REVIEWED" : "UNCONFIRMED",
      lastCheckedAt: lastChecked ? new Date(lastChecked).toISOString() : null,
      ...(photosChanged || !initial ? { photos: photoUrls } : {}),
    };
    setBusy(true); setError("");
    try {
      const result = await request(initial ? `/api/admin/listings/${initial.id}` : "/api/admin/listings", payload, initial ? "PATCH" : "POST");
      onSaved(result);
    } catch (e) { setError((e as Error).message); setBusy(false); }
  };

  return (
    <section className="card listing-editor" aria-labelledby="editor-title">
      <div className="workspace-heading"><div><span className="workspace-kicker">{initial ? "Update a home" : "Add a home"}</span><h2 ref={heading} tabIndex={-1} id="editor-title">{initial ? initial.title : "Create a rental listing"}</h2></div><button type="button" className="btn outline small" onClick={onCancel} disabled={busy}>Close editor</button></div>
      <p className="muted">Keep details accurate, confirm availability, and use photos of the actual property.</p>
      <form className="stack" onSubmit={save} aria-busy={busy}>
        {error && <p className="notice" role="alert">{error}</p>}
        <fieldset className="editor-section" disabled={busy}><legend>01 · The property</legend>
          <div className="editor-grid">
            <label className="label full">Listing title<input name="title" required maxLength={150} defaultValue={initial?.title} placeholder="A bright apartment near Hledan" /></label>
            <label className="label">Township<select name="townshipId" required defaultValue={initial?.townshipId ?? ""}><option value="" disabled>Choose a township</option>{townships.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
            <label className="label">Ward<input name="ward" required maxLength={100} defaultValue={initial?.ward} /></label>
            <label className="label">Property type<select name="propertyType" defaultValue={initial?.propertyType ?? "ROOM"}>{Object.entries(typeLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            <label className="label">Bedrooms<input name="bedrooms" type="number" min="0" max="100" step="1" defaultValue={initial?.bedrooms ?? ""} /></label>
            <label className="label full">Address <small>Optional</small><input name="address" maxLength={300} defaultValue={initial?.address ?? ""} /></label>
            <label className="label full">Description <small>Optional</small><textarea name="description" rows={3} maxLength={3000} defaultValue={initial?.description ?? ""} /></label>
          </div>
        </fieldset>
        <fieldset className="editor-section" disabled={busy}><legend>02 · Rent & living</legend><div className="editor-grid">
          <label className="label">Monthly rent · MMK<input name="monthlyRent" type="number" required min="0" max="2147483647" step="1" defaultValue={initial?.monthlyRent} /></label>
          <label className="label">Deposit · MMK <small>Optional</small><input name="deposit" type="number" min="0" max="2147483647" step="1" defaultValue={initial?.deposit ?? ""} /></label>
          <label className="label full">Facilities <small>Separate with commas</small><input name="facilities" defaultValue={initial?.facilities.join(", ")} placeholder="Water, Kitchen, Parking" /></label>
          <label className="label full">Additional fees <small>Optional</small><textarea name="additionalFees" rows={2} maxLength={1000} defaultValue={initial?.additionalFees ?? ""} /></label>
          <label className="label full">Rental conditions <small>Optional</small><textarea name="rentalConditions" rows={2} maxLength={1000} defaultValue={initial?.rentalConditions ?? ""} /></label>
        </div></fieldset>
        <fieldset className="editor-section" disabled={busy}><legend>03 · Availability & contact</legend><div className="editor-grid">
          <label className="label">Availability<select name="status" defaultValue={initial?.status ?? "PENDING_CONFIRMATION"}>{Object.entries(statusLabel).map(([v, label]) => <option key={v} value={v}>{label}</option>)}</select></label>
          <label className="label">Information status<select value={reviewed ? "REVIEWED" : "UNCONFIRMED"} onChange={e => setReviewed(e.target.value === "REVIEWED")}><option value="UNCONFIRMED">Not yet reviewed</option><option value="REVIEWED">Reviewed</option></select></label>
          <label className="label">Last checked <small>{reviewed ? "Required for reviewed listings" : "Optional"}</small><input name="lastCheckedAt" type="datetime-local" required={reviewed} max={localTime(new Date().toISOString())} defaultValue={initial?.lastCheckedAt ? localTime(initial.lastCheckedAt) : ""} /></label>
          <label className="label">Contact phone <small>Visible only to signed-in members with consent</small><input name="contactPhone" type="tel" pattern="\+?[0-9 \-]{6,20}" value={phone} onChange={e => { setPhone(e.target.value); setConsent(false); }} /></label>
          <label className="editor-consent full"><input type="checkbox" checked={consent} disabled={!phone.trim()} onChange={e => setConsent(e.target.checked)} /><span>I have permission to share this phone with signed-in members. <small>Changing the number requires consent again.</small></span></label>
          <label className="label">Nearest bus stop <small>Optional</small><input name="nearestBusStop" maxLength={150} defaultValue={initial?.nearestBusStop ?? ""} /></label>
          <label className="label">Google Maps link <small>Optional HTTPS link</small><input name="googleMapsUrl" type="url" pattern="https://.*" maxLength={2048} defaultValue={initial?.googleMapsUrl ?? ""} /></label>
        </div></fieldset>
        <fieldset className="editor-section" disabled={busy}><legend>04 · Property photos</legend><label className="label">Image URLs <small>Up to 10 public HTTPS links, one per line. Leave unchanged to keep existing photos; clear the field to remove them.</small><textarea name="photos" rows={4} value={photos} onChange={e => setPhotos(e.target.value)} placeholder="https://your-image-host.com/room.jpg" /></label>
          {photos.split("\n").some(p => p.trim() && !p.trim().startsWith("https://")) && <p className="notice">Some saved links are local or outdated. Replace them with working HTTPS image URLs to repair missing photos.</p>}
        </fieldset>
        <div className="editor-save"><button type="button" className="btn outline" onClick={onCancel} disabled={busy}>Cancel</button><button className="btn" disabled={busy || !townships.length}>{busy ? "Saving…" : initial ? "Save changes" : "Publish listing"}</button></div>
      </form>
    </section>
  );
}

export function AdminListings() {
  const { refresh } = useData();
  const [active, setActive] = useState<ManagedListing[]>([]);
  const [archived, setArchived] = useState<ManagedListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [view, setView] = useState("active");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [editor, setEditor] = useState<ManagedListing | null | undefined>();
  const [pending, setPending] = useState<number>();
  const [archiveTarget, setArchiveTarget] = useState<ManagedListing>();
  const load = async () => {
    setLoading(true); setError("");
    try { const [a, d] = await Promise.all([request("/api/admin/listings"), request("/api/admin/listings/deleted")]); setActive(a); setArchived(d); }
    catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);
  const archive = async (listing: ManagedListing, restore = false) => {
    setPending(listing.id); setError("");
    try {
      await request(`/api/admin/listings/${listing.id}${restore ? "/restore" : ""}`, restore ? {} : undefined, restore ? "POST" : "DELETE");
      refresh?.();
      setArchiveTarget(undefined);
      setNotice(restore ? "Listing restored. It is visible to visitors again." : "Listing archived. You can restore it at any time.");
      await load();
    } catch (e) { setError((e as Error).message); }
    finally { setPending(undefined); }
  };
  const filtered = (view === "active" ? active : archived).filter(l => `${l.title} ${l.township.name} ${l.ward}`.toLowerCase().includes(query.toLowerCase().trim()) && (!status || l.status === status));
  const saved = (listing: ManagedListing) => {
    refresh?.();
    setActive(current => current.some(l => l.id === listing.id) ? current.map(l => l.id === listing.id ? listing : l) : [listing, ...current]);
    setEditor(undefined); setNotice(`“${listing.title}” saved. Visitors can see the updated listing.`);
  };
  return (
    <Screen title="Listing workspace" back>
      <section className="workspace-hero"><div><span className="workspace-kicker">Property management</span><h2>Good homes. Clear information.</h2><p>Publish rentals, keep details current, and help people make their next move.</p></div><button className="btn" onClick={() => { setNotice(""); setEditor(null); }}>+ Add listing</button></section>
      <div className="workspace-stats">{[[active.filter(l => !l.isSample).length, "Real listings"], [active.filter(l => l.status === "AVAILABLE").length, "Available"], [active.filter(l => l.status === "PENDING_CONFIRMATION").length, "Need confirmation"], [archived.length, "Archived"]].map(([count, label]) => <div key={label}><strong>{loading ? "—" : count}</strong><span>{label}</span></div>)}</div>
      {notice && <p className="workspace-notice" role="status">{notice}</p>}
      {error && <div className="notice" role="alert"><p>{error}</p><button className="btn outline small" onClick={load}>Try again</button></div>}
      {editor !== undefined && <ListingEditor key={editor?.id ?? "new"} initial={editor} onCancel={() => setEditor(undefined)} onSaved={saved} />}
      <section className="workspace-list" aria-label="Manage listings">
        <div className="workspace-tools"><div className="workspace-tabs"><button aria-pressed={view === "active"} onClick={() => setView("active")}>Active <span>{active.length}</span></button><button aria-pressed={view === "archived"} onClick={() => setView("archived")}>Archived <span>{archived.length}</span></button></div><Link to="/admin">System dashboard →</Link></div>
        <div className="workspace-filters"><label className="field"><Icon name="search" size={20} /><input type="search" aria-label="Search managed listings" placeholder="Search title, township or ward" value={query} onChange={e => setQuery(e.target.value)} /></label><select aria-label="Filter by availability" value={status} onChange={e => setStatus(e.target.value)}><option value="">All availability</option>{Object.entries(statusLabel).map(([v, label]) => <option key={v} value={v}>{label}</option>)}</select></div>
        <p className="muted workspace-count" role="status">{loading ? "Loading listings…" : `${filtered.length} ${filtered.length === 1 ? "listing" : "listings"}${query || status ? " match your filters" : ""}`}</p>
        {!loading && !filtered.length && <div className="workspace-empty"><Icon name="building" size={40} /><h3>{query || status ? "No matches this time" : view === "archived" ? "Nothing archived" : "Your first listing starts here"}</h3><p>{query || status ? "Try another search or clear your filters." : view === "archived" ? "Archived homes will appear here, ready to restore." : "Add accurate details and real photos to help someone find their home."}</p><button className="btn outline" onClick={() => { if (query || status) { setQuery(""); setStatus(""); } else if (view === "archived") { setView("active"); } else { setEditor(null); } }}>{query || status ? "Clear filters" : view === "archived" ? "View active listings" : "Add listing"}</button></div>}
        <div className="managed-listings">{filtered.map(l => <article className="managed-listing" key={l.id}>
          <Picture src={l.photos[0]?.url} alt={l.title} height={100} />
          <div className="managed-copy"><div className="managed-tags"><span className={`tag ${l.status === "AVAILABLE" ? "green" : l.status === "RENTED" ? "grey" : "amber"}`}>{statusLabel[l.status]}</span>{l.isSample && <span className="tag">Sample</span>}</div><h3>{l.title}</h3><p>{l.township.name} · {typeLabel[l.propertyType]} · {l.ward}</p><strong>{money(l.monthlyRent)} <small>/ month</small></strong></div>
          <div className="managed-actions">{view === "active" ? <><button className="btn small" onClick={() => { setEditor(l); setNotice(""); }}>Edit details</button><Link className="btn outline small" to={listingPath(l.id)}>View listing</Link><button className="managed-archive" onClick={() => setArchiveTarget(l)}>Archive</button></> : <button className="btn outline small" disabled={pending === l.id} onClick={() => archive(l, true)}>{pending === l.id ? "Restoring…" : "Restore listing"}</button>}</div>
          {archiveTarget?.id === l.id && <div className="archive-confirm" role="group" aria-label="Confirm archive"><p>Archive “{l.title}”? Visitors won’t see it. You can restore it later.</p><button className="btn outline small" disabled={pending === l.id} onClick={() => setArchiveTarget(undefined)}>Keep listing</button><button className="btn small" disabled={pending === l.id} onClick={() => archive(l)}>{pending === l.id ? "Archiving…" : "Archive listing"}</button></div>}
        </article>)}</div>
      </section>
    </Screen>
  );
}
