import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export interface User { id: number; name: string; email: string; role: "USER" | "ADMIN"; agent: "PENDING" | "PENDING_REAPPROVAL" | "APPROVED" | null; profilePhoto: string | null; googleLinked: boolean }

const KEY = "sharmal.token";

// "Remember me" keeps the session in localStorage; otherwise it ends with the tab.
const token = {
  get() {
    try { return sessionStorage.getItem(KEY) ?? localStorage.getItem(KEY); } catch { return null; }
  },
  set(value: string, remember: boolean) {
    try { (remember ? localStorage : sessionStorage).setItem(KEY, value); } catch { /* ignore */ }
  },
  clear() {
    try { sessionStorage.removeItem(KEY); localStorage.removeItem(KEY); } catch { /* ignore */ }
  },
};

const call = (path: string, body?: object, method?: string) => request(`/api/auth/${path}`, body, method);

export function authorizationHeaders(): Record<string, string> {
  const saved = token.get();
  return saved ? { Authorization: `Bearer ${saved}` } : {};
}

// An API request carrying the signed-in user's token.
export async function request(url: string, body?: object, method = body ? "POST" : "GET") {
  const saved = token.get();
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: {
        ...(body && { "Content-Type": "application/json" }),
        ...(saved && { Authorization: `Bearer ${saved}` }),
      },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw new Error("Can’t reach the server. Try again.");
  }
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 400) throw new Error("Check your details and try again.");
    throw Object.assign(new Error(json?.message ?? "Something went wrong. Try again."), { status: res.status });
  }
  return json.data;
}

// Load every page from a capped or paginated list endpoint.
export async function requestAll<T>(url: string): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; page <= 200; page++) {
    const saved = token.get();
    const sep = url.includes("?") ? "&" : "?";
    let res: Response;
    try {
      res = await fetch(`${url}${sep}page=${page}&limit=50`, {
        headers: saved ? { Authorization: `Bearer ${saved}` } : undefined,
        signal: AbortSignal.timeout(10000),
      });
    } catch {
      throw new Error("Can’t reach the server. Try again.");
    }
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      throw Object.assign(new Error(json?.message ?? "Something went wrong. Try again."), { status: res.status });
    }
    items.push(...((json?.data ?? []) as T[]));
    if (!json?.pagination?.hasMore) break;
  }
  return items;
}

export async function requestPage<T>(url: string, page: number, limit = 24): Promise<{ data: T[]; pagination: { hasMore: boolean } }> {
  const sep = url.includes("?") ? "&" : "?";
  const response = await fetch(`${url}${sep}page=${page}&limit=${limit}`, {
    headers: authorizationHeaders(), signal: AbortSignal.timeout(10000),
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body.message ?? "Could not load this page.");
  return body;
}

interface Auth {
  user: User | null;
  /** True while a saved session is still being checked. */
  checking: boolean;
  signIn(email: string, password: string, remember: boolean): Promise<void>;
  signUp(name: string, email: string, password: string, agentPhone?: string): Promise<void>;
  signInWithGoogle(credential: string): Promise<void>;
  linkGoogleAccount(credential: string): Promise<void>;
  updateProfilePhoto(photo: string | null): Promise<void>;
  signOut(): Promise<void>;
}

const AuthContext = createContext<Auth>(null!);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(() => Boolean(token.get()));

  useEffect(() => {
    if (!token.get()) return;
    call("me").then(setUser)
      .catch((e) => { if (e.status === 401) token.clear(); })
      .finally(() => setChecking(false));
  }, []);

  const start = (session: { token: string; user: User }, remember: boolean) => {
    token.clear();
    token.set(session.token, remember);
    setUser(session.user);
  };

  const value: Auth = {
    user,
    checking,
    async signIn(email, password, remember) { start(await call("login", { email, password }), remember); },
    async signUp(name, email, password, agentPhone) { start(await call("register", { name, email, password, agentPhone }), true); },
    async signInWithGoogle(credential) { start(await call("google", { credential }), true); },
    async linkGoogleAccount(credential) { setUser(await call("google/link", { credential })); },
    async updateProfilePhoto(photo) { setUser(await call("me/photo", { profilePhoto: photo }, "PUT")); },
    async signOut() {
      await call("logout", undefined, "POST").catch(() => {});
      token.clear();
      setUser(null);
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
