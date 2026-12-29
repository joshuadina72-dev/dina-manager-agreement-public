# Dina Technologies Ltd — Manager Agreement

A small, password-gated agreement workflow for a management appointment at Dina Technologies Ltd. The manager enters their legal name and signs first; the CEO/Admin dashboard then displays a pending-signature notification and enables countersigning. Both signatures and the manager's contact details are stored in PostgreSQL.

The agreement date is set when the app first creates its database record. It includes management responsibilities, an unpaid appointment, termination by the CEO, confidentiality, electronic-signature language, Lagos State, Nigeria governing-law language, and a DINA TECHNOLOGIES LTD watermark. The final agreement can be downloaded as a self-contained HTML document or printed/saved as PDF from a phone or computer.

The interface includes a custom Dina Technologies logo, a persistent light/dark theme switch, white signature pads that stay bright in dark or forced-color browser modes, and six muted HD Pexels videos of offices, meetings and technology. The clips crossfade in a random order without repeating the same clip twice in a row. The animated background is visible behind the login, maintenance and agreement views, with a gradient fallback if video autoplay or streaming is unavailable.

Anonymous visit totals are recorded automatically in hourly aggregates, with only broad browser/device categories retained; the app does not store visitor identifiers, IP addresses, or raw user-agent strings. The CEO/Admin dashboard shows totals and recent activity. The CEO/Admin can also set a new manager password (at least 12 characters); that salted, scrypt-hashed password takes effect for subsequent manager sign-ins and overrides `MANAGER_PASSWORD`. Dina Joshua Olayinka is identified as the company CEO on the agreement.

## Run locally

1. Create a PostgreSQL database.
2. Copy `.env.example` to `.env` and set `DATABASE_URL`, `SESSION_SECRET` (at least 32 random characters), and the passwords.
3. Set manager and admin passwords as private environment values. Use unique, strong passwords before exposing the site to the internet.
4. Run `npm install`, then `npm start`, and open `http://localhost:3000`.

`SESSION_SECRET` must be a random value kept private on the server. In production, deploy behind HTTPS so the session cookie is marked Secure. The application does not send email: the admin panel polls for a manager signature and displays an in-app notification.

## Deploy to Render

The GitHub repository includes a Render Blueprint (`render.yaml`) that creates and connects a free Render PostgreSQL database automatically. In Render, create a new Blueprint from `joshuadina72-dev/dina-manager-agreement-public`, then provide `MANAGER_PASSWORD` and `ADMIN_PASSWORD` when prompted. Render generates `SESSION_SECRET`; the app initializes the database table on first startup. The web service may spin down while idle, and the free database is temporary and must not be used as the only copy of important signed records.

If login reports that a password is not configured, add `MANAGER_PASSWORD` and `ADMIN_PASSWORD` under the Environment settings for the active Render web service; environment variables set on a different service are not shared. The CEO/Admin dashboard includes a maintenance switch. Its state is stored in PostgreSQL, blocks manager access and signing while enabled, and leaves CEO/Admin access available to turn it off.

This is a practical agreement template, not legal advice. Have a Nigerian legal professional review it before relying on it as an executed contract.
