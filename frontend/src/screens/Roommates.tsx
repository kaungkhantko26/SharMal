// Roommate finder: filter posts, see best matches, or share your own.
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { z } from "zod";
import { useData } from "../api";
import { request, requestPage, useAuth, type User } from "../auth";
import { useLang } from "../i18n";
import { Avatar, Empty, Icon, Screen, money } from "../ui";

type Gender = "ANY" | "FEMALE" | "MALE";
interface Post {
  id: number; name: string; headline: string; ownGender: Gender; gender: Gender; occupation: string;
  township: string; budget: number; about: string; interests: string[]; hobbies: string[];
  phone: string | null; phoneConsent: boolean; mine: boolean;
}

const roommatePostSchema = z.object({
  township: z.string().trim().min(1).max(60),
  budget: z.coerce.number().int().positive().max(2147483647),
  gender: z.enum(["ANY", "FEMALE", "MALE"]),
  about: z.string().trim().min(10).max(500),
  headline: z.string().trim().min(1).max(60),
  ownGender: z.enum(["ANY", "FEMALE", "MALE"]),
  occupation: z.string().trim().min(1).max(40),
  interests: z.array(z.string().trim().min(1).max(30)).max(10),
  hobbies: z.array(z.string().trim().min(1).max(30)).max(10),
  phone: z.string().trim().regex(/^\+?[0-9 -]{6,20}$/),
  phoneConsent: z.boolean(),
});

const own = { FEMALE: "Female", MALE: "Male", ANY: "Prefer not to say" };
const wanted = { ANY: "Any roommate", FEMALE: "Female roommate", MALE: "Male roommate" };
const occupations = ["Student", "Office worker", "Teacher", "Healthcare", "IT", "Service or retail", "Remote worker", "Other"];
const interestOptions = ["Non-smoker", "Quiet home", "Early riser", "Night owl", "Pet friendly", "Tidy", "Likes guests"];
const hobbyOptions = ["Cooking", "Reading", "Sports", "Music", "Movies", "Gaming", "Fitness"];
const noFilters = { gender: "", occupation: "", township: "", budget: "" };

// How well another post fits yours: area, who each of you is looking for, budget and shared tastes.
function matchScore(me: Post, p: Post) {
  const suits = (want: Gender, is: Gender) => want === "ANY" || want === is;
  if (!suits(me.gender, p.ownGender) || !suits(p.gender, me.ownGender)) return 0;
  const shared = (a: string[], b: string[]) => a.filter((x) => b.includes(x)).length;
  const closeBudget = Math.abs(me.budget - p.budget) <= me.budget * 0.25;
  return 1 + (me.township === p.township ? 3 : 0) + (closeBudget ? 2 : 0)
    + shared(me.interests, p.interests) + shared(me.hobbies, p.hobbies);
}

function Chips({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div className="chip-group">
      <small className="muted">{title}</small>
      <div>{items.map((i) => <span className="chip" key={i}>{i}</span>)}</div>
    </div>
  );
}

function PostCard({ post: p, match, canDelete, onDelete }: { post: Post; match: boolean; canDelete: boolean; onDelete: () => void }) {
  const [open, setOpen] = useState(false);
  const facts: [string, string][] = [
    ["user", `${own[p.ownGender]} · wants ${wanted[p.gender].toLowerCase()}`],
    ["document", p.occupation],
    ["pin", `${p.township}, Yangon`],
    ["search", `${money(p.budget)} / month`],
    ...(p.phone ? [["phone", p.phone] as [string, string]] : []),
  ];
  return (
    <article className="card roommate">
      <header>
        <Avatar id={p.id} gender={p.ownGender} />
        <div>
          <h3>{p.name}{p.mine && " (you)"}</h3>
          <p className="muted">{p.headline}</p>
        </div>
        {match && <span className="tag green">Good match</span>}
      </header>
      <ul className="roommate-facts">
        {facts.map(([icon, text]) => <li key={icon}><Icon name={icon} size={18} />{text}</li>)}
      </ul>
      <Chips title="Interests" items={p.interests} />
      <Chips title="Hobbies" items={p.hobbies} />
      {open && <p>{p.about}</p>}
      <div className="roommate-actions">
        <button className="btn outline" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? "Hide profile" : "View profile"}</button>
        {p.phone
          ? <a className="btn" href={`tel:${p.phone.replace(/[^\d+]/g, "")}`}>Contact</a>
          : <span className="muted">Contact unavailable</span>}
        {canDelete && <button className="btn outline" onClick={onDelete}>Delete</button>}
      </div>
    </article>
  );
}

