# Layervia Studio: setup and deployment guide (Neon)

This guide sets up the secure backend on **Neon** and connects it to the static site.
You do not need to rebuild the site. It is still plain HTML, CSS and JavaScript.

**What you get**

- Client accounts: sign up, log in, Google sign-in, forgot and reset password, logout (Neon Managed Better Auth).
- A client portal (`/app/`): dashboard, project pages (progress, messages, files), invoices with manual payment proof, profile.
- An admin console (`/app/admin/`): leads, clients, projects, invoices, payments, settings. Admin accounts must use two-factor (TOTP), checked by the `adminapi` function and by the database.
- A secure Postgres database with Row Level Security, private object storage buckets, audit log and rate limiting.
- Neon Functions for the quote form (Turnstile + rate limit), payment proof, private files, admin actions and the chat assistant.
- A message icon (chat assistant) on every public page. It answers from the site's own data, gives the WhatsApp number when asked, always shows a WhatsApp button, and hands off to WhatsApp when it does not know an answer.
- Draft `/privacy` and `/terms` pages, marked for your review.

---

## 0. What you need

- A Neon account with the project `Layervia Studio` (`withered-cherry-39204370`), branch `production`.
- Neon CLI (v9.26+): `npm i -g neon@latest`.
- A Neon API key saved in Freebuff project secrets as `NEON_API_KEY` (Settings → Project settings → Secrets). Get it at https://console.neon.tech/app/settings/api-keys.
- Optional: Cloudflare Turnstile, Resend (email), an OpenAI-compatible AI key for the chat assistant.
- Optional: a Google OAuth app for production Google sign-in.

---

## 1. Files

| Path | Purpose |
| --- | --- |
| `neon.ts` | Neon policy: Auth, Data API, functions, private buckets, function secrets. |
| `neon/sql/001_schema.sql` | Tables, indexes, default payment settings, admin TOTP tables. |
| `neon/sql/002_functions.sql` | Triggers and helper functions (`is_admin_mfa`, rate limiter, ownership checks). |
| `neon/sql/003_rls.sql` | Row Level Security and grants for the Data API role `authenticated`. |
| `neon/functions/*` | Neon Functions: `submitlead`, `chat`, `paymentproof`, `files`, `adminapi`. |
| `neon/admin.sql` | How to make your own account an admin. |
| `scripts/apply-neon-sql.mjs` | Applies the SQL files with `DATABASE_URL_UNPOOLED`. |
| `app/*`, `app/assets/*` | Client portal pages and the Neon browser client (`neon.js`). |
| `assets/lv-config.js` | Public browser settings: Neon Auth URL, Data API URL, function URLs, Turnstile site key. |
| `assets/layervia-app.js`, `assets/layervia-widget.js` | Public site glue: header login link, quote form, chat widget. |
| `.env.example` | List of secret names (no values). |

---

## 2. Link the project (already done in this workspace)

```bash
export PATH="$HOME/.npm-global/bin:$PATH"
neon me                                   # shows the signed-in account
cat .neon                                 # org, project, branch
neon env pull --file .env.local           # DATABASE_URL, NEON_AUTH_*, NEON_DATA_API_URL, AWS_*
```

`NEON_API_KEY` must be in the environment (Freebuff project secrets) or passed with `--api-key`.

---

## 3. Deploy Neon services and functions

```bash
neon deploy --env .env.local --yes
```

This applies `neon.ts` to the `production` branch:

- Managed Better Auth (`appName: Layervia Studio`, email + password enabled, Google shared keys for testing).
- Data API (PostgREST-compatible, JWT from Neon Auth).
- Private buckets `project-files` and `payment-proofs`.
- Functions `submitlead`, `chat`, `paymentproof`, `files`, `adminapi`.

Get the live URLs:

```bash
neon neon-auth status          # Base URL, JWKS URL
neon data-api get              # Data API URL
neon functions list            # Function URLs
```

Put those URLs in `assets/lv-config.js`:

```js
window.LV_CONFIG = {
  neonAuthUrl: "https://<endpoint>.neonauth.<cell>.<region>.aws.neon.tech/neondb/auth",
  neonDataApiUrl: "https://<endpoint>.apirest.<cell>.<region>.aws.neon.tech/neondb/rest/v1",
  functions: {
    lead: "https://<branch-id>-submitlead.<suffix>/",
    chat: "https://<branch-id>-chat.<suffix>/",
    paymentProof: "https://<branch-id>-paymentproof.<suffix>/",
    adminApi: "https://<branch-id>-adminapi.<suffix>/",
    files: "https://<branch-id>-files.<suffix>/"
  },
  turnstileSiteKey: "YOUR_TURNSTILE_SITE_KEY"
};
```

