import { GoogleButton } from "./GoogleButton";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { request, useAuth } from "../auth";
import { shrinkPhoto } from "../image";
import { useLang } from "../i18n";
import { Avatar, Icon, Row, Screen } from "../ui";

export function Profile() {
  const { t } = useLang();
  const { user, signOut, updateProfilePhoto, linkGoogleAccount } = useAuth();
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

  return (
    <Screen title="Profile">
      <section className={`hero guest-hero profile-hero${user?.profilePhoto ? " has-profile-photo" : ""}`}>
        {user ? <Avatar id={user.id} photo={user.profilePhoto} /> : <Icon name="user" />}
        <h2>{user ? user.name : t("Guest profile")}</h2>
        <p className="muted">{user ? user.email : "Sign in or create an account. You can keep browsing as a guest."}</p>
        {user ? (
          <>
            <div className="profile-photo-pick">
              <label className="btn outline">
                {photoBusy ? "Saving…" : user.profilePhoto ? "Change photo" : "Upload photo"}
                <input
                  type="file"
                  accept="image/*"
                  className="visually-hidden"
                  disabled={photoBusy}
                  onChange={(event) => {
                    const file = event.currentTarget.files?.[0];
                    event.currentTarget.value = "";
                    void selectPhoto(file);
                  }}
                />
              </label>
              {user.profilePhoto && (
                <button type="button" className="btn outline" disabled={photoBusy} onClick={removePhoto}>Remove</button>
              )}
            </div>
            {photoError && <p className="notice" role="alert">{photoError}</p>}
            <button className="btn outline" onClick={() => setConfirmSignOut(true)}>{t("Sign out")}</button>
          </>
        ) : (
          <div className="split">
            <Link className="btn" to="/signin">{t("Sign in")}</Link>
            <Link className="btn outline" to="/signup">{t("Sign up")}</Link>
          </div>
        )}
      </section>
      {user && (
        <section className="card google-link">
          <h2>{t(user.googleLinked ? "Google account connected" : "Connect Google")}</h2>
          {user.googleLinked ? (
            <p className="muted">{t("Your Google account is linked to this Shar Mal account.")}</p>
          ) : (
            <>
              <p className="muted">{t("Link a Google account with the same email address. Your password and account role will stay unchanged.")}</p>
              <GoogleButton
                onCredential={linkGoogleAccount}
                onDone={() => setGoogleMessage("Google account linked.")}
                onError={setGoogleMessage}
                showSeparator={false}
                buttonText="continue_with"
              />
            </>
          )}
          {googleMessage && <p className="notice" role="status">{t(googleMessage)}</p>}
        </section>
      )}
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
      <div className="card list"><Row to="/language" icon="document" title={t("Language")} sub="English / Burmese" /></div>
      {user && (
        <div className="card list">
          {user.agent
            ? <Row to={`/agents/${user.id}`} icon="user" title="My agent profile" sub={t(user.agent === "APPROVED" ? "Approved agent" : user.agent === "PENDING_REAPPROVAL" ? "Pending reapproval" : "Waiting for approval")} />
            : <Row to="/agent-register" icon="user" title="Become an agent" sub="Create your agent profile" />}
        </div>
      )}
      {user?.role === "ADMIN" && (
        <div className="card list"><Row to="/admin" icon="info" title="Admin dashboard" sub="Security and activity logs" /></div>
      )}
      <h2>About and support</h2>
      <div className="card list">
        <Row to="/help" icon="info" title="Help center" sub="Answers and shortcuts" />
        <Row to="/about" icon="info" title="About Shar Mal" sub="Project and coverage" />
        <Row to="/support" icon="phone" title="Contact Shar Mal" sub="Support and listing feedback" />
        <Row to="/privacy" icon="document" title="Privacy policy" sub="Information and privacy" />
      </div>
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
