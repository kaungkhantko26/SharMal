import { Request, Response, Router } from "express";
import { z } from "zod";
import { limitByAddress, limitSignIn } from "../middlewares/rate-limit.middleware";
import { logEvent } from "../services/event.service";
import * as auth from "../services/auth.service";
import { EmailDeliveryError } from "../services/email.service";
import { GoogleVerificationUnavailableError, googleClientId, verifyGoogleToken } from "../services/google.service";
import { loginSchema, registerSchema } from "../validators/auth.validator";

const router = Router();

const bearer = (req: Request) => req.headers.authorization?.replace(/^Bearer /, "") ?? "";
const profilePhotoSchema = z.object({
  profilePhoto: z.string()
    .max(100_000)
    .regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/)
    .nullable(),
});
const resetRequestSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
});
const resetPasswordSchema = z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/),
  password: z.string().min(8).max(128),
});

async function verifiedGoogleProfile(credential: unknown, req: Request, res: Response) {
  if (typeof credential !== "string" || credential.length >= 5000) return null;
  try {
    return await verifyGoogleToken(credential);
  } catch (error) {
    if (!(error instanceof GoogleVerificationUnavailableError)) throw error;
    await logEvent("SERVER_ERROR", req, "Google ID token verification is temporarily unavailable");
    res.status(503).json({ success: false, message: "Google sign-in is temporarily unavailable. Try again." });
    return undefined;
  }
}

router.post("/register", limitSignIn, async (req, res) => {
  const { name, email, password, agentPhone } = registerSchema.parse(req.body);
  const session = await auth.register(name, email, password, agentPhone);
  if (!session) {
    res.status(409).json({ success: false, message: "That email is already registered." });
    return;
  }
  await logEvent("SIGNUP", req, agentPhone ? `${email} (agent, waiting for approval)` : email);
  res.status(201).json({ success: true, data: session });
});

router.post("/login", limitSignIn, async (req, res) => {
  const { email, password } = loginSchema.parse(req.body);
  const session = await auth.login(email, password);
  if (!session) {
    await logEvent("LOGIN_FAILED", req, `Wrong password or unknown account: ${email}`);
    res.status(401).json({ success: false, message: "Wrong email or password." });
    return;
  }
  await logEvent("LOGIN_OK", req, email);
  res.status(200).json({ success: true, data: session });
});

// The site only shows the Google button when a client ID is configured.
router.get("/google", (req, res) => {
  res.status(200).json({ success: true, data: { clientId: googleClientId() } });
});

router.post("/google", (req, res, next) => {
  res.locals.errorContext = "Google sign-in rate limiter";
  next();
}, limitByAddress, async (req, res) => {
  res.locals.errorContext = "Google ID token verification";
  const profile = await verifiedGoogleProfile(req.body?.credential, req, res);
  if (profile === undefined) return;
  if (!profile) {
    await logEvent("LOGIN_FAILED", req, "Google sign-in was rejected");
    res.status(401).json({ success: false, message: "Google sign-in didn’t work. Try again." });
    return;
  }
  res.locals.errorContext = "Google account lookup, creation, or session creation";
  const result = await auth.loginWithGoogle(profile);
  if (result.kind === "link-required") {
    res.status(409).json({
      success: false,
      message: "This email already has a Shar Mal account. Sign in with your password, then link Google from your profile.",
    });
    return;
  }
  const { created, session } = result;
  res.locals.errorContext = "Google sign-in event logging";
  await logEvent(created ? "SIGNUP" : "LOGIN_OK", req, `${profile.email} (Google)`);
  res.status(200).json({ success: true, data: session });
});

router.post("/google/link", limitByAddress, async (req, res) => {
  const user = await auth.getUser(bearer(req));
  if (!user) {
    res.status(401).json({ success: false, message: "Sign in first to link Google." });
    return;
  }

  const profile = await verifiedGoogleProfile(req.body?.credential, req, res);
  if (profile === undefined) return;
  if (!profile) {
    await logEvent("LOGIN_FAILED", req, "Google account linking was rejected");
    res.status(401).json({ success: false, message: "Google sign-in didn’t work. Try again." });
    return;
  }

  const linked = await auth.linkGoogleAccount(user.id, profile);
  if (linked.kind !== "linked") {
    const message = linked.kind === "email-mismatch"
      ? "Use a Google account with the same email address as your Shar Mal account."
      : linked.kind === "already-linked"
        ? "That Google account is already linked to another Shar Mal account, or this account already has a Google login."
        : "Account not found.";
    res.status(linked.kind === "account-not-found" ? 404 : 409).json({ success: false, message });
    return;
  }

  await logEvent("LOGIN_OK", req, `${user.email} (Google linked)`);
  res.status(200).json({ success: true, data: linked.user });
});

router.get("/me", async (req, res) => {
  const user = await auth.getUserProfile(bearer(req));
  if (!user) {
    res.status(401).json({ success: false, message: "Not signed in." });
    return;
  }
  res.status(200).json({ success: true, data: user });
});

router.put("/me/photo", async (req, res) => {
  const user = await auth.getUser(bearer(req));
  if (!user) {
    res.status(401).json({ success: false, message: "Sign in first." });
    return;
  }
  const { profilePhoto } = profilePhotoSchema.parse(req.body);
  const updated = await auth.updateProfilePhoto(user.id, profilePhoto);
  if (!updated) {
    res.status(404).json({ success: false, message: "Account not found." });
    return;
  }
  res.status(200).json({ success: true, data: updated });
});

router.post("/logout", async (req, res) => {
  await auth.logout(bearer(req));
  res.status(200).json({ success: true });
});

router.post("/password-reset", limitSignIn, async (req, res) => {
  const { email } = resetRequestSchema.parse(req.body);
  try {
    await auth.requestPasswordReset(email);
  } catch (error) {
    if (!(error instanceof EmailDeliveryError)) throw error;
    // Keep responses identical for existing and unknown accounts to prevent enumeration.
    console.error("Password-reset email delivery failed", error.message);
  }
  res.status(200).json({
    success: true,
    data: { message: "If an account exists for that email, a reset link has been sent." },
  });
});

router.post("/password-reset/confirm", limitByAddress, async (req, res) => {
  const { token, password } = resetPasswordSchema.parse(req.body);
  const reset = await auth.resetPassword(token, password);
  if (!reset) {
    res.status(400).json({ success: false, message: "This reset link is invalid or has expired." });
    return;
  }
  res.status(200).json({ success: true });
});

export default router;
