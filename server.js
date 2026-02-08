require("dotenv").config();

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const rateLimit = require("express-rate-limit");
const cron = require("node-cron");
const { body, param, validationResult } = require("express-validator");
const { nanoid } = require("nanoid");
const { initDb } = require("./db");

const app = express();
const PORT = process.env.PORT || 3000;
const MAILBOX_TTL_HOURS = Number(process.env.MAILBOX_TTL_HOURS || 24);
const DOMAINS = (process.env.MAILBOX_DOMAINS || "example.com,mailtest.org")
  .split(",")
  .map((domain) => domain.trim())
  .filter(Boolean);
const WEBHOOK_TOKEN = process.env.WEBHOOK_TOKEN || "";

app.use(helmet());
app.use(cors({ origin: process.env.CORS_ORIGIN || "*" }));
app.use(express.json({ limit: "100kb" }));
app.use(morgan("dev"));
// Serve the frontend from the public directory.
app.use(express.static("public"));

const createMailboxLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false
});

const messageLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false
});

const webhookLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false
});

let db;

function getTimestamp() {
  return Math.floor(Date.now() / 1000);
}

function validateRequest(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }
  return next();
}

// Generate a random mailbox address on allowed domains.
function generateMailboxAddress(domain) {
  const safeDomain = DOMAINS.includes(domain) ? domain : DOMAINS[0];
  const localPart = nanoid(10).toLowerCase();
  return `${localPart}@${safeDomain}`;
}

app.get("/api/domains", (_req, res) => {
  res.json({ domains: DOMAINS });
});

// Create a mailbox on demand.
app.post(
  "/api/mailboxes",
  createMailboxLimiter,
  body("domain").optional().isString().trim().isLength({ min: 3, max: 253 }),
  validateRequest,
  async (req, res) => {
    try {
      const domain = req.body.domain;
      const address = generateMailboxAddress(domain);
      const id = nanoid();
      const createdAt = getTimestamp();

      await db.run(
        "INSERT INTO mailboxes (id, address, created_at) VALUES (?, ?, ?)",
        [id, address, createdAt]
      );

      return res.status(201).json({
        mailboxId: id,
        address,
        expiresAt: createdAt + MAILBOX_TTL_HOURS * 3600
      });
    } catch (error) {
      return res.status(500).json({ error: "Failed to create mailbox" });
    }
  }
);

// Fetch messages for a mailbox.
app.get(
  "/api/mailboxes/:id/messages",
  messageLimiter,
  param("id").isString().trim().notEmpty(),
  validateRequest,
  async (req, res) => {
    const mailboxId = req.params.id;
    const mailbox = await db.get(
      "SELECT id, address FROM mailboxes WHERE id = ?",
      [mailboxId]
    );

    if (!mailbox) {
      return res.status(404).json({ error: "Mailbox not found" });
    }

    const messages = await db.all(
      `SELECT id, sender, subject, received_at
       FROM messages
       WHERE mailbox_id = ?
       ORDER BY received_at DESC`,
      [mailboxId]
    );

    return res.json({
      mailbox,
      messages
    });
  }
);

// Fetch a full message body for the detail view.
app.get(
  "/api/messages/:id",
  messageLimiter,
  param("id").isString().trim().notEmpty(),
  validateRequest,
  async (req, res) => {
    const messageId = req.params.id;
    const message = await db.get(
      `SELECT messages.id, messages.sender, messages.subject, messages.content,
              messages.received_at, mailboxes.address
       FROM messages
       JOIN mailboxes ON messages.mailbox_id = mailboxes.id
       WHERE messages.id = ?`,
      [messageId]
    );

    if (!message) {
      return res.status(404).json({ error: "Message not found" });
    }

    return res.json({ message });
  }
);

// Delete a single message.
app.delete(
  "/api/messages/:id",
  messageLimiter,
  param("id").isString().trim().notEmpty(),
  validateRequest,
  async (req, res) => {
    const messageId = req.params.id;
    const result = await db.run("DELETE FROM messages WHERE id = ?", [messageId]);

    if (result.changes === 0) {
      return res.status(404).json({ error: "Message not found" });
    }

    return res.json({ status: "deleted" });
  }
);

// Webhook endpoint for inbound email providers.
app.post(
  "/api/webhook/incoming",
  webhookLimiter,
  body("to").isEmail().normalizeEmail(),
  body("from").isEmail().normalizeEmail(),
  body("subject").isString().trim().isLength({ min: 1, max: 200 }),
  body("text").optional().isString().isLength({ max: 5000 }),
  body("html").optional().isString().isLength({ max: 10000 }),
  validateRequest,
  async (req, res) => {
    const token = req.headers["x-webhook-token"];
    if (WEBHOOK_TOKEN && token !== WEBHOOK_TOKEN) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const { to, from, subject, text, html } = req.body;
    const mailbox = await db.get(
      "SELECT id FROM mailboxes WHERE address = ?",
      [to]
    );

    if (!mailbox) {
      return res.status(404).json({ error: "Mailbox not found" });
    }

    const content = html || text || "(No content)";
    const messageId = nanoid();
    const receivedAt = getTimestamp();

    await db.run(
      "INSERT INTO messages (id, mailbox_id, sender, subject, content, received_at) VALUES (?, ?, ?, ?, ?, ?)",
      [messageId, mailbox.id, from, subject, content, receivedAt]
    );

    return res.status(201).json({ status: "received", messageId });
  }
);

// Cron cleanup for expired mailboxes/messages.
cron.schedule("0 * * * *", async () => {
  const expiryCutoff = getTimestamp() - MAILBOX_TTL_HOURS * 3600;
  await db.run("DELETE FROM messages WHERE received_at <= ?", [expiryCutoff]);
  await db.run("DELETE FROM mailboxes WHERE created_at <= ?", [expiryCutoff]);
});

initDb()
  .then((database) => {
    db = database;
    app.listen(PORT, () => {
      console.log(`Temp mail server running on port ${PORT}`);
    });
  })
  .catch((error) => {
    console.error("Failed to start server", error);
    process.exit(1);
  });
