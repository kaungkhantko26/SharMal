import { GoogleButton } from "./GoogleButton";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { request, useAuth } from "../auth";
import { shrinkPhoto } from "../image";
import { useLang } from "../i18n";
import { Avatar, Icon, Row, Screen } from "../ui";

export function Profile() {
  const { t, lang } = useLang();
  const { user, checking, signOut, updateProfilePhoto, linkGoogleAccount } = useAuth();
  const [photoError, setPhotoError] = useState("");
  const [photoBusy, setPhotoBusy] = useState(false);
  const [googleMessage, setGoogleMessage] = useState("");
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [signOutBusy, setSignOutBusy] = useState(false);
  const signOutDialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (confirmSignOut && signOutDialog.current && !signOutDialog.current.open) {
      signOutDialog.current.showModal();
    }
  }, [confirmSignOut]);

  const selectPhoto = async (file: File | undefined) => {
    if (!file) return;
    setPhotoBusy(true);
    setPhotoError("");
    try {
      await updateProfilePhoto(await shrinkPhoto(file));
    } catch (error) {
      setPhotoError((error as Error).message || "Couldn’t update your photo. Try again.");
    } finally {
      setPhotoBusy(false);
    }
  };

  const removePhoto = async () => {
    setPhotoBusy(true);
    setPhotoError("");
    try {
      await updateProfilePhoto(null);
    } catch (error) {
      setPhotoError((error as Error).message || "Couldn’t remove your photo. Try again.");
    } finally {
      setPhotoBusy(false);
    }
  };

  if (checking) return <Screen title="Profile"><p className="muted center" role="status">Loading your account…</p></Screen>;
  const initials = user?.name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase();

  return (
    <Screen title="Profile">
      <div className="account-layout">
        <div className="account-intro"><span>{t("YOUR ACCOUNT")}</span><p>{t("A little space for you and your next chapter.")}</p></div>
        <section className="account-identity" aria-labelledby="account-name">
          <div className="account-cover" aria-hidden="true"><span /><span /><span /></div>
          <div className="account-identity-body">
            <div className="account-portrait">{user?.profilePhoto ? <Avatar id={user.id} photo={user.profilePhoto} /> : <span className="account-initials" aria-hidden="true">{user ? initials : <Icon name="user" size={32} />}</span>}</div>
            <div className="account-person"><span className="account-membership">{t(user ? user.role === "ADMIN" ? "Administrator" : user.agent === "APPROVED" ? "Rental agent" : "Shar Mal member" : "Welcome, explorer")}</span><h2 id="account-name">{user ? user.name : t("Make yourself at home.")}</h2><p>{user ? user.email : t("Browse as a guest, or sign in to connect with agents and find roommates.")}</p></div>
            {user ? <div className="account-photo-actions">
              <label className="account-photo-button">{photoBusy ? t("Saving…") : t(user.profilePhoto ? "Change photo" : "Upload photo")}<input type="file" accept="image/*" className="visually-hidden" disabled={photoBusy} aria-label={t(user.profilePhoto ? "Change profile photo" : "Upload profile photo")} onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; void selectPhoto(file); }} /></label>
              {user.profilePhoto && <button type="button" className="account-photo-remove" disabled={photoBusy} onClick={removePhoto}>{t("Remove photo")}</button>}
              <small>{t("JPG or PNG, up to 10 MB")}</small>
            </div> : <div className="account-guest-actions"><Link className="btn" to="/signin">{t("Sign in")}</Link><Link className="btn outline" to="/signup">{t("Create an account")}</Link></div>}
          </div>
          {photoError && <p className="notice account-photo-error" role="alert">{photoError}</p>}
        </section>
        <div className="account-settings-grid">
          <section className="account-panel" aria-labelledby="account-preferences">
            <div className="account-panel-heading"><span className="account-section-icon"><Icon name="document" size={21} /></span><div><h2 id="account-preferences">{t("Account & preferences")}</h2><p>{t("The details that make this space yours.")}</p></div></div>
            {user && <div className="account-connection"><span className="account-google-mark" aria-hidden="true">G</span><div><h3>{t("Google sign-in")}</h3><p>{t(user.googleLinked ? "Connected to your account" : "Connect using the same email address.")}</p></div><span className={`account-connection-status${user.googleLinked ? " connected" : ""}`}>{t(user.googleLinked ? "Connected" : "Not linked")}</span></div>}
            {user && !user.googleLinked && <div className="account-google-action"><GoogleButton onCredential={linkGoogleAccount} onDone={() => setGoogleMessage("Google account linked.")} onError={setGoogleMessage} showSeparator={false} buttonText="continue_with" /></div>}
            {googleMessage && <p className="notice" role="status">{t(googleMessage)}</p>}
            <div className="account-setting-rows"><Row to="/language" icon="document" title={t("Language")} sub={lang === "my" ? "မြန်မာ" : "English"} />{user?.role === "ADMIN" && <Row to="/admin" icon="info" title="Admin dashboard" sub="Manage listings, agents and activity" />}</div>
          </section>
          <section className="account-next" aria-labelledby="account-next-title">
            <div className="account-next-top"><span>{t("YOUR NEXT MOVE")}</span><Icon name="building" size={42} /></div>
            <h2 id="account-next-title">{t(user?.agent ? "Your agent journey." : user ? "Help someone find home." : "Your next home is out there.")}</h2>
            <p>{t(user?.agent === "APPROVED" ? "Your approved agent profile is ready to help renters connect with you." : user?.agent === "PENDING" ? "Your profile is waiting for approval. You can check and update your details here." : user ? "Know the neighbourhood? Create an agent profile and help renters find their place." : "Explore homes by area, budget and commute. No account needed to start looking.")}</p>
            <Link className="account-next-link" to={user?.agent ? `/agents/${user.id}` : user ? "/agent-register" : "/explore"}>{t(user?.agent ? "View my agent profile" : user ? "Become an agent" : "Explore housing")}<span aria-hidden="true">→</span></Link>
          </section>
        </div>
        <section className="account-support" aria-labelledby="account-support-title"><div className="account-support-heading"><h2 id="account-support-title">{t("Here when you need us.")}</h2><p>{t("A little guidance for your home search.")}</p></div><div className="account-support-grid">{[["/help", "info", "Help center", "Answers & getting started"], ["/about", "building", "About Shar Mal", "Our story & coverage"], ["/support", "phone", "Contact us", "Questions & listing feedback"], ["/privacy", "lock", "Privacy policy", "Your information, explained"]].map(([to, icon, title, sub]) => <Link key={to} to={to}><span className="account-support-icon"><Icon name={icon} size={23} /></span><h3>{t(title)}</h3><p>{t(sub)}</p><span className="account-support-arrow" aria-hidden="true">→</span></Link>)}</div></section>
        {user && <div className="account-session"><div><Icon name="lock" size={18} /><span>{t("All done for now?")} <small>{t("You can sign back in whenever you need.")}</small></span></div><button className="account-signout" onClick={() => setConfirmSignOut(true)}>{t("Sign out")}<span aria-hidden="true">→</span></button></div>}
      </div>
      {confirmSignOut && (
        <dialog
          ref={signOutDialog}
          className="confirm-dialog"
          aria-labelledby="sign-out-title"
          aria-describedby="sign-out-description"
          onClose={() => setConfirmSignOut(false)}
          onClick={(event) => {
            if (event.target === event.currentTarget) signOutDialog.current?.close();
          }}
        >
          <h2 id="sign-out-title">{t("Sign out?")}</h2>
          <p id="sign-out-description">{t("Are you sure you want to sign out?")}</p>
          <div className="dialog-actions">
            <button className="btn outline" disabled={signOutBusy} onClick={() => signOutDialog.current?.close()}>
              {t("Cancel")}
            </button>
            <button
              className="btn"
              disabled={signOutBusy}
              onClick={async () => {
                setSignOutBusy(true);
                try {
                  await signOut();
                } finally {
                  signOutDialog.current?.close();
                  setSignOutBusy(false);
                }
              }}
            >
              {t(signOutBusy ? "Signing out…" : "Sign out")}
            </button>
          </div>
        </dialog>
      )}

    </Screen>
  );
}

