const express = require("express");
const prisma = require("../db");
const { requireAuth, requireCsrf } = require("../middleware/auth");

const router = express.Router();

router.use(requireAuth);

router.get("/preferences", async (req, res, next) => {
  try {
    const preferences = await prisma.userPreference.findUnique({
      where: { userId: req.user.id }
    });
    return res.json({ preferences });
  } catch (err) {
    return next(err);
  }
});

router.patch("/preferences", requireCsrf, async (req, res, next) => {
  try {
    const allowed = {};
    if (typeof req.body?.userName === "string") {
      const val = req.body.userName.trim().slice(0, 80);
      if (val) allowed.userName = val;
    }
    if (typeof req.body?.waterGoal === "number" && req.body.waterGoal >= 1 && req.body.waterGoal <= 24) {
      allowed.waterGoal = Math.round(req.body.waterGoal);
    }
    if (typeof req.body?.readingGoal2027 === "number" && req.body.readingGoal2027 >= 1 && req.body.readingGoal2027 <= 500) {
      allowed.readingGoal2027 = Math.round(req.body.readingGoal2027);
    }
    if (typeof req.body?.currency === "string" && ["INR", "USD", "EUR", "GBP"].includes(req.body.currency)) {
      allowed.currency = req.body.currency;
    }
    if (typeof req.body?.activeDay === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.body.activeDay)) {
      allowed.activeDay = req.body.activeDay;
    }
    if (typeof req.body?.weekStart === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.body.weekStart)) {
      allowed.weekStart = req.body.weekStart;
    }

    const preferences = await prisma.userPreference.upsert({
      where: { userId: req.user.id },
      update: allowed,
      create: {
        userId: req.user.id,
        userName: allowed.userName || req.user.name,
        ...allowed
      }
    });

    return res.json({ preferences });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
