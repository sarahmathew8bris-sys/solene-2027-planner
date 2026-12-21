const express = require("express");
const bcrypt = require("bcryptjs");
const { rateLimit } = require("express-rate-limit");
const prisma = require("../db");
const {
  sanitizeUser,
  createSession,
  destroySession,
  requireAuth,
  requireCsrf
} = require("../middleware/auth");

const router = express.Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.AUTH_RATE_LIMIT_MAX) || 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many authentication attempts. Please pause and try again shortly." }
});

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

router.post("/register", authLimiter, requireCsrf, async (req, res, next) => {
  try {
    const name = String(req.body?.name || "").trim();
    const email = normalizeEmail(req.body?.email);
    const password = String(req.body?.password || "");
    const confirmPassword = String(req.body?.confirmPassword || "");

    if (!name || name.length > 80) {
      return res.status(400).json({ error: "Please enter your name (1–80 characters)." });
    }
    if (!email || !EMAIL_RE.test(email) || email.length > 254) {
      return res.status(400).json({ error: "Please enter a valid email address." });
    }
    if (password.length < 8 || password.length > 128) {
      return res.status(400).json({ error: "Password must be between 8 and 128 characters." });
    }
    if (password !== confirmPassword) {
      return res.status(400).json({ error: "Passwords do not match." });
    }

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return res.status(409).json({ error: "An account with this email already exists." });
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name,
          email,
          passwordHash
        }
      });

      const now = new Date();
      const activeDay = now.toISOString().slice(0, 10);
      const dayOfWeek = now.getUTCDay();
      const diffToMon = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
      const mon = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + diffToMon));
      const weekStart = mon.toISOString().slice(0, 10);

      const preferences = await tx.userPreference.create({
        data: {
          userId: user.id,
          userName: name,
          activeDay,
          weekStart
        }
      });

      return { user, preferences };
    });

    await createSession(res, created.user.id);

    return res.status(201).json({
      user: sanitizeUser(created.user),
      preferences: created.preferences
    });
  } catch (err) {
    if (err && err.code === "P2002") {
      return res.status(409).json({ error: "An account with this email already exists." });
    }
    return next(err);
  }
});

router.post("/login", authLimiter, requireCsrf, async (req, res, next) => {
  try {
    const email = normalizeEmail(req.body?.email);
    const password = String(req.body?.password || "");

    if (!email || !password) {
      return res.status(400).json({ error: "Please enter both email and password." });
    }

    const user = await prisma.user.findUnique({
      where: { email },
      include: { preferences: true }
    });

    const valid = user ? await bcrypt.compare(password, user.passwordHash) : false;
    if (!user || !valid) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    await createSession(res, user.id);

    return res.json({
      user: sanitizeUser(user),
      preferences: user.preferences || null
    });
  } catch (err) {
    return next(err);
  }
});

router.post("/logout", requireCsrf, async (req, res, next) => {
  try {
    await destroySession(req, res);
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

router.get("/me", requireAuth, (req, res) => {
  res.json({
    user: req.user,
    preferences: req.preferences
  });
});

module.exports = router;
