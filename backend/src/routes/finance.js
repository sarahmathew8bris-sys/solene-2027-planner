const express = require("express");
const prisma = require("../db");
const { requireAuth, requireCsrf } = require("../middleware/auth");

const router = express.Router();

const FINANCE_CATEGORIES = [
  "Food & Dining",
  "Groceries",
  "Home & Rent",
  "Wellness & Care",
  "Shopping",
  "Transport",
  "Learning & Books",
  "Subscriptions",
  "Income",
  "Other"
];

const PAYMENT_METHODS = ["UPI", "Card", "Bank", "Cash"];

function isValidDateISO(str) {
  if (typeof str !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const [y, m, d] = str.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function isValidMonth(str) {
  return typeof str === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(str);
}

function parseAmount(val, { allowZero = false } = {}) {
  if (val === null || val === undefined || val === "") return null;
  const num = Number(val);
  if (!Number.isFinite(num)) return null;
  if (allowZero ? num < 0 : num <= 0) return null;
  if (num > 999999999.99) return null;
  return Math.round(num * 100) / 100;
}

function serializeTx(tx) {
  return {
    id: tx.id,
    title: tx.title,
    type: tx.type,
    amount: Number(tx.amount),
    category: tx.category,
    date: tx.date,
    method: tx.method,
    recurring: tx.recurring,
    note: tx.note,
    createdAt: tx.createdAt,
    updatedAt: tx.updatedAt
  };
}

function serializeBudget(b) {
  return {
    id: b.id,
    month: b.month,
    amount: Number(b.amount),
    updatedAt: b.updatedAt
  };
}

function serializeContribution(c) {
  return {
    id: c.id,
    goalId: c.goalId,
    amount: Number(c.amount),
    date: c.date,
    note: c.note,
    createdAt: c.createdAt
  };
}

function serializeGoal(goal) {
  const contributions = Array.isArray(goal.contributions)
    ? goal.contributions.map(serializeContribution)
    : [];
  const saved = Math.round(
    contributions.reduce((sum, c) => sum + c.amount, 0) * 100
  ) / 100;

  return {
    id: goal.id,
    title: goal.title,
    target: Number(goal.target),
    saved,
    targetDate: goal.targetDate,
    note: goal.note,
    contributions,
    createdAt: goal.createdAt,
    updatedAt: goal.updatedAt
  };
}

function serializeBill(b) {
  return {
    id: b.id,
    title: b.title,
    amount: Number(b.amount),
    dueDay: b.dueDay,
    paidMonths: b.paidMonths || [],
    createdAt: b.createdAt,
    updatedAt: b.updatedAt
  };
}

router.use(requireAuth);

/* ==========================================================================
   TRANSACTIONS
   ========================================================================== */

router.get("/transactions", async (req, res, next) => {
  try {
    const where = { userId: req.user.id };
    const { month, year, type, category } = req.query;

    if (month !== undefined) {
      if (!isValidMonth(String(month))) {
        return res.status(400).json({ error: "Invalid month filter. Use YYYY-MM." });
      }
      where.date = { startsWith: String(month) };
    } else if (year !== undefined) {
      if (!/^\d{4}$/.test(String(year))) {
        return res.status(400).json({ error: "Invalid year filter. Use YYYY." });
      }
      where.date = { startsWith: `${year}-` };
    }

    if (type !== undefined && type !== "all") {
      if (!["income", "expense"].includes(String(type))) {
        return res.status(400).json({ error: "Invalid transaction type filter." });
      }
      where.type = String(type);
    }

    if (category !== undefined && category !== "all") {
      if (!FINANCE_CATEGORIES.includes(String(category))) {
        return res.status(400).json({ error: "Invalid category filter." });
      }
      where.category = String(category);
    }

    const rows = await prisma.withReadRetry(
      () =>
        prisma.financialTransaction.findMany({
          where,
          orderBy: [{ date: "desc" }, { createdAt: "desc" }]
        }),
      { label: "finance.transactions" }
    );

    return res.json({ transactions: rows.map(serializeTx) });
  } catch (err) {
    return next(err);
  }
});

router.post("/transactions", requireCsrf, async (req, res, next) => {
  try {
    const title = String(req.body?.title || "").trim();
    const type = String(req.body?.type || "expense");
    const amount = parseAmount(req.body?.amount, { allowZero: false });
    const category = String(req.body?.category || "Other");
    const date = String(req.body?.date || "");
    const method = String(req.body?.method || "Card");
    const recurring = Boolean(req.body?.recurring);
    const note = String(req.body?.note || "").trim().slice(0, 500);

    if (!title || title.length > 160) {
      return res.status(400).json({ error: "Description is required (1–160 characters)." });
    }
    if (!["income", "expense"].includes(type)) {
      return res.status(400).json({ error: "Transaction type must be income or expense." });
    }
    if (amount === null) {
      return res.status(400).json({ error: "Amount must be a valid number greater than 0." });
    }
    if (!FINANCE_CATEGORIES.includes(category)) {
      return res.status(400).json({ error: "Invalid transaction category." });
    }
    if (!isValidDateISO(date)) {
      return res.status(400).json({ error: "Please provide a valid date (YYYY-MM-DD)." });
    }
    if (!PAYMENT_METHODS.includes(method)) {
      return res.status(400).json({ error: "Invalid payment method." });
    }

    const created = await prisma.financialTransaction.create({
      data: {
        userId: req.user.id,
        title,
        type,
        amount,
        category,
        date,
        method,
        recurring,
        note
      }
    });

    return res.status(201).json({ transaction: serializeTx(created) });
  } catch (err) {
    return next(err);
  }
});

router.patch("/transactions/:id", requireCsrf, async (req, res, next) => {
  try {
    const existing = await prisma.financialTransaction.findFirst({
      where: { id: req.params.id, userId: req.user.id }
    });
    if (!existing) {
      return res.status(404).json({ error: "Transaction not found." });
    }

    const data = {};
    if (req.body?.title !== undefined) {
      const title = String(req.body.title).trim();
      if (!title || title.length > 160) {
        return res.status(400).json({ error: "Description is required (1–160 characters)." });
      }
      data.title = title;
    }
    if (req.body?.type !== undefined) {
      if (!["income", "expense"].includes(String(req.body.type))) {
        return res.status(400).json({ error: "Transaction type must be income or expense." });
      }
      data.type = String(req.body.type);
    }
    if (req.body?.amount !== undefined) {
      const amount = parseAmount(req.body.amount, { allowZero: false });
      if (amount === null) {
        return res.status(400).json({ error: "Amount must be a valid number greater than 0." });
      }
      data.amount = amount;
    }
    if (req.body?.category !== undefined) {
      if (!FINANCE_CATEGORIES.includes(String(req.body.category))) {
        return res.status(400).json({ error: "Invalid transaction category." });
      }
      data.category = String(req.body.category);
    }
    if (req.body?.date !== undefined) {
      if (!isValidDateISO(String(req.body.date))) {
        return res.status(400).json({ error: "Please provide a valid date (YYYY-MM-DD)." });
      }
      data.date = String(req.body.date);
    }
    if (req.body?.method !== undefined) {
      if (!PAYMENT_METHODS.includes(String(req.body.method))) {
        return res.status(400).json({ error: "Invalid payment method." });
      }
      data.method = String(req.body.method);
    }
    if (req.body?.recurring !== undefined) {
      data.recurring = Boolean(req.body.recurring);
    }
    if (req.body?.note !== undefined) {
      data.note = String(req.body.note).trim().slice(0, 500);
    }

    const updated = await prisma.financialTransaction.update({
      where: { id: existing.id },
      data
    });

    return res.json({ transaction: serializeTx(updated) });
  } catch (err) {
    return next(err);
  }
});

router.delete("/transactions/:id", requireCsrf, async (req, res, next) => {
  try {
    const existing = await prisma.financialTransaction.findFirst({
      where: { id: req.params.id, userId: req.user.id }
    });
    if (!existing) {
      return res.status(404).json({ error: "Transaction not found." });
    }

    await prisma.financialTransaction.delete({ where: { id: existing.id } });
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

/* ==========================================================================
   BUDGETS
   ========================================================================== */

router.get("/budgets", async (req, res, next) => {
  try {
    const where = { userId: req.user.id };
    if (req.query.month !== undefined) {
      if (!isValidMonth(String(req.query.month))) {
        return res.status(400).json({ error: "Invalid month. Use YYYY-MM." });
      }
      where.month = String(req.query.month);
    }
    const rows = await prisma.withReadRetry(
      () =>
        prisma.budget.findMany({
          where,
          orderBy: { month: "desc" }
        }),
      { label: "finance.budgets" }
    );
    return res.json({ budgets: rows.map(serializeBudget) });
  } catch (err) {
    return next(err);
  }
});

router.post("/budgets", requireCsrf, async (req, res, next) => {
  try {
    const month = String(req.body?.month || "");
    const amount = parseAmount(req.body?.amount, { allowZero: true });

    if (!isValidMonth(month)) {
      return res.status(400).json({ error: "Please provide a valid month (YYYY-MM)." });
    }
    if (amount === null) {
      return res.status(400).json({ error: "Budget amount must be 0 or greater." });
    }

    const budget = await prisma.budget.upsert({
      where: { userId_month: { userId: req.user.id, month } },
      update: { amount },
      create: { userId: req.user.id, month, amount }
    });

    return res.status(201).json({ budget: serializeBudget(budget) });
  } catch (err) {
    return next(err);
  }
});

router.patch("/budgets/:id", requireCsrf, async (req, res, next) => {
  try {
    const existing = await prisma.budget.findFirst({
      where: { id: req.params.id, userId: req.user.id }
    });
    if (!existing) {
      return res.status(404).json({ error: "Budget not found." });
    }

    const data = {};
    if (req.body?.amount !== undefined) {
      const amount = parseAmount(req.body.amount, { allowZero: true });
      if (amount === null) {
        return res.status(400).json({ error: "Budget amount must be 0 or greater." });
      }
      data.amount = amount;
    }
    if (req.body?.month !== undefined) {
      if (!isValidMonth(String(req.body.month))) {
        return res.status(400).json({ error: "Please provide a valid month (YYYY-MM)." });
      }
      data.month = String(req.body.month);
    }

    const updated = await prisma.budget.update({
      where: { id: existing.id },
      data
    });
    return res.json({ budget: serializeBudget(updated) });
  } catch (err) {
    return next(err);
  }
});

router.delete("/budgets/:id", requireCsrf, async (req, res, next) => {
  try {
    const existing = await prisma.budget.findFirst({
      where: { id: req.params.id, userId: req.user.id }
    });
    if (!existing) {
      return res.status(404).json({ error: "Budget not found." });
    }
    await prisma.budget.delete({ where: { id: existing.id } });
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

/* ==========================================================================
   SAVINGS GOALS & CONTRIBUTIONS
   ========================================================================== */

router.get("/savings", async (req, res, next) => {
  try {
    const goals = await prisma.withReadRetry(
      () =>
        prisma.savingsGoal.findMany({
          where: { userId: req.user.id },
          include: { contributions: { orderBy: { createdAt: "desc" } } },
          orderBy: { createdAt: "desc" }
        }),
      { label: "finance.savings" }
    );
    return res.json({ savingsGoals: goals.map(serializeGoal) });
  } catch (err) {
    return next(err);
  }
});

router.post("/savings", requireCsrf, async (req, res, next) => {
  try {
    const title = String(req.body?.title || "").trim();
    const target = parseAmount(req.body?.target, { allowZero: false });
    const initialSaved = req.body?.initialSaved !== undefined
      ? parseAmount(req.body.initialSaved, { allowZero: true })
      : 0;
    const targetDate = String(req.body?.targetDate || "").trim();
    const note = String(req.body?.note || "").trim().slice(0, 500);

    if (!title || title.length > 140) {
      return res.status(400).json({ error: "Savings goal name is required (1–140 characters)." });
    }
    if (target === null) {
      return res.status(400).json({ error: "Target amount must be greater than 0." });
    }
    if (initialSaved === null) {
      return res.status(400).json({ error: "Initial saved amount must be 0 or greater." });
    }
    if (targetDate && !isValidDateISO(targetDate)) {
      return res.status(400).json({ error: "Invalid target date (YYYY-MM-DD)." });
    }

    const goal = await prisma.$transaction(async (tx) => {
      const created = await tx.savingsGoal.create({
        data: {
          userId: req.user.id,
          title,
          target,
          targetDate,
          note
        }
      });

      if (initialSaved > 0) {
        await tx.savingsContribution.create({
          data: {
            goalId: created.id,
            userId: req.user.id,
            amount: initialSaved,
            date: new Date().toISOString().slice(0, 10),
            note: "Initial balance"
          }
        });
      }

      return tx.savingsGoal.findUnique({
        where: { id: created.id },
        include: { contributions: { orderBy: { createdAt: "desc" } } }
      });
    });

    return res.status(201).json({ savingsGoal: serializeGoal(goal) });
  } catch (err) {
    return next(err);
  }
});

router.patch("/savings/:id", requireCsrf, async (req, res, next) => {
  try {
    const existing = await prisma.savingsGoal.findFirst({
      where: { id: req.params.id, userId: req.user.id }
    });
    if (!existing) {
      return res.status(404).json({ error: "Savings goal not found." });
    }

    const data = {};
    if (req.body?.title !== undefined) {
      const title = String(req.body.title).trim();
      if (!title || title.length > 140) {
        return res.status(400).json({ error: "Savings goal name is required (1–140 characters)." });
      }
      data.title = title;
    }
    if (req.body?.target !== undefined) {
      const target = parseAmount(req.body.target, { allowZero: false });
      if (target === null) {
        return res.status(400).json({ error: "Target amount must be greater than 0." });
      }
      data.target = target;
    }
    if (req.body?.targetDate !== undefined) {
      const td = String(req.body.targetDate).trim();
      if (td && !isValidDateISO(td)) {
        return res.status(400).json({ error: "Invalid target date (YYYY-MM-DD)." });
      }
      data.targetDate = td;
    }
    if (req.body?.note !== undefined) {
      data.note = String(req.body.note).trim().slice(0, 500);
    }

    const updated = await prisma.savingsGoal.update({
      where: { id: existing.id },
      data,
      include: { contributions: { orderBy: { createdAt: "desc" } } }
    });

    return res.json({ savingsGoal: serializeGoal(updated) });
  } catch (err) {
    return next(err);
  }
});

router.delete("/savings/:id", requireCsrf, async (req, res, next) => {
  try {
    const existing = await prisma.savingsGoal.findFirst({
      where: { id: req.params.id, userId: req.user.id }
    });
    if (!existing) {
      return res.status(404).json({ error: "Savings goal not found." });
    }
    await prisma.savingsGoal.delete({ where: { id: existing.id } });
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

router.post("/savings/:id/contributions", requireCsrf, async (req, res, next) => {
  try {
    const goal = await prisma.savingsGoal.findFirst({
      where: { id: req.params.id, userId: req.user.id }
    });
    if (!goal) {
      return res.status(404).json({ error: "Savings goal not found." });
    }

    const amount = parseAmount(req.body?.amount, { allowZero: false });
    const date = req.body?.date ? String(req.body.date) : new Date().toISOString().slice(0, 10);
    const note = String(req.body?.note || "").trim().slice(0, 300);

    if (amount === null) {
      return res.status(400).json({ error: "Contribution amount must be greater than 0." });
    }
    if (!isValidDateISO(date)) {
      return res.status(400).json({ error: "Invalid contribution date (YYYY-MM-DD)." });
    }

    const contribution = await prisma.savingsContribution.create({
      data: {
        goalId: goal.id,
        userId: req.user.id,
        amount,
        date,
        note
      }
    });

    const refreshed = await prisma.savingsGoal.findUnique({
      where: { id: goal.id },
      include: { contributions: { orderBy: { createdAt: "desc" } } }
    });

    return res.status(201).json({
      contribution: serializeContribution(contribution),
      savingsGoal: serializeGoal(refreshed)
    });
  } catch (err) {
    return next(err);
  }
});

router.delete("/savings/:id/contributions/:contributionId", requireCsrf, async (req, res, next) => {
  try {
    const existing = await prisma.savingsContribution.findFirst({
      where: {
        id: req.params.contributionId,
        goalId: req.params.id,
        userId: req.user.id
      }
    });
    if (!existing) {
      return res.status(404).json({ error: "Contribution not found." });
    }
    await prisma.savingsContribution.delete({ where: { id: existing.id } });
    const refreshed = await prisma.savingsGoal.findUnique({
      where: { id: req.params.id },
      include: { contributions: { orderBy: { createdAt: "desc" } } }
    });
    return res.json({ savingsGoal: refreshed ? serializeGoal(refreshed) : null });
  } catch (err) {
    return next(err);
  }
});

/* ==========================================================================
   BILLS
   ========================================================================== */

router.get("/bills", async (req, res, next) => {
  try {
    const rows = await prisma.withReadRetry(
      () =>
        prisma.bill.findMany({
          where: { userId: req.user.id },
          orderBy: [{ dueDay: "asc" }, { createdAt: "asc" }]
        }),
      { label: "finance.bills" }
    );
    return res.json({ bills: rows.map(serializeBill) });
  } catch (err) {
    return next(err);
  }
});

router.post("/bills", requireCsrf, async (req, res, next) => {
  try {
    const title = String(req.body?.title || "").trim();
    const amount = parseAmount(req.body?.amount, { allowZero: true });
    const dueDay = Number(req.body?.dueDay ?? 15);
    const paidMonths = Array.isArray(req.body?.paidMonths)
      ? req.body.paidMonths.filter(isValidMonth)
      : [];

    if (!title || title.length > 140) {
      return res.status(400).json({ error: "Bill name is required (1–140 characters)." });
    }
    if (amount === null) {
      return res.status(400).json({ error: "Bill amount must be 0 or greater." });
    }
    if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) {
      return res.status(400).json({ error: "Due day must be an integer between 1 and 31." });
    }

    const created = await prisma.bill.create({
      data: {
        userId: req.user.id,
        title,
        amount,
        dueDay,
        paidMonths
      }
    });

    return res.status(201).json({ bill: serializeBill(created) });
  } catch (err) {
    return next(err);
  }
});

router.patch("/bills/:id", requireCsrf, async (req, res, next) => {
  try {
    const existing = await prisma.bill.findFirst({
      where: { id: req.params.id, userId: req.user.id }
    });
    if (!existing) {
      return res.status(404).json({ error: "Bill not found." });
    }

    const data = {};
    if (req.body?.title !== undefined) {
      const title = String(req.body.title).trim();
      if (!title || title.length > 140) {
        return res.status(400).json({ error: "Bill name is required (1–140 characters)." });
      }
      data.title = title;
    }
    if (req.body?.amount !== undefined) {
      const amount = parseAmount(req.body.amount, { allowZero: true });
      if (amount === null) {
        return res.status(400).json({ error: "Bill amount must be 0 or greater." });
      }
      data.amount = amount;
    }
    if (req.body?.dueDay !== undefined) {
      const dueDay = Number(req.body.dueDay);
      if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) {
        return res.status(400).json({ error: "Due day must be an integer between 1 and 31." });
      }
      data.dueDay = dueDay;
    }
    if (req.body?.toggleMonth !== undefined) {
      const mo = String(req.body.toggleMonth);
      if (!isValidMonth(mo)) {
        return res.status(400).json({ error: "Invalid month format (YYYY-MM)." });
      }
      const set = new Set(existing.paidMonths || []);
      if (set.has(mo)) set.delete(mo);
      else set.add(mo);
      data.paidMonths = Array.from(set).sort();
    } else if (Array.isArray(req.body?.paidMonths)) {
      if (!req.body.paidMonths.every(isValidMonth)) {
        return res.status(400).json({ error: "Invalid month in paidMonths." });
      }
      data.paidMonths = Array.from(new Set(req.body.paidMonths)).sort();
    }

    const updated = await prisma.bill.update({
      where: { id: existing.id },
      data
    });

    return res.json({ bill: serializeBill(updated) });
  } catch (err) {
    return next(err);
  }
});

router.delete("/bills/:id", requireCsrf, async (req, res, next) => {
  try {
    const existing = await prisma.bill.findFirst({
      where: { id: req.params.id, userId: req.user.id }
    });
    if (!existing) {
      return res.status(404).json({ error: "Bill not found." });
    }
    await prisma.bill.delete({ where: { id: existing.id } });
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