function TextPage({ title, lead, items }: { title: string; lead: string; items: [string, string][] }) {
  const { t } = useLang();
  return (
    <Screen title={title} back>
      <section className="hero text-hero"><h2>{t(lead)}</h2></section>
      {items.map(([h, p]) => (
        <div className="card" key={h}><h3>{t(h)}</h3><p className="muted">{t(p)}</p></div>
      ))}
    </Screen>
  );
}

export const About = () => (
  <TextPage title="About Shar Mal" lead="Find a rental near campus or work." items={[
    ["Who it’s for", "Students and workers looking for a rental in Yangon."],
    ["Pilot townships", "Kamayut and Hlaing."],
    ["Listing information", "Look for availability and the last-checked date on each listing."],
  ]} />
);

export const Support = () => (
  <TextPage title="Contact Shar Mal" lead="Help with rentals and listings." items={[
    ["General support", "Support contact details have not been provided."],
    ["Listing feedback", "Flag outdated or incomplete information about a rental."],
  ]} />
);

const privacy: [string, string[]][] = [
  ["Information we collect", [
    "Account: your name, email address, profile photo if added, and password. Passwords are stored only in scrambled (hashed) form.",
    "If you continue with Google, we get your name and email address from Google. We never see your Google password.",
    "Agent profile: your phone number, the area you cover, your description and your photo if you add one.",
    "Roommate post: your name, gender, occupation, township, budget, interests, hobbies, description and phone number.",
    "Security records: sign-ups, sign-in attempts and errors, with the email address and IP address involved.",
    "Listing reports: what you tell us about a listing, with your IP address to limit spam.",
  ]],
  ["How we use it", [
    "To run your account, show your posts and profile, and approve agents.",
    "To protect accounts, for example by blocking repeated wrong passwords.",
    "We don’t sell your information or show advertising.",
  ]],
  ["Phone numbers and your consent", [
    "Roommate phone numbers are private by default. A number is shown to other signed-in members only when you tick the consent box on your roommate post. The box is unticked for new posts and for posts that already existed.",
    "You can withdraw consent at any time. Open Find a roommate, choose Edit my post, untick Show my phone number to signed-in members, and publish. The number is hidden from other members immediately. Shar Mal still keeps the number on your post so you can edit it or share it again.",
    "You always see your own number when you edit your post, even after you withdraw consent.",
    "An approved agent profile and photo are visible to anyone. The phone number is shown only to signed-in members, to the agent, and to Shar Mal admins. If you change the phone number or profile photo, the new details are saved and the profile is hidden until an administrator reviews it. Approving shows the new details. Rejecting the update restores the previous phone number and photo.",
  ]],
  ["Who can see it", [
    "Anyone: an approved agent profile and photo. The phone number stays hidden until you sign in.",
    "Signed-in members: approved agent phone numbers, and roommate posts. Roommate phone numbers appear only when the poster has consented. Your own post and your own agent profile always include your number for you.",
    "Shar Mal admins: agent applications, phone and photo updates waiting for review, listing reports and security records.",
  ]],
  ["Services we rely on", [
    "Vercel hosts the website and Neon hosts the database, in Singapore or other countries outside Myanmar.",
    "Near my uni or work: the place you choose, or your location if you allow it, stays on your device and is not sent to Shar Mal.",
    "Fonts load from Google Fonts and maps from OpenFreeMap (using OpenStreetMap data). Map links you open go to Google. Each has its own privacy policy.",
  ]],
  ["Stored on your device", [
    "Your language choice and, when you sign in, a sign-in key. We don’t use advertising or tracking cookies.",
  ]],
  ["How long we keep it", [
    "Sign-in sessions end after 30 days. Security records older than 30 days are cleared periodically.",
    "Accounts and profiles are kept until they are removed.",
  ]],
  ["Your choices", [
    "You can browse without an account, and edit or delete your roommate post at any time.",
    "Untick phone consent on your roommate post to stop showing your number. The change takes effect as soon as you publish.",
    "To have your account or agent profile deleted, contact the Shar Mal team.",
  ]],
];

