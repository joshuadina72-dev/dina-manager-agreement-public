import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import pg from "pg";

const here = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 3000);
const cookieName = "dina_session";
const sessionTtlSeconds = 8 * 60 * 60;
const { Pool } = pg;

function safeEqual(left, right) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

function sign(value) {
  return createHmac("sha256", process.env.SESSION_SECRET).update(value).digest("base64url");
}

function createSession(role) {
  const payload = Buffer.from(
    JSON.stringify({ role, exp: Math.floor(Date.now() / 1000) + sessionTtlSeconds }),
  ).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

function readCookie(req, name) {
  const cookies = Object.fromEntries(
    (req.headers.cookie || "")
      .split(";")
      .map((part) => part.trim().split("="))
      .filter(([key, value]) => key && value)
      .map(([key, ...value]) => [key, value.join("=")]),
  );
  return cookies[name] || "";
}

function readSession(req) {
  const [payload, signature] = readCookie(req, cookieName).split(".");
  if (!payload || !signature || !safeEqual(signature, sign(payload))) return null;
  try {
    const session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!["manager", "admin"].includes(session.role) || session.exp <= Date.now() / 1000) return null;
    return session;
  } catch {
    return null;
  }
}

function sendJson(res, status, body, headers = {}) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    ...headers,
  });
  res.end(JSON.stringify(body));
}

async function readJson(req) {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 120_000) throw Object.assign(new Error("Request is too large"), { status: 413 });
  }
  try {
    return JSON.parse(raw || "{}");
  } catch {
    throw Object.assign(new Error("Invalid JSON"), { status: 400 });
  }
}

function requireRole(req, res, role) {
  const session = readSession(req);
  if (!session) {
    sendJson(res, 401, { error: "Please sign in to continue." });
    return null;
  }
  if (role && session.role !== role) {
    sendJson(res, 403, { error: "You do not have permission to do that." });
    return null;
  }
  return session;
}

function validateSignature(value) {
  return typeof value === "string" &&
    value.length < 100_000 &&
    /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(value);
}

function hashPassword(password, salt) {
  return scryptSync(password, salt, 64).toString("hex");
}

async function verifyManagerPassword(password) {
  if (db) {
    const { rows } = await db.query(`
      SELECT manager_password_salt, manager_password_hash
      FROM app_settings WHERE id = 1
    `);
    const credential = rows[0];
    if (credential?.manager_password_salt && credential?.manager_password_hash) {
      const valid = typeof password === "string" && password.length <= 128 &&
        safeEqual(hashPassword(password, credential.manager_password_salt), credential.manager_password_hash);
      return { configured: true, valid };
    }
  }
  const expected = process.env.MANAGER_PASSWORD;
  return {
    configured: Boolean(expected),
    valid: Boolean(expected) && typeof password === "string" &&
      password.length <= 128 && safeEqual(password, expected),
  };
}

function describeVisitor(userAgent = "") {
  const browser = /SamsungBrowser\//i.test(userAgent) ? "Samsung Internet"
    : /Edg\//i.test(userAgent) ? "Microsoft Edge"
      : /Firefox\//i.test(userAgent) ? "Firefox"
        : /Chrome\//i.test(userAgent) ? "Chrome"
          : /Safari\//i.test(userAgent) ? "Safari"
            : "Other browser";
  const device = /iPhone/i.test(userAgent) ? "iPhone"
    : /iPad/i.test(userAgent) ? "iPad"
      : /Android/i.test(userAgent)
        ? (/Mobile/i.test(userAgent) ? (/\bSM-/i.test(userAgent) ? "Samsung Android phone" : "Android phone") : "Android tablet")
        : /Windows/i.test(userAgent) ? "Windows computer"
          : /Macintosh|Mac OS/i.test(userAgent) ? "Mac computer"
            : /Linux/i.test(userAgent) ? "Linux computer"
              : "Unknown device";
  return { browser, device };
}

