import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { after, before, test } from "node:test";

let child;
let baseUrl;

before(async () => {
  const socket = createServer();
  await new Promise((resolve) => socket.listen(0, "127.0.0.1", resolve));
  const { port } = socket.address();
  await new Promise((resolve) => socket.close(resolve));
  baseUrl = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, ["server.mjs"], {
    cwd: new URL(".", import.meta.url),
    env: {
      ...process.env,
      PORT: String(port),
      SESSION_SECRET: "test-only-session-secret-which-is-long-enough",
      MANAGER_PASSWORD: "test-manager-password",
      ADMIN_PASSWORD: "test-admin-password",
      NODE_ENV: "test",
      DATABASE_URL: "",
    },
    stdio: "ignore",
  });
  let ready = false;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const response = await fetch(baseUrl);
      if (response.ok) {
        ready = true;
        break;
      }
    } catch {
      await delay(50);
    }
  }
  assert.equal(ready, true, "server should start for integration checks");
});

after(() => {
  child?.kill();
});

test("serves the password-gated agreement landing page", async () => {
  const response = await fetch(baseUrl);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-security-policy"), /frame-ancestors 'none'/);
  assert.match(response.headers.get("content-security-policy"), /media-src 'self' https:\/\/videos\.pexels\.com/);
  const html = await response.text();
  assert.match(html, /Manager Appointment Agreement/);
  assert.match(html, /Dina Joshua Olayinka/);
  assert.doesNotMatch(html, /analytics-consent/);
  const logo = await fetch(`${baseUrl}/dina-logo.svg`);
  assert.equal(logo.headers.get("content-type"), "image/svg+xml; charset=utf-8");
  const logoSvg = await logo.text();
  assert.match(logoSvg, /DINA/);
  assert.match(logoSvg, /TECHNOLOGIES LTD/);

  const stylesheet = await fetch(`${baseUrl}/styles.css`);
  assert.equal(stylesheet.headers.get("cache-control"), "no-store");
  assert.match(await stylesheet.text(), /background:#fffefa!important;color-scheme:only light;forced-color-adjust:none/);

  const script = await fetch(`${baseUrl}/app.js`);
  assert.equal(script.headers.get("cache-control"), "no-store");
  assert.match(await script.text(), /videos\.pexels\.com\/video-files/);
});

test("rejects incorrect passwords and issues a protected role cookie", async () => {
  const rejected = await fetch(`${baseUrl}/api/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ role: "admin", password: "wrong" }),
  });
  assert.equal(rejected.status, 401);
  assert.equal((await rejected.json()).error, "Wrong password.");

  const accepted = await fetch(`${baseUrl}/api/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ role: "manager", password: "test-manager-password" }),
  });
  assert.equal(accepted.status, 200);
  assert.match(accepted.headers.get("set-cookie"), /HttpOnly/);
  assert.match(accepted.headers.get("set-cookie"), /SameSite=Strict/);
});

