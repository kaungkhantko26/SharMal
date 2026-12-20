import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { Prisma, type User } from "@prisma/client";
import prisma from "../config/prisma";
import { sendPasswordResetEmail } from "./email.service";
import type { GoogleProfile } from "./google.service";
import { isLocalDemoMode } from "./local-demo.service";

const SESSION_DAYS = 30;
const PASSWORD_RESET_MINUTES = 30;
type PublicUserFields = Pick<User, "id" | "name" | "email" | "role" | "agentPhone" | "agentApproved" | "profilePhoto" | "googleId"> & {
  previousAgentPhone?: string | null;
  previousAgentPhoto?: string | null;
};
type SessionUserFields = Omit<PublicUserFields, "profilePhoto"> & {
  profilePhoto?: string | null;
};

// Authenticated requests only need identity and role. Photo columns stay unloaded
// unless the caller is returning the signed-in profile.
const sessionUserSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  agentPhone: true,
  agentApproved: true,
  googleId: true,
  previousAgentPhone: true,
} as const;

const profileUserSelect = {
  ...sessionUserSelect,
  profilePhoto: true,
  previousAgentPhoto: true,
} as const;
type DemoUser = PublicUserFields & { passwordHash: string };
type DemoSession = { userId: number; expiresAt: Date };
type DemoPasswordReset = { userId: number; expiresAt: Date };
const demoUsers = new Map<string, DemoUser>();
const demoSessions = new Map<string, DemoSession>();
const demoPasswordResets = new Map<string, DemoPasswordReset>();
let nextDemoUserId = 1;

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password, salt, 64, (error, key) => (error ? reject(error) : resolve(key)))
  );
}

async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return `${salt.toString("hex")}:${key.toString("hex")}`;
}

async function verifyPassword(password: string, stored: string) {
  const [salt, key] = stored.split(":");
  if (!key) return false; // accounts with no password, such as demo posts
  const actual = await derive(password, Buffer.from(salt, "hex"));
  return timingSafeEqual(actual, Buffer.from(key, "hex"));
}

// Only a hash of each session token is stored.
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

const toPublicUser = (user: SessionUserFields) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  role: user.role,
  agent: !user.agentPhone
    ? null
    : user.agentApproved
      ? "APPROVED"
      : user.previousAgentPhone || user.previousAgentPhoto
        ? "PENDING_REAPPROVAL"
        : "PENDING",
  profilePhoto: user.profilePhoto ?? null,
  googleLinked: Boolean(user.googleId),
});

async function createSession(user: PublicUserFields) {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  if (isLocalDemoMode()) {
    demoSessions.set(hashToken(token), { userId: user.id, expiresAt });
    return { token, user: toPublicUser(user) };
  }
  await prisma.session.create({
    data: { tokenHash: hashToken(token), userId: user.id, expiresAt },
  });
  return { token, user: toPublicUser(user) };
}

const isUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

type GoogleSignInResult =
  | { kind: "signed-in"; session: Awaited<ReturnType<typeof createSession>>; created: boolean }
  | { kind: "link-required" };

type GoogleLinkResult =
  | { kind: "linked"; user: ReturnType<typeof toPublicUser> }
  | { kind: "email-mismatch" | "already-linked" | "account-not-found" };

// Returns null when the email is already registered.
export async function register(name: string, email: string, password: string, agentPhone?: string) {
  if (isLocalDemoMode()) {
    if (demoUsers.has(email)) return null;
    const user: DemoUser = {
      id: nextDemoUserId++,
      name,
      email,
      passwordHash: await hashPassword(password),
      role: "USER",
      agentPhone: agentPhone ?? null,
      agentApproved: false,
      profilePhoto: null,
      googleId: null,
    };
    demoUsers.set(email, user);
    return createSession(user);
  }

  try {
    const user = await prisma.user.create({
      data: { name, email, passwordHash: await hashPassword(password), agentPhone },
    });
    return createSession(user);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return null;
    }
    throw error;
  }
}

