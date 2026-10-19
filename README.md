# BigVig's Big Dating App

Mobile-first dating web app: **one potential match per day**, unlocked only when both people choose Interested.

## Stack

- **Frontend:** Vite + React + TypeScript + Tailwind CSS v4
- **Backend:** Supabase (Auth, Postgres, Storage, RLS, RPCs)

## Setup

1. `.env` is wired to this project.
2. **Confirm email is on.** In [Auth → URL Configuration](https://supabase.com/dashboard/project/kbohzyzqgknqhnuclpms/auth/url-configuration) set Site URL to the app origin and add Redirect URLs:
   - `https://bigvig-dating.devpost67.workers.dev/auth/callback`
   - `http://localhost:5173/auth/callback`
3. Run:

```bash
npm install
npm run dev
```

App: http://localhost:5173

## Deploy (Cloudflare Workers)

```bash
npm run deploy
```

Serves the Vite build as a Workers static SPA (`wrangler.jsonc`).

**Live:** https://bigvig-dating.devpost67.workers.dev

Daily matching runs at **5:17 PM America/Chicago**. The Worker cron fires at `:00` and `:17` each hour; pairing only runs at 5:17 Central. Blind-match emails go out when pairs are created; mutual-accept emails go out when both sides say Interested (checked every hour).

**Admin portal** (`/admin`, `profiles.is_admin = true`): browse all users and photos, filter by gender, and queue a pair in `admin_scheduled_matches`. Queued pairs are applied at the start of the daily cycle (before algorithmic matching); those users are excluded from the normal pool that day like any other match.

### Email architecture

| Channel | Provider | Purpose |
|---------|----------|---------|
| **Supabase Auth** (confirm, reset, magic link) | **Brevo SMTP** | Configure in Supabase Dashboard → Authentication → SMTP |
| **Match emails** (Worker cron / `/api/notify-mutual`) | **Resend** first, **Brevo** if Resend hits rate/quota limits | Worker secrets + HTTP APIs |

From-address for match mail is in `wrangler.jsonc` → `vars.RESEND_FROM` / `EMAIL_FROM` (currently `BigVig's Big Dating App <matches@bigvig.vip>`). Verify that sender on **both** Resend and Brevo.

### Photo storage

- **All active photos:** WebP in private bucket `photos_webp` (uploads max edge ~900, ≤250KB clear).
- New uploads always go to `photos_webp` as WebP (`PHOTO_UPLOAD_BUCKET` in `src/lib/photos.ts`).
- Legacy JPEG bucket `photos` is emptied after cutover (kept as empty bucket name only).

Watch usage:

```bash
curl "https://bigvig-dating.devpost67.workers.dev/api/storage-stats" \
  -H "Authorization: Bearer $CRON_SECRET"
```

Also check Supabase Dashboard → **Reports** for Storage size + egress.

### Secrets (required for match emails)

```bash
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
npx wrangler secret put RESEND_API_KEY
npx wrangler secret put BREVO_API_KEY
npx wrangler secret put CRON_SECRET
```

`BREVO_API_KEY` is Brevo’s **API key** (`xkeysib-…` from Brevo → SMTP & API → API Keys). It is **not** the SMTP password used in Supabase.

Manual dry-run (after secrets are set):

```bash
curl -X POST "https://bigvig-dating.devpost67.workers.dev/api/run-daily-matches" \
  -H "Authorization: Bearer $CRON_SECRET"
```

After deploy, add these under Supabase **Authentication → URL Configuration** (Site URL + Redirect URLs):
- `https://bigvig-dating.devpost67.workers.dev/auth/callback`
- `http://localhost:5173/auth/callback`

## Project

- Name: **BigVig's Big Dating App**
- Dashboard: https://supabase.com/dashboard/project/kbohzyzqgknqhnuclpms
- API: https://kbohzyzqgknqhnuclpms.supabase.co
- Cloudflare Worker: https://bigvig-dating.devpost67.workers.dev