These values are public. Never put a secret key here.

---

## 4. Create the database tables and security rules

```bash
node scripts/apply-neon-sql.mjs
```

This applies `neon/sql/001_schema.sql`, `002_functions.sql`, `003_rls.sql` in order. You can re-run it safely. It reads `DATABASE_URL_UNPOOLED` from `.env.local` (or the environment).

If the Data API schema cache looks stale after SQL changes: `neon data-api refresh-schema`.

---

## 5. Create your account and make it admin

1. Deploy the site (Vercel) or run locally (section 9).
2. Sign up at `/app/signup/`. The profile row is created automatically on first sign-in.
3. Promote the account (users can never do this from the website or Data API):

```bash
node scripts/apply-neon-sql.mjs --admin you@example.com
```

Or run this in the Neon SQL editor:

```sql
update public.profiles p
set role = 'admin'
from neon_auth."user" u
where u.id = p.id and u.email = 'you@example.com';
```

4. Open `/app/admin/`. The first visit shows **Set up two-factor**. Scan the QR code with an authenticator app, then enter the 6-digit code. Admin data and admin actions stay locked until a valid TOTP session exists. A session lasts 8 hours; after that, enter a new code.
5. Admin actions call the `adminapi` function with the Neon Auth JWT. The function checks the profile role and `admin_mfa_sessions`. The database RLS policies check the same rules with `is_admin_mfa()`.

---

## 6. Trusted domains for Neon Auth

Neon Auth only accepts browser requests from trusted origins. Add every origin you use (no trailing slash):

```bash
neon neon-auth domain add https://your-site.vercel.app --branch production
neon neon-auth domain add https://preview-origin.example --branch production
neon neon-auth domain list --branch production
```

`localhost` is allowed for local testing. Without this, sign-up/sign-in fail with `Invalid origin` and session checks return errors.

---

## 7. Secrets (optional features)

Set these in Freebuff → Settings → Project settings → Secrets, then run `neon deploy --env .env.local --yes` again so the functions receive them:

| Name | Used by | Effect when missing |
| --- | --- | --- |
| `RESEND_API_KEY`, `EMAIL_FROM`, `ADMIN_EMAIL` | `submitlead`, `paymentproof`, `adminapi` | Emails are skipped and logged; actions still work. |
| `SITE_URL` | function CORS and email links | CORS allows `*`; email links have no domain. Set it to your live origin. |
| `TURNSTILE_SECRET` + `TURNSTILE_SITE_KEY` in `lv-config.js` | `submitlead` | Turnstile check is skipped. |
| `AI_API_KEY`, `AI_MODEL`, `AI_BASE_URL` | `chat` | Built-in knowledge matcher answers only. |

The function secrets are declared in `neon.ts` with `required: false`, so deploy works without them. `neon deploy --env .env.local` reads values from `.env.local`, which Freebuff fills from project secrets.

Email notes: Neon Auth uses its shared email provider by default. Email verification **codes** work with the shared provider; verification **links** and custom sender addresses need a custom email provider (SMTP or webhook, see Neon docs "Customize emails"). This site does not require email verification at sign-up, so accounts work immediately. Password reset uses the Auth reset link (`/app/reset/?token=...`); if the shared email does not arrive, use the Neon console or contact the studio.

Google sign-in uses Neon's shared Google keys by default (consent screen shows Neon). For production, add your own Google OAuth client in `neon.ts` under `auth.socialProviders.google` and redeploy.

---

## 8. Storage and security model

- Buckets `project-files` and `payment-proofs` are private (`access: "private"`). The browser never gets S3 credentials.
- Neon injects `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_ENDPOINT_URL_S3`, `AWS_REGION` into functions only.
- `files` function: validates the caller's JWT, checks project/invoice access in Postgres, uploads with the S3 SDK, and returns 5-minute presigned download URLs.
- `paymentproof` function: validates the file signature and size, uploads to `payment-proofs/{client_id}/{invoice_id}/{uuid}.{ext}`, inserts the proof row, and moves the invoice `unpaid`/`rejected` → `proof_submitted` once.
- Data API uses the `authenticated` role. Clients can read only their own rows; writes are limited by RLS; admin writes need `is_admin_mfa()`. `rate_limits`, `admin_totp` and `admin_mfa_sessions` have no grants for `authenticated`.
- `adminapi` and the other functions connect with `DATABASE_URL` (owner role, bypasses RLS) after their own checks.
- Users cannot set their own role: the `profiles` insert/update policy requires `role = 'client'` and the column grant excludes `role`; a trigger blocks role changes except from the owner connection.