export async function login(email: string, password: string) {
  if (isLocalDemoMode()) {
    const user = demoUsers.get(email);
    if (!user || !(await verifyPassword(password, user.passwordHash))) return null;
    return createSession(user);
  }

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    // Spend the same time as a real check, so response time doesn't reveal accounts.
    await hashPassword(password);
    return null;
  }
  return (await verifyPassword(password, user.passwordHash)) ? createSession(user) : null;
}

// Sign in with a verified Google identity. Password accounts must be linked while signed in.
export async function loginWithGoogle(profile: GoogleProfile): Promise<GoogleSignInResult> {
  if (isLocalDemoMode()) {
    let user = [...demoUsers.values()].find((candidate) => candidate.googleId === profile.sub);
    if (user) return { kind: "signed-in", session: await createSession(user), created: false };

    user = demoUsers.get(profile.email);
    if (user) {
      if (user.passwordHash !== "google" || user.googleId) return { kind: "link-required" };
      user.googleId = profile.sub;
      return { kind: "signed-in", session: await createSession(user), created: false };
    }

    const newUser: DemoUser = {
      id: nextDemoUserId++,
      name: profile.name,
      email: profile.email,
      passwordHash: randomBytes(32).toString("hex"),
      role: "USER",
      agentPhone: null,
      agentApproved: false,
      profilePhoto: null,
      googleId: profile.sub,
    };
    demoUsers.set(profile.email, newUser);
    return { kind: "signed-in", session: await createSession(newUser), created: true };
  }

  const identity = await prisma.user.findUnique({ where: { googleId: profile.sub } });
  if (identity) return { kind: "signed-in", session: await createSession(identity), created: false };

  const existing = await prisma.user.findUnique({ where: { email: profile.email } });
  if (existing) {
    // Accounts created by the previous Google-only flow have no usable password.
    if (existing.passwordHash !== "google" || existing.googleId) return { kind: "link-required" };
    try {
      const linked = await prisma.user.update({
        where: { id: existing.id },
        data: { googleId: profile.sub },
      });
      return { kind: "signed-in", session: await createSession(linked), created: false };
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const linkedIdentity = await prisma.user.findUnique({ where: { googleId: profile.sub } });
      if (linkedIdentity) return { kind: "signed-in", session: await createSession(linkedIdentity), created: false };
      return { kind: "link-required" };
    }
  }

  try {
    const user = await prisma.user.create({
      data: {
        name: profile.name,
        email: profile.email,
        passwordHash: randomBytes(32).toString("hex"),
        googleId: profile.sub,
      },
    });
    return { kind: "signed-in", session: await createSession(user), created: true };
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const linkedIdentity = await prisma.user.findUnique({ where: { googleId: profile.sub } });
    if (linkedIdentity) return { kind: "signed-in", session: await createSession(linkedIdentity), created: false };
    const account = await prisma.user.findUnique({ where: { email: profile.email } });
    if (account) return { kind: "link-required" };
    throw error;
  }
}

export async function linkGoogleAccount(userId: number, profile: GoogleProfile): Promise<GoogleLinkResult> {
  if (isLocalDemoMode()) {
    const user = [...demoUsers.values()].find((candidate) => candidate.id === userId);
    if (!user) return { kind: "account-not-found" };
    if (user.googleId === profile.sub) return { kind: "linked", user: toPublicUser(user) };
    if (user.googleId) return { kind: "already-linked" };
    if (user.email !== profile.email) return { kind: "email-mismatch" };
    const linkedToAnother = [...demoUsers.values()].some((candidate) => candidate.googleId === profile.sub);
    if (linkedToAnother) return { kind: "already-linked" };
    user.googleId = profile.sub;
    return { kind: "linked", user: toPublicUser(user) };
  }

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return { kind: "account-not-found" };
  if (user.googleId === profile.sub) return { kind: "linked", user: toPublicUser(user) };
  if (user.googleId) return { kind: "already-linked" };
  if (user.email !== profile.email) return { kind: "email-mismatch" };

  try {
    const linked = await prisma.user.update({
      where: { id: userId },
      data: { googleId: profile.sub },
    });
    return { kind: "linked", user: toPublicUser(linked) };
  } catch (error) {
    if (isUniqueViolation(error)) return { kind: "already-linked" };
    throw error;
  }
}

