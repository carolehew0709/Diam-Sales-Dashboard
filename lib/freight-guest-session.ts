import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { ApiError } from "./auth";
import type { FreightAssignment } from "./freight-quote";

const cookieName = "diam_freight_guest";
const maxSession = 8 * 60 * 60;
const cookieOptions = {
  path: "/api/freight/guest/",
  httpOnly: true,
  sameSite: "strict",
  secure: process.env.NODE_ENV === "production",
} as const;

function guestSignature(body: string) {
  const secret = process.env.DIAM_SESSION_SECRET;
  if (!secret || secret.length < 32)
    throw new ApiError(503, "freight.unavailable");
  return createHmac("sha256", secret)
    .update("diam.freight.guest.v1:")
    .update(body)
    .digest();
}

export async function startFreightGuestSession(
  assignment: FreightAssignment,
  attempt?: string,
) {
  const until = Math.min(
    Date.parse(assignment.inviteExpiresAt),
    Date.now() + maxSession * 1000,
  );
  const body = Buffer.from(
    JSON.stringify({
      id: assignment.id,
      hash: assignment.inviteHash,
      until,
      attempt,
    }),
  ).toString("base64url");
  const jar = await cookies();
  jar.set(cookieName, body + "." + guestSignature(body).toString("base64url"), {
    ...cookieOptions,
    maxAge: Math.max(0, Math.floor((until - Date.now()) / 1000)),
  });
}

export async function freightGuestCredential(expectedAttempt?: string | null) {
  const [body, supplied] = (
    (await cookies()).get(cookieName)?.value ?? ""
  ).split(".");
  if (!body || !supplied || body.length > 600)
    throw new ApiError(401, "freight.guestSignIn");
  const actual = Buffer.from(supplied, "base64url");
  const expected = guestSignature(body);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
    throw new ApiError(401, "freight.guestSignIn");
  try {
    const { id, hash, until, attempt } = JSON.parse(
      Buffer.from(body, "base64url").toString(),
    );
    if (
      typeof id === "string" &&
      typeof hash === "string" &&
      (!expectedAttempt || expectedAttempt === attempt) &&
      Number.isFinite(until) &&
      until > Date.now()
    )
      return { id, hash };
  } catch {
    // A malformed or expired guest session is treated as signed out.
  }
  throw new ApiError(401, "freight.guestSignIn");
}

export async function endFreightGuestSession() {
  (await cookies()).set(cookieName, "", { ...cookieOptions, maxAge: 0 });
}