test("explains when the manager password is missing from service configuration", async (t) => {
  const socket = createServer();
  await new Promise((resolve) => socket.listen(0, "127.0.0.1", resolve));
  const { port } = socket.address();
  await new Promise((resolve) => socket.close(resolve));
  const server = spawn(process.execPath, ["server.mjs"], {
    cwd: new URL(".", import.meta.url),
    env: {
      ...process.env,
      PORT: String(port),
      SESSION_SECRET: "test-only-session-secret-which-is-long-enough",
      MANAGER_PASSWORD: "",
      ADMIN_PASSWORD: "test-admin-password",
      NODE_ENV: "test",
      DATABASE_URL: "",
    },
    stdio: "ignore",
  });
  t.after(() => server.kill());
  const url = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      if ((await fetch(url)).ok) {
        ready = true;
        break;
      }
    } catch {
      await delay(50);
    }
  }
  assert.equal(ready, true, "server should start without the manager password");

  const response = await fetch(`${url}/api/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ role: "manager", password: "anything" }),
  });
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /manager password is not set/);
});

test("maintenance status is explicit and only admins can change it", async () => {
  const status = await fetch(`${baseUrl}/api/status`);
  assert.equal(status.status, 503);
  assert.match((await status.json()).error, /Site status is temporarily unavailable/);

  const managerLogin = await fetch(`${baseUrl}/api/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ role: "manager", password: "test-manager-password" }),
  });
  const managerCookie = managerLogin.headers.get("set-cookie").split(";")[0];
  const forbidden = await fetch(`${baseUrl}/api/maintenance`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: managerCookie },
    body: JSON.stringify({ enabled: true }),
  });
  assert.equal(forbidden.status, 403);

  const adminLogin = await fetch(`${baseUrl}/api/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ role: "admin", password: "test-admin-password" }),
  });
  const adminCookie = adminLogin.headers.get("set-cookie").split(";")[0];
  const unavailable = await fetch(`${baseUrl}/api/maintenance`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: adminCookie },
    body: JSON.stringify({ enabled: true }),
  });
  assert.equal(unavailable.status, 503);
  assert.match((await unavailable.json()).error, /DATABASE_URL/);
});

test("requires the correct role before signature operations", async () => {
  const response = await fetch(`${baseUrl}/api/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ role: "manager", password: "test-manager-password" }),
  });
  const cookie = response.headers.get("set-cookie").split(";")[0];
  const forbidden = await fetch(`${baseUrl}/api/owner-sign`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ signature: "data:image/png;base64,AA==" }),
  });
  assert.equal(forbidden.status, 403);

  const missingConfig = await fetch(`${baseUrl}/api/agreement`, { headers: { cookie } });
  assert.equal(missingConfig.status, 503);
  assert.match((await missingConfig.json()).error, /DATABASE_URL/);
});

test("records anonymous visit totals without consent or visitor cookies", async () => {
  const anonymousVisit = await fetch(`${baseUrl}/api/visitor`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({}),
  });
  assert.equal(anonymousVisit.status, 503);
  assert.match((await anonymousVisit.json()).error, /temporarily unavailable/);
  assert.equal(anonymousVisit.headers.get("set-cookie"), null);

  const unauthorizedStats = await fetch(`${baseUrl}/api/admin/visitors`);
  assert.equal(unauthorizedStats.status, 401);

  const managerLogin = await fetch(`${baseUrl}/api/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ role: "manager", password: "test-manager-password" }),
  });
  const managerCookie = managerLogin.headers.get("set-cookie").split(";")[0];
  const managerStats = await fetch(`${baseUrl}/api/admin/visitors`, { headers: { cookie: managerCookie } });
  assert.equal(managerStats.status, 403);
  const managerPasswordUpdate = await fetch(`${baseUrl}/api/admin/manager-password`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: managerCookie },
    body: JSON.stringify({ password: "a-long-new-password", confirmation: "a-long-new-password" }),
  });
  assert.equal(managerPasswordUpdate.status, 403);

  const adminLogin = await fetch(`${baseUrl}/api/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ role: "admin", password: "test-admin-password" }),
  });
  const adminCookie = adminLogin.headers.get("set-cookie").split(";")[0];
  const adminStats = await fetch(`${baseUrl}/api/admin/visitors`, { headers: { cookie: adminCookie } });
  assert.equal(adminStats.status, 503);

  const invalidPassword = await fetch(`${baseUrl}/api/admin/manager-password`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: adminCookie },
    body: JSON.stringify({ password: "short", confirmation: "short" }),
  });
  assert.equal(invalidPassword.status, 400);
  const unavailablePassword = await fetch(`${baseUrl}/api/admin/manager-password`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: adminCookie },
    body: JSON.stringify({ password: "a-long-new-password", confirmation: "a-long-new-password" }),
  });
  assert.equal(unavailablePassword.status, 503);
  assert.match((await unavailablePassword.json()).error, /DATABASE_URL/);
});

test("requires a manager legal name before accepting a signature", async () => {
  const response = await fetch(`${baseUrl}/api/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ role: "manager", password: "test-manager-password" }),
  });
  const cookie = response.headers.get("set-cookie").split(";")[0];
  const rejected = await fetch(`${baseUrl}/api/manager-sign`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({
      email: "manager@example.com",
      phone: "+234000000000",
      address: "Lagos",
      signature: "data:image/png;base64,AA==",
      accepted: true,
    }),
  });
  assert.equal(rejected.status, 400);
  assert.match((await rejected.json()).error, /full legal name/);
});