async function lookupSessionUser(token: string, includePhotos: boolean) {
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  if (isLocalDemoMode()) {
    const session = demoSessions.get(hashToken(token));
    if (!session || session.expiresAt < new Date()) return null;
    const user = [...demoUsers.values()].find((candidate) => candidate.id === session.userId);
    return user ? toPublicUser(user) : null;
  }

  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    select: {
      expiresAt: true,
      user: { select: includePhotos ? profileUserSelect : sessionUserSelect },
    },
  });
  if (!session || session.expiresAt < new Date()) return null;
  return toPublicUser(session.user);
}

export async function getUser(token: string) {
  return lookupSessionUser(token, false);
}

export async function getUserProfile(token: string) {
  return lookupSessionUser(token, true);
}

export async function logout(token: string) {
  if (isLocalDemoMode()) {
    demoSessions.delete(hashToken(token));
    return;
  }
  await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
}

export async function updateProfilePhoto(id: number, profilePhoto: string | null) {
  if (isLocalDemoMode()) {
    const user = [...demoUsers.values()].find((candidate) => candidate.id === id);
    if (!user) return null;
    user.profilePhoto = profilePhoto;
    return toPublicUser(user);
  }

  const user = await prisma.user.update({
    where: { id },
    data: { profilePhoto },
  });
  return toPublicUser(user);
}

export async function requestPasswordReset(email: string) {
  const user = isLocalDemoMode()
    ? demoUsers.get(email)
    : await prisma.user.findUnique({ where: { email }, select: { id: true, email: true } });
  if (!user) return;

  const token = randomBytes(32).toString("hex");
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + PASSWORD_RESET_MINUTES * 60 * 1000);

  if (isLocalDemoMode()) {
    for (const [existingHash, reset] of demoPasswordResets) {
      if (reset.userId === user.id) demoPasswordResets.delete(existingHash);
    }
    demoPasswordResets.set(tokenHash, { userId: user.id, expiresAt });
  } else {
    await prisma.$transaction([
      prisma.passwordResetToken.deleteMany({ where: { userId: user.id } }),
      prisma.passwordResetToken.create({
        data: { tokenHash, userId: user.id, expiresAt },
      }),
    ]);
  }

  try {
    await sendPasswordResetEmail(user.email, token);
  } catch (error) {
    if (isLocalDemoMode()) {
      demoPasswordResets.delete(tokenHash);
    } else {
      await prisma.passwordResetToken.deleteMany({ where: { tokenHash } });
    }
    throw error;
  }
}

export async function resetPassword(token: string, password: string) {
  const tokenHash = hashToken(token);
  const passwordHash = await hashPassword(password);
  const now = new Date();

  if (isLocalDemoMode()) {
    const reset = demoPasswordResets.get(tokenHash);
    if (!reset || reset.expiresAt <= now) return false;
    const user = [...demoUsers.values()].find((candidate) => candidate.id === reset.userId);
    demoPasswordResets.delete(tokenHash);
    if (!user) return false;

    user.passwordHash = passwordHash;
    for (const [sessionHash, session] of demoSessions) {
      if (session.userId === user.id) demoSessions.delete(sessionHash);
    }
    for (const [resetHash, otherReset] of demoPasswordResets) {
      if (otherReset.userId === user.id) demoPasswordResets.delete(resetHash);
    }
    return true;
  }

  return prisma.$transaction(async (transaction) => {
    const reset = await transaction.passwordResetToken.findUnique({ where: { tokenHash } });
    if (!reset || reset.expiresAt <= now) return false;
    const consumed = await transaction.passwordResetToken.deleteMany({
      where: { tokenHash, expiresAt: { gt: now } },
    });
    if (consumed.count !== 1) return false;

    await transaction.user.update({ where: { id: reset.userId }, data: { passwordHash } });
    await transaction.session.deleteMany({ where: { userId: reset.userId } });
    await transaction.passwordResetToken.deleteMany({ where: { userId: reset.userId } });
    return true;
  });
}