---

## 9. Local testing

```bash
python3 -m http.server 3000
```

Open `http://localhost:3000/`. `localhost` is pre-approved by Neon Auth. Public pages load the header login link from `${neonAuthUrl}/get-session` (cookie based). If the header always shows "Log in", check the trusted domains list in step 6.

---

## 10. Chat assistant

The widget (`assets/layervia-widget.js`) calls the `chat` function when `assets/lv-config.js` has a chat URL; otherwise it uses `assets/layervia-brain.js` locally. It asks for the WhatsApp number or a human: answers `+92 317 6226556` directly. Unknown topics say it does not know and point to WhatsApp. The founder is only "Nyvrah R".

To update the knowledge base from the site's company config files:

```bash
node scripts/build-knowledge.mjs
```

This rewrites `assets/layervia-knowledge.js` and `neon/functions/chat/knowledge.ts`. Run `neon deploy --env .env.local --yes` after changing the server copy.

---

## 11. Payment settings (admin)

Admin console → **Settings**: edit the intro and the five manual methods (JazzCash, Easypaisa, Bank transfer, Wise, Payoneer). Placeholders are shown until you add real details. Never ask for card numbers or wallet PINs.

---

## 12. Acceptance checklist

1. Public site: header shows **Log in**; after login it shows **Dashboard**.
2. Quote form: submit a test request; check the admin **Leads** tab.
3. Chat widget: "What is your WhatsApp number?" returns `+92 317 6226556`; unknown question points to WhatsApp; WhatsApp button opens `wa.me/923176226556`.
4. Sign up a client, log in, log out. Check `profiles` has a row with role `client`.
5. Client cannot open another client's project or invoice (RLS returns nothing).
6. Client can send a message on their project; can upload a file (≤ 5 MB, jpg/png/webp/pdf) and download it; cannot upload to another project or to `payment-proofs`.
7. Client cannot update `role`, project price/status, invoice status, or insert payment proofs directly in the Data API.
8. Admin without TOTP: `/app/admin/` shows setup or code prompt; `adminapi` returns `mfa_required`.
9. Admin with TOTP: can see leads/clients/projects/invoices/proofs, create a project/invoice, add milestones, set a project status, mark an invoice paid or reject a proof, save settings.
10. Client submits payment proof: invoice moves to `proof_submitted`; admin sees the proof and can mark it paid or rejected.
11. Check `audit_log` has rows for lead created, proof submitted, admin actions.
12. Data API without a token returns 401. Wrong-role JWTs cannot read tables.

---

## 13. Troubleshooting

| Symptom | Fix |
| --- | --- |
| "The portal is not connected yet" | Fill `neonAuthUrl`, `neonDataApiUrl` and function URLs in `assets/lv-config.js`. |
| Sign-up/sign-in fails with `Invalid origin` | Add the site origin with `neon neon-auth domain add https://your-origin --branch production`. |
| Header always shows "Log in" | The `/get-session` request failed. Check the trusted domain and that `neonAuthUrl` is correct. |
| Admin shows "Two-factor is required" after a while | TOTP sessions last 8 hours. Enter a new code from the authenticator app. |
| Function returns 401 | Session JWT expired. Log in again; the portal requests a fresh token before each call. |
| Function cannot upload/download files | Redeploy so storage credentials are injected: `neon deploy --env .env.local --yes`. Check bucket names in `neon.ts`. |
| `neon deploy` says env required | Put the secret in Freebuff project secrets (or `.env.local`) and deploy with `neon deploy --env .env.local --yes`. |
| Password reset link does not arrive | Neon's shared email provider may be rate-limited or filtered. Use a custom email provider (Neon docs → Customize emails). |
| Data API returns `PGRST301` | Send a Neon Auth **JWT** (`session.access_token`), not the opaque session cookie token. |

---

## 14. Notes and limits

- Neon Auth has no built-in TOTP/MFA yet. Admin TOTP is implemented in `adminapi` (`admin_totp`, `admin_mfa_sessions`) and enforced by the `is_admin_mfa()` SQL helper. The 8-hour window is a product choice; change `MFA_HOURS` in `neon/functions/adminapi/index.ts` and redeploy to adjust it.
- `neon_auth` is managed by Neon. Do not edit its tables directly except for read-only joins.
- Verification links and branded auth emails need a custom email provider. Email verification is off by default here.
- Google shared keys are for testing; add your own Google OAuth client for production.
- Re-run `neon deploy --env .env.local --yes` after changing `neon.ts`, SQL, or function code. Re-run `node scripts/apply-neon-sql.mjs` after SQL changes.