export function Roommates() {
  const { user } = useAuth();
  if (!user) {
    return (
      <Screen title="Find a roommate" back>
        <Empty icon="user" title="Sign in to find a roommate" text="Sign in to browse profiles or post your own request." action="Sign in" to="/signin" />
      </Screen>
    );
  }
  return <RoommateBoard key={user.id} user={user} />;
}

function RoommateBoard({ user }: { user: User }) {
  const { t } = useLang();
  const { townships } = useData();
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState(noFilters);
  const [filters, setFilters] = useState(noFilters);
  const [writing, setWriting] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const first = await requestPage<Post>("/api/roommates", 1);
      const own = await request("/api/roommates/me");
      setPosts(own && !first.data.some(p => p.mine) ? [own, ...first.data] : first.data);
      setPage(1);
      setHasMore(first.pagination.hasMore);
      setError("");
    } catch (e) {
      setPosts([]);
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const next = await requestPage<Post>("/api/roommates", page + 1);
      setPosts(previous => [...(previous ?? []), ...next.data.filter(row => !(previous ?? []).some(p => p.id === row.id))]);
      setPage(p => p + 1); setHasMore(next.pagination.hasMore); setError("");
    } catch (error) { setError((error as Error).message); }
    finally { setLoadingMore(false); }
  };

  const mine = posts?.find((p) => p.mine);
  const score = (p: Post) => (mine && !p.mine ? matchScore(mine, p) : 0);
  const shown = (posts ?? [])
    .filter((p) =>
      (!filters.gender || p.ownGender === filters.gender) &&
      (!filters.occupation || p.occupation === filters.occupation) &&
      (!filters.township || p.township === filters.township) &&
      (!filters.budget || p.budget <= Number(filters.budget)))
    .sort((a, b) => score(b) - score(a));

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const phoneConsent = (e.currentTarget.elements.namedItem("phoneConsent") as HTMLInputElement | null)?.checked === true;
    const parsed = roommatePostSchema.safeParse({
      ...Object.fromEntries(data),
      interests: data.getAll("interests"),
      hobbies: data.getAll("hobbies"),
      phoneConsent,
    });
    if (!parsed.success) {
      setError(t("Check your details and try again."));
      return;
    }
    setBusy(true);
    try {
      await request("/api/roommates", parsed.data);
      setWriting(false);
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  };

  const remove = async (id: number) => {
    if (!window.confirm("Delete this post?")) return;
    try {
      await request(`/api/roommates/${id}`, undefined, "DELETE");
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const townshipOptions = townships.map((tw) => <option key={tw.id} value={tw.name}>{tw.name}</option>);
  const select = (label: string, key: keyof typeof noFilters, options: React.ReactNode) => (
    <label className="label">{label}
      <span className="field"><select value={draft[key]} onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}>
        <option value="">Any</option>{options}
      </select></span>
    </label>
  );
  const checks = (name: "interests" | "hobbies", title: string, options: string[]) => (
    <fieldset className="checks">
      <legend>{title}</legend>
      {options.map((o) => (
        <label key={o}><input type="checkbox" name={name} value={o} defaultChecked={mine?.[name].includes(o)} /> {o}</label>
      ))}
    </fieldset>
  );

  return (
    <Screen title="Find a roommate" back>
      <div className="roommate-intro">
        <p className="muted">Browse roommate posts or share what you’re looking for.</p>
        <button className="btn outline" onClick={() => setWriting(!writing)}>{writing ? "Cancel" : mine ? "Edit my post" : "Post my request"}</button>
      </div>

      {error && <p className="notice" role="alert">{error}</p>}

      {writing && (
        <form className="card roommate-form" key={mine ? `edit-${mine.id}` : "new"} onSubmit={submit}>
          <label className="label">Headline
            <span className="field"><input name="headline" required maxLength={60} defaultValue={mine?.headline} placeholder="Quiet student looking near campus" /></span>
          </label>
          <label className="label">You are
            <span className="field"><select name="ownGender" defaultValue={mine?.ownGender ?? "ANY"}>
              {Object.entries(own).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select></span>
          </label>
          <label className="label">Looking for
            <span className="field"><select name="gender" defaultValue={mine?.gender ?? "ANY"}>
              {Object.entries(wanted).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select></span>
          </label>
          <label className="label">Occupation
            <span className="field"><select name="occupation" defaultValue={mine?.occupation ?? "Student"}>
              {occupations.map((o) => <option key={o}>{o}</option>)}
            </select></span>
          </label>
          <label className="label">Township
            <span className="field"><select name="township" required defaultValue={mine?.township ?? ""}>
              <option value="" disabled>Choose a township</option>{townshipOptions}
            </select></span>
          </label>
          <label className="label">Your share of the rent (MMK per month)
            <span className="field"><input name="budget" type="number" required min={1} defaultValue={mine?.budget} placeholder="100000" /></span>
          </label>
          {checks("interests", "Interests", interestOptions)}
          {checks("hobbies", "Hobbies", hobbyOptions)}
          <label className="label">About you
            <textarea name="about" required minLength={10} maxLength={500} rows={4} defaultValue={mine?.about}
              placeholder="Daily routine, when you want to move in…" />
          </label>
          <label className="label">{t("Phone number")}
            <span className="field"><input name="phone" type="tel" required pattern="\+?[0-9 \-]{6,20}" defaultValue={mine?.phone ?? ""} placeholder="09 123 456 789" /></span>
          </label>
          <label className="checks">
            <input type="checkbox" name="phoneConsent" defaultChecked={Boolean(mine?.phoneConsent)} />
            {" "}{t("Show my phone number to signed-in members")}
          </label>
          <p className="muted">{t("Your name and post are visible to signed-in members. Your phone number stays hidden unless you agree to show it. You can withdraw that agreement later by editing this post and unticking the box. The number is hidden immediately.")}</p>
          <button className="btn" disabled={busy}>{busy ? "Please wait…" : "Publish"}</button>
        </form>
      )}

      <form className="card filter-bar" onSubmit={(e) => { e.preventDefault(); setFilters(draft); }}>
        {select("Gender", "gender", <><option value="FEMALE">Female</option><option value="MALE">Male</option></>)}
        {select("Occupation", "occupation", occupations.map((o) => <option key={o}>{o}</option>))}
        {select("Township", "township", townshipOptions)}
        <label className="label">Max budget
          <span className="field"><input type="number" min={0} value={draft.budget} placeholder="Any" onChange={(e) => setDraft({ ...draft, budget: e.target.value })} /></span>
        </label>
        <button className="btn">Search</button>
        <button type="button" className="btn outline" onClick={() => { setDraft(noFilters); setFilters(noFilters); }}>Clear</button>
      </form>

      <div className="section-head">
        <h2>Find your best roommate</h2>
        <p className="muted">{mine ? "Your best matches are shown first." : "Every roommate post in one place."}</p>
      </div>
      {!mine && (
        <div className="card match-banner">
          <p className="muted">Post your request to see who matches you best.</p>
          <button className="btn" onClick={() => setWriting(true)}>Post my request</button>
        </div>
      )}

      {hasMore && <button className="btn outline" disabled={loadingMore} onClick={loadMore}>{loadingMore ? "Loading…" : "Load more roommate posts"}</button>}
      {!posts && <p className="muted center" role="status">Loading…</p>}
      {posts && !shown.length && !error && (
        <div className="card"><p className="muted center">{posts.length ? "No posts match these filters." : "No roommate posts yet. Be the first."}</p></div>
      )}
      <div className="roommate-grid">
        {shown.map((p) => (
          <PostCard key={p.id} post={p} match={score(p) >= 4} canDelete={p.mine || user.role === "ADMIN"} onDelete={() => remove(p.id)} />
        ))}
      </div>
      <p className="muted center">Meet in a public place first, and never send money to someone you haven’t met.</p>
    </Screen>
  );
}