export const Privacy = () => {
  const { t } = useLang();
  return (
    <Screen title="Privacy policy" back>
      <section className="policy card">
        <h2>{t("Your privacy on Shar Mal")}</h2>
        <p className="muted">{t("What we collect, why, and who can see it. Last updated December 2026.")}</p>
        {privacy.map(([title, lines]) => (
          <div key={title}>
            <h3>{t(title)}</h3>
            <ul>{lines.map((line) => <li key={line}>{t(line)}</li>)}</ul>
          </div>
        ))}
      </section>
    </Screen>
  );
};

function Input({ label, icon, ...props }: { label: string; icon: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="label">{label}
      <span className="field tinted"><Icon name={icon} /><i className="divider" /><input required {...props} /></span>
    </label>
  );
}

function PasswordInput({ label, ...props }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const { t } = useLang();
  const [visible, setVisible] = useState(false);
  return (
    <label className="label">{label}
      <span className="field tinted">
        <Icon name="lock" />
        <i className="divider" />
        <input required {...props} type={visible ? "text" : "password"} />
        <button
          type="button"
          className="password-toggle"
          aria-label={t(visible ? "Hide password" : "Show password")}
          aria-pressed={visible}
          onClick={() => setVisible((shown) => !shown)}
        >
          {t(visible ? "Hide" : "Show")}
        </button>
      </span>
    </label>
  );
}

