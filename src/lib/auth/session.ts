import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";

const cookieName = "python_classroom_session";
const sessionSecret = process.env.SESSION_SECRET;

function key() {
  if (!sessionSecret || sessionSecret.length < 32) {
    throw new Error("SESSION_SECRET must be at least 32 characters long.");
  }
  return new TextEncoder().encode(sessionSecret);
}

export type SessionUser = { id: string; username: string; displayName: string; role: "admin" | "teacher" | "student" };

export async function createSession(user: SessionUser) {
  const token = await new SignJWT(user)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .setIssuer("python-classroom")
    .sign(key());
  (await cookies()).set(cookieName, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
}

export async function getSession(): Promise<SessionUser | null> {
  const token = (await cookies()).get(cookieName)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { issuer: "python-classroom" });
    if (typeof payload.id !== "string" || typeof payload.username !== "string" || typeof payload.displayName !== "string") return null;
    if (!["admin", "teacher", "student"].includes(String(payload.role))) return null;
    return payload as unknown as SessionUser;
  } catch {
    return null;
  }
}

export async function destroySession() {
  (await cookies()).delete(cookieName);
}
