const crypto = require("crypto");
const prisma = require("../db");

const SESSION_COOKIE = "lifesync_session";
const CSRF_COOKIE = "lifesync_csrf";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const DEV_SESSION_SECRET_FALLBACK = "lifesync-dev-session-secret-change-in-prod";

function isProd() {
  return process.env.NODE_ENV === "production";
}

function validateProductionConfig() {
  if (!isProd()) return;
  const secret = String(process.env.SESSION_SECRET || "").trim();
  if (!secret || secret === DEV_SESSION_SECRET_FALLBACK || secret.length < 16) {
    throw new Error("Fatal: SESSION_SECRET must be set to a strong non-default value (min 16 chars) when NODE_ENV=production.");
  }
}

function getSessionSecret() {
  validateProductionConfig();
  return process.env.SESSION_SECRET || DEV_SESSION_SECRET_FALLBACK;
}

function hashToken(rawToken) {
  return crypto
    .createHmac("sha256", getSessionSecret())
    .update(String(rawToken))
    .digest("hex");
}

function getCookieOptions(httpOnly = true) {
  return {
    httpOnly,
    sameSite: "lax",
    secure: isProd(),
    path: "/",
    maxAge: SESSION_TTL_MS
  };
}

function sanitizeUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    createdAt: user.createdAt
  };
}

function ensureCsrfCookie(req, res, next) {
  if (!req.cookies || !req.cookies[CSRF_COOKIE]) {
    const token = crypto.randomBytes(24).toString("hex");
    res.cookie(CSRF_COOKIE, token, getCookieOptions(false));
    if (req.cookies) req.cookies[CSRF_COOKIE] = token;
  }
  next();
}

function requireCsrf(req, res, next) {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return next();
  }

  const origin = req.get("origin");
  const host = req.get("host");
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost !== host) {
        return res.status(403).json({ error: "Invalid request origin." });
      }
    } catch {
      return res.status(403).json({ error: "Invalid request origin." });
    }
  }

  const cookieToken = req.cookies?.[CSRF_COOKIE];
  const headerToken = req.get("x-csrf-token");
  if (!cookieToken || !headerToken) {
    return res.status(403).json({ error: "CSRF token missing." });
  }

  const a = Buffer.from(String(cookieToken));
  const b = Buffer.from(String(headerToken));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(403).json({ error: "CSRF token invalid." });
  }

  return next();
}

async function createSession(res, userId) {
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await prisma.session.create({
    data: {
      userId,
      tokenHash,
      expiresAt
    }
  });

  res.cookie(SESSION_COOKIE, rawToken, getCookieOptions(true));
  const csrfToken = crypto.randomBytes(24).toString("hex");
  res.cookie(CSRF_COOKIE, csrfToken, getCookieOptions(false));
}

async function destroySession(req, res) {
  const rawToken = req.cookies?.[SESSION_COOKIE];
  if (rawToken) {
    const tokenHash = hashToken(rawToken);
    await prisma.session.deleteMany({ where: { tokenHash } });
  }
  res.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProd(),
    path: "/"
  });
}

async function requireAuth(req, res, next) {
  try {
    const rawToken = req.cookies?.[SESSION_COOKIE];
    if (!rawToken) {
      return res.status(401).json({ error: "Authentication required." });
    }

    const tokenHash = hashToken(rawToken);
    const session = await prisma.withReadRetry(
      () =>
        prisma.session.findUnique({
          where: { tokenHash },
          include: {
            user: {
              include: { preferences: true }
            }
          }
        }),
      { label: "auth.sessionLookup" }
    );

    if (!session) {
      res.clearCookie(SESSION_COOKIE, {
        httpOnly: true,
        sameSite: "lax",
        secure: isProd(),
        path: "/"
      });
      return res.status(401).json({ error: "Authentication required." });
    }

    if (session.expiresAt <= new Date()) {
      await prisma.session.deleteMany({ where: { id: session.id } });
      res.clearCookie(SESSION_COOKIE, {
        httpOnly: true,
        sameSite: "lax",
        secure: isProd(),
        path: "/"
      });
      return res.status(401).json({ error: "Session expired. Please sign in again." });
    }

    req.user = sanitizeUser(session.user);
    req.preferences = session.user.preferences || null;
    req.sessionId = session.id;
    return next();
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  SESSION_COOKIE,
  CSRF_COOKIE,
  SESSION_TTL_MS,
  DEV_SESSION_SECRET_FALLBACK,
  validateProductionConfig,
  sanitizeUser,
  ensureCsrfCookie,
  requireCsrf,
  createSession,
  destroySession,
  requireAuth
};
