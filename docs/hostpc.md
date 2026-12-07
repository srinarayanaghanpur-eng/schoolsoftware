# Host PC Plan: OpenWA + Cloudflare Tunnel (Vercel Web & Desktop Hosted Mode)

> **Purpose:** Keep this setup guide aside for when you have access to the dedicated School Host PC.
> It enables **OpenWA** across **Vercel Web (`https://snhssoftware.vercel.app`)**, **all Office Desktop Apps (Hosted Mode)**, and **scheduled auto-reminders**, without running the heavy Next.js server (`ERP_APP_URL=local`) on every counter PC.

---

## Architecture Overview

```text
[Vercel Web / Desktop Apps / Daily Cron]
        │  HTTPS + X-API-Key
        ▼
https://wa.yourschool.in   (Cloudflare Edge + Tunnel)
        │  encrypted outbound tunnel (no router port forwarding needed)
        ▼
http://127.0.0.1:2785      (OpenWA running on 1 Host PC in School Office)
        │
        ▼
[Linked School WhatsApp Account (QR Scan Once)]
```

### Why This Design?
- **Desktop counters stay fast & lightweight:** All counter PCs keep running Desktop in default **Hosted Mode** (`DEFAULT_HOSTED_URL = https://snhssoftware.vercel.app` in `apps/desktop/main.js`) — no local Node/Next.js bloat or lag.
- **No static IP or router port forwarding required:** `cloudflared` makes an outbound connection from the Host PC to Cloudflare.
- **One shared WhatsApp session:** Web, Desktop, mobile admin access, and `/api/cron/process-reminder-queue` all dispatch through the same verified gateway.

---

## Step 1: Prepare the Host PC

Choose one Windows PC at school (ideally the main office/server PC that stays on during school hours):
- Install **Node.js LTS** (if not already installed).
- Install **OpenWA** (`v0.35.0`) on that PC (prefer the lightweight **`baileys`** engine if available instead of Chromium `whatsapp-web.js` to keep RAM low).
- Disable aggressive sleep/hibernation on the Host PC during school hours (`Power Options -> Sleep: Never` when plugged in).

---

## Step 2: Configure & Secure OpenWA Locally (`127.0.0.1:2785`)

Because Cloudflare Tunnel makes port `2785` reachable by Vercel over HTTPS, **always protect it with a strong random API key**.

1. In your OpenWA `.env` / startup config:
   - Port: `2785`
   - Bind host: `127.0.0.1` (only accept local connections + Cloudflare Tunnel on this PC, never expose raw port 2785 directly to LAN/WAN)
   - Strong `API_KEY` (at least 32 random characters; NarayanaOS sends this in the `X-API-Key` header).
2. Test OpenWA locally on the Host PC first and verify it responds on `http://127.0.0.1:2785`.

---

## Step 3: Install & Configure Cloudflare Tunnel (`cloudflared`)

### A. Quick One-Time Test (Temporary URL)
Good for testing before adding a custom domain (URL changes whenever restarted):
1. Download `cloudflared-windows-amd64.exe` from Cloudflare and rename/add it to PATH as `cloudflared`.
2. Run:
   ```powershell
   cloudflared tunnel --url http://127.0.0.1:2785
   ```
3. Copy the printed `https://....trycloudflare.com` URL for testing.

### B. Permanent Production Setup (Recommended)
Requires a domain on Cloudflare DNS (free plan is enough):

1. **Authenticate `cloudflared`:**
   ```powershell
   cloudflared tunnel login
   ```
2. **Create a named tunnel:**
   ```powershell
   cloudflared tunnel create school-openwa
   ```
   Note the generated `<TUNNEL-UUID>` and credentials JSON path (`C:\Users\<User>\.cloudflared\<TUNNEL-UUID>.json`).
3. **Create a DNS subdomain route** (example: `wa.yourschool.in`):
   ```powershell
   cloudflared tunnel route dns school-openwa wa.yourschool.in
   ```
4. **Create `C:\Users\<User>\.cloudflared\config.yml`:**
   ```yaml
   tunnel: <TUNNEL-UUID>
   credentials-file: C:\Users\<User>\.cloudflared\<TUNNEL-UUID>.json

   ingress:
     - hostname: wa.yourschool.in
       service: http://127.0.0.1:2785
     - service: http_status:404
   ```
5. **Run Cloudflare Tunnel silently on every Windows boot (Windows Service):**
   Run PowerShell **as Administrator**:
   ```powershell
   cloudflared service install
   ```
   Verify `Cloudflared agent` is running and set to **Automatic** in `services.msc`.

---

## Step 4: Auto-Start OpenWA on Host PC Boot

Ensure OpenWA also starts automatically if the Host PC reboots (power cut / Windows Update):
- **Option 1 (PM2 / `pm2-windows-startup`):**
  `pm2 start ... --name openwa` then `pm2 save`.
- **Option 2 (Windows Task Scheduler):**
  Create a Task triggered **At startup** (even if user is logged out, or at user logon) running your `start-openwa.bat`.

---

## Step 5: Connect Once Inside NarayanaOS (Web & Desktop)

You only need to do this once — settings are saved in Firestore (`communication_settings/default`) via `/api/admin/openwa/config`:

1. Open NarayanaOS (either `https://snhssoftware.vercel.app` or the Desktop App).
2. Go to **Communication -> Messaging & Gateway Config -> Gateway & OpenWA Config** (`/admin/communications?tab=openwa`).
3. Fill in:
   - **Enable OpenWA Gateway:** Checked
   - **Gateway Base URL:** `https://wa.yourschool.in` (no trailing slash)
   - **Session ID:** `default` (letters, digits, or hyphens only)
   - **API Key (`X-API-Key`):** Exact key configured on the Host PC's OpenWA
4. Click **Save OpenWA Config**.
5. Click **Create / Start Session**, then **Refresh Status**, and scan the QR code with WhatsApp **Linked Devices**.
6. Wait until **Session Status** shows `WORKING` or `ready`.

*(Optional fallback: You can also set `OPENWA_BASE_URL`, `OPENWA_API_KEY`, and `OPENWA_SESSION_ID` in Vercel Project Environment Variables.)*

---

## Step 6: Verification Checklist (When at the Host PC)

- [ ] OpenWA stays reachable on `http://127.0.0.1:2785` on Host PC
- [ ] `cloudflared` Windows Service is running (`services.msc`)
- [ ] `https://wa.yourschool.in` resolves cleanly over HTTPS
- [ ] NarayanaOS **Gateway & OpenWA Config** shows `Gateway Reachable: Yes (Online)` & `Session Status: WORKING`
- [ ] Send 1 test reminder from **Dues, Slips & Reminders** (`/admin/finance/dues`) and verify delivery on parent phone
- [ ] Reboot Host PC once and confirm both OpenWA and `cloudflared` come back online automatically without manual terminal commands
