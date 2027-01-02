# Put Sellumi.ai on Vercel

This is step 3 of [the ten steps to launch](launch.md).

Vercel runs the app and Neon holds the data. No server and no domain are needed: the address is `https://<project>.vercel.app`.

## 1. Settings

These go into Vercel under Settings, Environment Variables, **only for Production**. Test deployments of other branches then cannot reach real customers' data.

| Setting | Value |
| :--- | :--- |
| `DATABASE_URL` | the pooled address from Neon (it has `-pooler` in it) |
| `JWT_SECRET` | a new secret: `openssl rand -hex 32` |
| `CHANNEL_WEBHOOK_SECRET` | another new secret. If it changes, every shop must connect its bot again |
| `LLM_API_KEY` | a Gemini key **with billing turned on** before real customers use it |
| `TELEGRAM_BOT_TOKEN` | the token of the bot that all sellers share, from @BotFather. Each deployment connects it to the site |
| `SMTP_URL`, `MAIL_FROM`, `ALERT_EMAIL`, `CONTACT_EMAIL` | optional: email, problem alerts and the privacy page |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `TELEGRAM_LOGIN_CLIENT_ID`, `TELEGRAM_LOGIN_CLIENT_SECRET` | optional: sign-in; `.env.example` says how |

| `ADMIN_EMAILS` | your own Google address. Who signs in with it can open `/admin`, where shops are paused, payments checked and messages read |
| `PLAN_PRICE_BIRR`, `PLAN_PAYMENT_INFO`, `TRIAL_DAYS` | only when sellers have to pay: the price of a month, where to send it, and the free days first. Without them everybody uses Sellumi.ai for free |
| `CRON_SECRET` | optional: a secret, so that only Vercel can start the daily jobs |

Do not set `TRUST_PROXY_HOPS`: Vercel passes on each visitor's real address itself. `PUBLIC_URL` is only needed if the app should use another address than the one Vercel gives it.

## 2. Create the project

1. In Vercel choose Add New, Project, and import the GitHub repository.
2. Add the settings above. Pasting the contents of an `.env` file into the Key field fills them all in at once. Tick **only Production** for every one.
3. Deploy. [vercel.json](../vercel.json) sets the rest: the region next to the database, and the build.
4. On the Environment Variables page, check that every setting says only Production and that **Enable access to System Environment Variables** is ticked. Without it the app does not know its own address, and Telegram cannot be connected.
5. Under Settings, Environments, Production, Branch Tracking, check that the production branch is the right one.
6. Under Settings, Deployment Protection, keep **Standard Protection**. "All Deployments" would also lock the public address, for customers and for Telegram.
7. After changing a setting, deploy again. Changes only reach new deployments.

Every push to the production branch is then built, updates the database and goes online. If a setting is missing or the database cannot be updated, the deployment fails with the reason in its log, and the site before it stays online. The database is updated just before the new version starts, so a change must also work with the version before it.

## 3. Check that it works

- `npm run check:setup -- .env.vercel https://<project>.vercel.app` tries every setting and the site.
- In a private window, `/api/health` opens without a login and says `"status":"healthy"`.
- Register, add two products and ask about a price on your customer page.
- Connect a test bot under Integrations and write to it from another Telegram account.

## Good to know

- The free Hobby plan is only for personal, non-commercial use by Vercel's terms. Move to Pro before sellers pay.
- Once a day, at about 8 in the morning in Addis Ababa, Vercel opens `/api/cron/daily`. It sends the weekly reports on Mondays, answers customers who were forgotten, and starts free trials.
- Vercel keeps logs for an hour on Hobby and a day on Pro. Set `ALERT_EMAIL` so that problems reach you.
- The region in `vercel.json` (`cle1`, Ohio) must match the database's. If one moves, move the other.
- Neon makes the backups, but on its free plan you can only go back 6 hours. Change that before you have real customers. Until then, save a copy of your own now and then:
  - `npm run backup -- .env.vercel` puts it in the folder `backups`, which is never committed. It needs [PostgreSQL](https://www.postgresql.org/download/) on your computer, version 18 or newer. The file holds customers' data: keep it private.
  - To look at a copy or bring data back, use a new branch in Neon, never the live database:
    1. In the Neon console make a branch **without an expiry date**. Branches made with `neon checkout` are deleted after 7 days.
    2. Put its address into a new file `.env.restore` as `DATABASE_URL=...`.
    3. Run `npm run restore -- backups/FILE .env.restore`. It replaces everything in that branch, and refuses the live database.
    4. To see the data, start the app on your computer with that address in `.env`. If the live site should use the branch, put its pooled address into Vercel and deploy again.
- WhatsApp: follow [deploy.md](deploy.md#whatsapp-optional). Run the command in step 9 on your computer, with `DATABASE_URL` set to the Neon address.
