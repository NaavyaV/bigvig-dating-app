# BigVig's Big Dating App

**One curated match a day for UT Dallas students. No swiping, no in-app chat.**

![React](https://img.shields.io/badge/React-20232A?logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-3FCF8E?logo=supabase&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare_Workers-F38020?logo=cloudflare&logoColor=white)

**Live:** [bigvig-dating.devpost67.workers.dev](https://bigvig-dating.devpost67.workers.dev)

Every day at 5:17 PM Central, each person in the pool gets one match. Photos stay blurred and contact details stay hidden until both people choose Interested.

## Results

As of December 2026: **175+ active users** and **1,774 matches in 79 days**. 73% of users stayed for 7 or more days.

## How it works

1. **Filter.** Postgres removes pairs that break a hard rule, such as age range, mutual preferences, blocks or earlier rejections.
2. **Score.** Each remaining pair gets a weighted compatibility score. Pairs under a minimum score are dropped.
3. **Pair.** Pairs are taken from the highest score down across the whole pool, so matches are not decided by who signed up first.
4. **Notify.** A Cloudflare Worker sends match emails through Resend, and switches to Brevo when a rate limit or quota is hit.

## Engineering highlights

- **Daylight-saving-safe scheduling:** Worker crons run in UTC, so the job fires twice an hour and pairs only when it is 5:17 PM in Chicago.
- **Private photos:** images are converted to WebP and blurred in the browser, kept in a private bucket, and served through signed URLs.
- **Matching in SQL:** scoring and pairing live in versioned Postgres functions, next to the row-level security rules.
- **Admin portal:** review profiles, preview compatibility and queue a pair for the next daily run.

## Project structure

```
src/
  pages/             Landing, onboarding, daily match, settings, admin
  components/        Shared UI
  contexts/          Auth state
  lib/               Supabase client, photo encoding and blur, match timing
worker/              Cloudflare Worker: cron, daily matching, email
supabase/
  migrations/        Schema changes, security rules and matching functions
  functions/         Edge Function for deleting a user's stored photos
scripts/             Photo migration and email maintenance scripts
```

## Getting started

Requires Node 20+ and a Supabase project.

```bash
git clone https://github.com/NaavyaV/bigvig-dating-app.git
cd bigvig-dating-app
npm install
cp .env.example .env     # add your Supabase URL and anon key
npm run dev              # http://localhost:5173
```

In Supabase, under Authentication → URL Configuration, add `http://localhost:5173/auth/callback` as a redirect URL. The files in `supabase/migrations/` are incremental and expect the base tables to exist.

<details>
<summary><b>Deployment and email setup</b></summary>

Set the Worker secrets, then deploy. Local Worker testing uses the same names in `.dev.vars` (see `.dev.vars.example`).

```bash
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
npx wrangler secret put RESEND_API_KEY
npx wrangler secret put BREVO_API_KEY    # Brevo API key, not the SMTP password
npx wrangler secret put CRON_SECRET
npm run deploy
```

| Email | Provider |
| --- | --- |
| Sign-up confirmation and password reset | Brevo SMTP, configured in Supabase Auth |
| Match emails | Resend first, Brevo as the fallback |

The sender address is set in `wrangler.jsonc` and must be verified with both providers. Add the deployed `/auth/callback` URL to the Supabase redirect list too.

Trigger the daily job by hand:

```bash
curl -X POST "$APP_URL/api/run-daily-matches" -H "Authorization: Bearer $CRON_SECRET"
```

Check photo storage usage with `GET /api/storage-stats` and the same header.

</details>

## Author

Built by [Naavya Vig](https://github.com/NaavyaV).