const db = process.env.DATABASE_URL ? new Pool({ connectionString: process.env.DATABASE_URL }) : null;

async function getAgreement() {
  if (!db) throw Object.assign(new Error("DATABASE_URL is not configured"), { status: 503 });
  const { rows } = await db.query(`
    SELECT agreement_date, manager_name, manager_email, manager_phone, manager_address,
      manager_signature, manager_signed_at, owner_signature, owner_signed_at
    FROM manager_agreements WHERE id = 1
  `);
  if (!rows[0]) return null;
  const record = rows[0];
  record.agreement_date = record.agreement_date instanceof Date
    ? record.agreement_date.toISOString().slice(0, 10)
    : String(record.agreement_date).slice(0, 10);
  return record;
}

async function initializeDatabase() {
  if (!db) return;
  await db.query(`
    CREATE TABLE IF NOT EXISTS manager_agreements (
      id SMALLINT PRIMARY KEY CHECK (id = 1),
      agreement_date DATE NOT NULL DEFAULT CURRENT_DATE,
      manager_name TEXT NOT NULL,
      manager_email TEXT NOT NULL,
      manager_phone TEXT NOT NULL,
      manager_address TEXT NOT NULL,
      manager_signature TEXT,
      manager_signed_at TIMESTAMPTZ,
      owner_signature TEXT,
      owner_signed_at TIMESTAMPTZ,
      maintenance_mode BOOLEAN NOT NULL DEFAULT false,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await db.query(`
    ALTER TABLE manager_agreements
    ADD COLUMN IF NOT EXISTS maintenance_mode BOOLEAN NOT NULL DEFAULT false
  `);
  await db.query(`
    CREATE TABLE IF NOT EXISTS app_settings (
      id SMALLINT PRIMARY KEY CHECK (id = 1),
      manager_password_salt TEXT,
      manager_password_hash TEXT,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await db.query(`
    INSERT INTO app_settings (id) VALUES (1)
    ON CONFLICT (id) DO NOTHING
  `);
  await db.query(`
    CREATE TABLE IF NOT EXISTS site_visit_totals (
      hour_bucket TIMESTAMPTZ NOT NULL,
      browser_name TEXT NOT NULL,
      device_type TEXT NOT NULL,
      visit_count INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (hour_bucket, browser_name, device_type)
    )
  `);
  await db.query(`
    DO $$
    BEGIN
      IF to_regclass('site_visitors') IS NOT NULL THEN
        INSERT INTO site_visit_totals (hour_bucket, browser_name, device_type, visit_count)
        SELECT date_trunc('hour', last_seen_at), browser_name, device_type, SUM(visit_count)::integer
        FROM site_visitors
        GROUP BY date_trunc('hour', last_seen_at), browser_name, device_type
        ON CONFLICT (hour_bucket, browser_name, device_type)
        DO UPDATE SET visit_count = site_visit_totals.visit_count + EXCLUDED.visit_count;
        DROP TABLE site_visitors;
      END IF;
    END;
    $$
  `);
  await db.query(`
    INSERT INTO manager_agreements (id, manager_name, manager_email, manager_phone, manager_address)
    VALUES (1, '', '', '', '')
    ON CONFLICT (id) DO NOTHING
  `);
}

async function getMaintenanceMode() {
  if (!db) throw Object.assign(new Error("DATABASE_URL is not configured"), { status: 503 });
  const { rows } = await db.query("SELECT maintenance_mode FROM manager_agreements WHERE id = 1");
  if (!rows[0]) throw new Error("Agreement record is not initialized.");
  return rows[0].maintenance_mode;
}

function checkOrigin(req) {
  const origin = req.headers.origin;
  if (origin && new URL(origin).host !== req.headers.host) {
    throw Object.assign(new Error("Cross-origin request rejected"), { status: 403 });
  }
}

async function handler(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  if (req.method === "GET" && url.pathname === "/favicon.ico") {
    res.writeHead(204);
    res.end();
    return;
  }
  if (req.method === "GET" && url.pathname === "/dina-logo.svg") {
    const logo = await readFile(path.join(here, "public", "dina-logo.svg"));
    res.writeHead(200, {
      "content-type": "image/svg+xml; charset=utf-8",
      "cache-control": "public, max-age=86400",
      "x-content-type-options": "nosniff",
    });
    res.end(logo);
    return;
  }
  if (req.method === "GET" && url.pathname === "/") {
    const html = await readFile(path.join(here, "public", "index.html"));
    res.writeHead(200, {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "content-security-policy": "default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:; media-src 'self' https://videos.pexels.com; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
    });
    res.end(html);
    return;
  }
  if (req.method === "GET" && url.pathname === "/styles.css") {
    const css = await readFile(path.join(here, "public", "styles.css"));
    res.writeHead(200, { "content-type": "text/css; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" });
    res.end(css);
    return;
  }
  if (req.method === "GET" && url.pathname === "/app.js") {
    const js = await readFile(path.join(here, "public", "app.js"));
    res.writeHead(200, { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" });
    res.end(js);
    return;
  }

  if (url.pathname.startsWith("/api/") && req.method !== "GET") checkOrigin(req);

  if (req.method === "POST" && url.pathname === "/api/login") {
    const body = await readJson(req);
    if (body.role !== "manager" && body.role !== "admin") {
      sendJson(res, 400, { error: "Choose Manager or CEO / Admin access." });
      return;
    }
    let passwordCheck;
    try {
      if (body.role === "manager") {
        passwordCheck = await verifyManagerPassword(body.password);
      } else {
        const expected = process.env.ADMIN_PASSWORD;
        passwordCheck = {
          configured: Boolean(expected),
          valid: Boolean(expected) && typeof body.password === "string" &&
            body.password.length <= 128 && safeEqual(body.password, expected),
        };
      }
    } catch {
      sendJson(res, 503, { error: "Could not check password settings. Please try again shortly." });
      return;
    }
    if (!passwordCheck.configured) {
      sendJson(res, 503, {
        error: `The ${body.role === "admin" ? "admin" : "manager"} password is not set on this Render service.`,
      });
      return;
    }
    if (!passwordCheck.valid) {
      sendJson(res, 401, { error: "Wrong password." });
      return;
    }
    if (body.role === "manager" && db && await getMaintenanceMode()) {
      sendJson(res, 503, { error: "We’ll be right back while we make some changes." });
      return;
    }
    sendJson(res, 200, { role: body.role }, {
      "set-cookie": `${cookieName}=${createSession(body.role)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${sessionTtlSeconds}${process.env.NODE_ENV === "production" ? "; Secure" : ""}`,
    });
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/logout") {
    sendJson(res, 200, { ok: true }, {
      "set-cookie": `${cookieName}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${process.env.NODE_ENV === "production" ? "; Secure" : ""}`,
    });
    return;
  }
  if (req.method === "GET" && url.pathname === "/api/session") {
    const session = readSession(req);
    sendJson(res, 200, { role: session?.role || null });
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/visitor") {
    await readJson(req);
    if (!db) {
      sendJson(res, 503, { error: "Visitor statistics are temporarily unavailable." });
      return;
    }
    const { browser, device } = describeVisitor(req.headers["user-agent"]);
    try {
      await db.query(`
        INSERT INTO site_visit_totals (hour_bucket, browser_name, device_type, visit_count)
        VALUES (date_trunc('hour', NOW()), $1, $2, 1)
        ON CONFLICT (hour_bucket, browser_name, device_type)
        DO UPDATE SET visit_count = site_visit_totals.visit_count + 1
      `, [browser, device]);
      sendJson(res, 200, { ok: true });
    } catch {
      sendJson(res, 503, { error: "Could not record this visit." });
    }
    return;
  }
  if (req.method === "GET" && url.pathname === "/api/admin/visitors") {
    if (!requireRole(req, res, "admin")) return;
    if (!db) {
      sendJson(res, 503, { error: "Visitor statistics are temporarily unavailable." });
      return;
    }
    try {
      const [summary, byDevice, recent] = await Promise.all([
        db.query(`
          SELECT COALESCE(SUM(visit_count) FILTER (
              WHERE hour_bucket >= NOW() - INTERVAL '24 hours'
            ), 0)::int AS visits_24h,
            COALESCE(SUM(visit_count), 0)::int AS total_visits,
            COUNT(DISTINCT (browser_name, device_type))::int AS device_categories
          FROM site_visit_totals
        `),
        db.query(`
          SELECT browser_name, device_type, SUM(visit_count)::int AS visits
          FROM site_visit_totals
          GROUP BY browser_name, device_type
          ORDER BY visits DESC, browser_name, device_type
        `),
        db.query(`
          SELECT browser_name, device_type, hour_bucket AS last_seen_at, visit_count
          FROM site_visit_totals
          ORDER BY hour_bucket DESC
          LIMIT 25
        `),
      ]);
      sendJson(res, 200, { ...summary.rows[0], by_device: byDevice.rows, recent: recent.rows });
    } catch {
      sendJson(res, 503, { error: "Could not load visitor statistics." });
    }
    return;
  }
  if (req.method === "GET" && url.pathname === "/api/status") {
    try {
      sendJson(res, 200, { maintenance_mode: await getMaintenanceMode() });
    } catch {
      sendJson(res, 503, { error: "Site status is temporarily unavailable." });
    }
    return;
  }
  if (req.method === "GET" && url.pathname === "/api/agreement") {
    const session = requireRole(req, res);
    if (!session) return;
    try {
      if (session.role === "manager" && await getMaintenanceMode()) {
        sendJson(res, 503, { error: "We’ll be right back while we make some changes." });
        return;
      }
      const agreement = await getAgreement();
      if (!agreement) {
        sendJson(res, 503, { error: "Agreement record is not initialized." });
        return;
      }
      sendJson(res, 200, agreement);
    } catch (error) {
      sendJson(res, error.status || 500, { error: error.status ? error.message : "Could not load the agreement." });
    }
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/manager-sign") {
    if (!requireRole(req, res, "manager")) return;
    try {
      const body = await readJson(req);
      if (!validateSignature(body.signature) || body.accepted !== true) {
        sendJson(res, 400, { error: "Complete the agreement and add your signature before submitting." });
        return;
      }
      if (typeof body.name !== "string" || !body.name.trim() || body.name.length > 300) {
        sendJson(res, 400, { error: "Enter your full legal name before signing." });
        return;
      }
      for (const key of ["email", "phone", "address"]) {
        if (typeof body[key] !== "string" || !body[key].trim() || body[key].length > 300) {
          sendJson(res, 400, { error: "Enter valid contact details before signing." });
          return;
        }
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim())) {
        sendJson(res, 400, { error: "Enter a valid email address before signing." });
        return;
      }
      if (await getMaintenanceMode()) {
        sendJson(res, 503, { error: "We’ll be right back while we make some changes." });
        return;
      }
      if (!db) throw Object.assign(new Error("DATABASE_URL is not configured"), { status: 503 });
      const result = await db.query(`
        UPDATE manager_agreements SET
          manager_name = $1,
          manager_email = $2,
          manager_phone = $3,
          manager_address = $4,
          manager_signature = $5,
          manager_signed_at = NOW(),
          owner_signature = NULL,
          owner_signed_at = NULL,
          updated_at = NOW()
        WHERE id = 1 AND manager_signature IS NULL
        RETURNING manager_signed_at
      `, [body.name.trim(), body.email.trim(), body.phone.trim(), body.address.trim(), body.signature]);
      if (!result.rowCount) {
        sendJson(res, 409, { error: "This agreement has already been signed by the manager." });
        return;
      }
      sendJson(res, 200, { ok: true, manager_signed_at: result.rows[0].manager_signed_at });
    } catch (error) {
      sendJson(res, error.status || 500, { error: error.status ? error.message : "Could not save the manager signature." });
    }
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/owner-sign") {
    if (!requireRole(req, res, "admin")) return;
    try {
      const body = await readJson(req);
      if (!validateSignature(body.signature)) {
        sendJson(res, 400, { error: "Add the CEO signature before countersigning." });
        return;
      }
      if (!db) throw Object.assign(new Error("DATABASE_URL is not configured"), { status: 503 });
      const result = await db.query(`
        UPDATE manager_agreements SET
          owner_signature = $1,
          owner_signed_at = NOW(),
          updated_at = NOW()
        WHERE id = 1 AND manager_signature IS NOT NULL AND owner_signature IS NULL
        RETURNING owner_signed_at
      `, [body.signature]);
      if (!result.rowCount) {
        sendJson(res, 409, { error: "The manager must sign first, or the CEO has already signed." });
        return;
      }
      sendJson(res, 200, { ok: true, owner_signed_at: result.rows[0].owner_signed_at });
    } catch (error) {
      sendJson(res, error.status || 500, { error: error.status ? error.message : "Could not save the CEO signature." });
    }
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/maintenance") {
    if (!requireRole(req, res, "admin")) return;
    try {
      const body = await readJson(req);
      if (typeof body.enabled !== "boolean") {
        sendJson(res, 400, { error: "Choose whether maintenance mode should be on or off." });
        return;
      }
      if (!db) throw Object.assign(new Error("DATABASE_URL is not configured"), { status: 503 });
      const result = await db.query(`
        UPDATE manager_agreements
        SET maintenance_mode = $1, updated_at = NOW()
        WHERE id = 1
        RETURNING maintenance_mode
      `, [body.enabled]);
      if (!result.rowCount) {
        sendJson(res, 503, { error: "Agreement record is not initialized." });
        return;
      }
      sendJson(res, 200, { maintenance_mode: result.rows[0].maintenance_mode });
    } catch (error) {
      sendJson(res, error.status || 500, { error: error.status ? error.message : "Could not update maintenance mode." });
    }
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/admin/manager-password") {
    if (!requireRole(req, res, "admin")) return;
    try {
      const body = await readJson(req);
      if (typeof body.password !== "string" || body.password.length < 12 || body.password.length > 128) {
        sendJson(res, 400, { error: "Use a manager password between 12 and 128 characters." });
        return;
      }
      if (body.confirmation !== body.password) {
        sendJson(res, 400, { error: "The password entries do not match." });
        return;
      }
      if (!db) throw Object.assign(new Error("DATABASE_URL is not configured"), { status: 503 });
      const salt = randomBytes(16).toString("hex");
      const passwordHash = hashPassword(body.password, salt);
      const result = await db.query(`
        UPDATE app_settings
        SET manager_password_salt = $1, manager_password_hash = $2, updated_at = NOW()
        WHERE id = 1
      `, [salt, passwordHash]);
      if (!result.rowCount) {
        sendJson(res, 503, { error: "Password settings are not initialized." });
        return;
      }
      sendJson(res, 200, { ok: true });
    } catch (error) {
      sendJson(res, error.status || 500, { error: error.status ? error.message : "Could not update the manager password." });
    }
    return;
  }
  sendJson(res, 404, { error: "Not found." });
}

if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
  console.error("SESSION_SECRET must be set to a random value of at least 32 characters.");
  process.exit(1);
}

async function start() {
  if (process.env.NODE_ENV === "production" && !db) {
    throw new Error("DATABASE_URL must be configured in production.");
  }
  await initializeDatabase();
  createServer((req, res) => {
    handler(req, res).catch((error) => {
      console.error(error);
      if (!res.headersSent) sendJson(res, error.status || 500, { error: "The request could not be completed." });
      else res.destroy();
    });
  }).listen(port, () => console.log(`Dina agreement site listening on port ${port}`));
}

start().catch((error) => {
  console.error("Could not initialize the agreement database.", error);
  process.exit(1);
});