function nextPath(state: unknown) {
  const from = state && typeof state === "object" && "from" in state ? (state as { from?: unknown }).from : undefined;
  return typeof from === "string" && from.startsWith("/") && !from.startsWith("//") ? from : "/";
}

function Auth({ signup, agent }: { signup?: boolean; agent?: boolean }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const { signIn, signUp, signInWithGoogle } = useAuth();
  const { t } = useLang();
  const navigate = useNavigate();
  const location = useLocation();

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const text = (k: string) => String(data.get(k) ?? "");
    if (signup && text("password") !== text("confirm")) return setMessage("Passwords don’t match.");
    setBusy(true);
    setMessage("");
    try {
      if (signup) await signUp(text("name"), text("email"), text("password"), agent ? text("phone").trim() : undefined);
      else await signIn(text("email"), text("password"), data.has("remember"));
      navigate(nextPath(location.state), { replace: true });
    } catch (error) {
      setMessage((error as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="screen auth">
      <div className="auth-head">
        <Link className="round" to="/profile" aria-label="Back"><Icon name="back-dark" /></Link>
        <h1>{signup ? t("Let’s get started") : t("Welcome back")}</h1>
        <p className="muted">{t(agent ? "Register as a rental agent." : signup ? "Create your Shar Mal account." : "Sign in to your Shar Mal account.")}</p>
        <span className="auth-art"><img src="/figma/room.webp" alt="" /></span>
      </div>
      <form className="stack auth-form" onSubmit={submit} key={agent ? "agent" : signup ? "up" : "in"}>
        <h2 className="center">{t(agent ? "Agent register" : signup ? "Customer register" : "Sign in with email")}</h2>
        {signup && <Input label={t("Full name")} icon="user" name="name" autoComplete="name" placeholder={t("Enter your name")} />}
        <Input label={t("Email")} icon="mail" name="email" type="email" autoComplete="email" placeholder="you@example.com" />
        {agent && <Input label={t("Phone number")} icon="phone" name="phone" type="tel" autoComplete="tel" pattern="\+?[0-9 \-]{6,20}" placeholder="09 123 456 789" />}
        {agent && <p className="muted">{t("We check every agent before showing them to renters. After an admin approves you, signed-in members can see your phone number.")}</p>}
        {agent && <p className="center"><Link to="/pricing">{t("See agent plans and pricing")}</Link></p>}
        <PasswordInput label={t("Password")} name="password" minLength={signup ? 8 : undefined}
          autoComplete={signup ? "new-password" : "current-password"} placeholder={t(signup ? "Create a password" : "Enter your password")} />
        {signup && <PasswordInput label={t("Confirm password")} name="confirm" autoComplete="new-password" placeholder={t("Re-enter your password")} />}
        {!signup && (
          <div className="options">
            <label><input type="checkbox" name="remember" /> {t("Remember me")}</label>
            <Link to="/forgot-password">{t("Forgot password?")}</Link>
          </div>
        )}
        <button className="btn" disabled={busy}>{t(busy ? "Please wait…" : signup ? "Create account" : "Sign in")}</button>
        {/* Agents need a phone number, so they register with the form. */}
        {!agent && (
          <GoogleButton
            onCredential={signInWithGoogle}
            onError={setMessage}
            onDone={() => navigate(nextPath(location.state), { replace: true })}
            buttonText={signup ? "signup_with" : "continue_with"}
          />
        )}
        {message && <p className="notice" role="alert">{message}</p>}
        <p className="center">
          <Link to={signup ? "/signin" : "/signup"} onClick={() => setMessage("")}>
            {signup ? <>{t("Already have an account?")} {t("Sign in")}</> : t("New to Shar Mal? Sign up")}
          </Link>
        </p>
        <p className="center"><Link className="guest" to="/">{t("Continue as guest")}</Link></p>
      </form>
    </div>
  );
}

export const SignIn = () => <Auth />;
export const SignUp = () => <Auth signup />;
export const AgentSignUp = () => <Auth signup agent />;

export function ForgotPassword() {
  const { t } = useLang();
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const result = await request("/api/auth/password-reset", { email });
      setMessage(result.message);
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="screen auth">
      <div className="auth-head">
        <Link className="round" to="/signin" aria-label="Back"><Icon name="back-dark" /></Link>
        <h1>{t("Forgot password?")}</h1>
        <p className="muted">{t("Enter the email address linked to your account.")}</p>
        <span className="auth-art"><img src="/figma/room.webp" alt="" /></span>
      </div>
      <form className="stack auth-form" onSubmit={submit}>
        <h2 className="center">{t("Reset your password")}</h2>
        <Input label={t("Email")} icon="mail" name="email" type="email" autoComplete="email" placeholder="you@example.com"
          value={email} onChange={(event) => setEmail(event.target.value)} />
        <button className="btn" disabled={busy}>{t(busy ? "Please wait…" : "Send reset link")}</button>
        {message && <p className="notice" role="status">{t(message)}</p>}
        <p className="center"><Link to="/signin">{t("Back to sign in")}</Link></p>
      </form>
    </div>
  );
}

export function ResetPassword() {
  const { t } = useLang();
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const password = String(data.get("password") ?? "");
    if (password !== data.get("confirm")) {
      setMessage("Passwords don’t match.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      await request("/api/auth/password-reset/confirm", { token, password });
      setDone(true);
    } catch (error) {
      setMessage((error as { status?: number }).status === 400
        ? "This reset link is invalid or has expired."
        : (error as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="screen auth">
      <div className="auth-head">
        <Link className="round" to="/signin" aria-label="Back"><Icon name="back-dark" /></Link>
        <h1>{t("Reset your password")}</h1>
        <p className="muted">{t("Choose a new password for your account.")}</p>
        <span className="auth-art"><img src="/figma/room.webp" alt="" /></span>
      </div>
      <div className="stack auth-form">
        {done ? (
          <>
            <h2 className="center">{t("Password updated")}</h2>
            <p className="notice" role="status">{t("You can now sign in with your new password.")}</p>
            <Link className="btn" to="/signin">{t("Sign in")}</Link>
          </>
        ) : token ? (
          <form className="stack" onSubmit={submit}>
            <PasswordInput label={t("New password")} name="password" minLength={8} maxLength={128}
              autoComplete="new-password" placeholder={t("Create a password")} />
            <PasswordInput label={t("Confirm password")} name="confirm" minLength={8} maxLength={128}
              autoComplete="new-password" placeholder={t("Re-enter your password")} />
            <button className="btn" disabled={busy}>{t(busy ? "Please wait…" : "Save new password")}</button>
            {message && <p className="notice" role="alert">{t(message)}</p>}
          </form>
        ) : (
          <>
            <p className="notice" role="alert">{t("This reset link is invalid or has expired.")}</p>
            <Link className="btn" to="/forgot-password">{t("Request another reset link")}</Link>
          </>
        )}
      </div>
    </div>
  );
}
