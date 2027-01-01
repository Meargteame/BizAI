# Put Sellumi.ai on your own server

The simpler way is [Vercel](vercel.md). This is for running everything yourself.

One server runs everything: the app, the database, https and a daily backup. Plan about an hour for the first time.

## You need

- A Linux server (Ubuntu 24.04) with at least 2 GB of memory and 25 GB of disk, and its IP address.
- A domain or subdomain, such as `app.example.com`. Add an **A record** that points to the server's IP address.
- A Gemini API key **with billing turned on**. Google may use what is sent with a free key to improve its products, so never use a free key for real customers' chats.
- An email account that can send (SMTP), for password resets and problem alerts.

## 1. Prepare the server

Install Docker with the [official instructions](https://docs.docker.com/engine/install/ubuntu/). Then open only the ports for SSH and web traffic:

```bash
sudo ufw allow OpenSSH && sudo ufw allow 80 && sudo ufw allow 443 && sudo ufw enable
```

## 2. Get the code and write the settings

```bash
git clone https://github.com/Meargteame/BizAI.git && cd BizAI
cp .env.example .env
nano .env
```

Fill in at least these. Run `openssl rand -hex 32` once for each secret, and never reuse one from your own computer.

| Setting | Value |
| :--- | :--- |
| `DOMAIN` | your domain, without `https://` |
| `POSTGRES_PASSWORD` | a new secret |
| `JWT_SECRET` | another new secret |
| `CHANNEL_WEBHOOK_SECRET` | another new secret |
| `LLM_API_KEY` | your Gemini key |
| `SMTP_URL`, `MAIL_FROM` | your email account |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | optional, for "Continue with Google"; `.env.example` says how |
| `TELEGRAM_LOGIN_CLIENT_ID`, `TELEGRAM_LOGIN_CLIENT_SECRET` | optional, for "Continue with Telegram" |
| `ALERT_EMAIL` | where you want to hear about problems |
| `ADMIN_EMAILS` | your own Google address: it opens **All shops** |
| `PLAN_PRICE_BIRR`, `PLAN_PAYMENT_INFO`, `TRIAL_DAYS` | only when sellers have to pay |
| `CONTACT_EMAIL` | shown on your privacy page, for people who want their data deleted |

`docker-compose.yml` sets `DATABASE_URL`, `PUBLIC_URL`, `PORT` and `TRUST_PROXY_HOPS` itself.

Keep a copy of `.env` in a password manager. Without `CHANNEL_WEBHOOK_SECRET`, every shop has to connect its Telegram bot again.

## 3. Start

```bash
docker compose up -d --build --wait
```

Open `https://your-domain`. The first visit can take a few seconds while the certificate is made. The database is set up on its own.

Weekly reports and free trials need a daily call. Add this to `crontab -e` on the server:

```
0 5 * * * curl -fsS https://your-domain/api/cron/daily
```

## 4. Check that it works

- `https://your-domain/api/health` says `"status":"healthy"`.
- Register, add two products and ask about a price on your customer page.
- Use "Forgot password?" and see that the email arrives.
- Connect a test bot under Integrations and write to it from another Telegram account.
- `docker compose ps` shows every service as `healthy` (Caddy only as `running`).

## 5. Know when something breaks

- **Problems in the app** are emailed to `ALERT_EMAIL`, without any customer's data.
- **The whole server being down** can only be noticed from outside. Add `https://your-domain/api/health` to an uptime monitor.
- **Backups that stop** go unnoticed otherwise. Create a check at a service such as healthchecks.io and put its address in `BACKUP_PING_URL`.

## Backups

A backup is made every day in `./backups` and kept for 14 days. **If the server is lost, those are lost too**, so copy the folder somewhere else every day, for example with `rclone` to a cloud storage account. The files hold customers' names, phone numbers and chats: keep them private.

Practise a restore once before you have real customers. It replaces all data, and first makes a backup of what is there:

```bash
docker compose stop app
docker compose exec backup sh /deploy/restore.sh                    # lists the files
docker compose exec backup sh /deploy/restore.sh bizai-....dump
docker compose start app
```

## Update to a new version

```bash
docker compose exec backup sh /deploy/backup.sh once
git pull
docker compose up -d --build --wait
```

Visitors see an error for a few seconds while the app restarts. To go back, check out the previous version and run the last command again. If the new version changed the database, restore the backup too.

## Limits to know about

- Behind Cloudflare's proxy, every visitor would look the same to the rate limits. Turn that proxy off (grey cloud), or set Caddy's `trusted_proxies` first.
- Use a server whose disk is encrypted, or turn that on when you order it. The database holds customers' names, phone numbers and chats. Bot tokens are also encrypted by the app itself.
- `TELEGRAM_BOT_TOKEN` is the bot that all sellers share, with Secretary Mode and Bot Management Mode turned on in @BotFather. Starting the app connects it to your `PUBLIC_URL`; `npm run bot:connect` does it by hand.
- Telegram requires bots that handle personal chats to have a privacy policy. Sellumi.ai has one at `https://your-domain/privacy`: set that address for your bot in @BotFather. It describes what the code does; have the text checked by a lawyer.
- Before real customers write to it: have the privacy text and the storage of personal data outside Ethiopia checked by an Ethiopian lawyer.

## WhatsApp (optional)

Sellumi.ai has one app at Meta, and every shop has its own number in it. Since October 2026 Meta charges for answers after the first 1,000 a month for each number: $0.004 each for Ethiopia. Its rules allow an assistant for a shop's own customers, but not a general AI chatbot, and customers must be able to reach a person. Ask Meta before you charge shops for WhatsApp. Never use it with a free Gemini key: Meta forbids training AI with these chats.

1. At [developers.facebook.com](https://developers.facebook.com/apps) choose Create App and the use case "Connect with customers through WhatsApp". Then open "Start using the API", make a WhatsApp Business account and note its account ID (WABA ID).
2. On the API Setup page add the shop's number and copy its phone number ID. The number may not be in use in a WhatsApp app.
3. In the [business settings](https://business.facebook.com/latest/settings) add a system user (Admin) and assign it the app and the WhatsApp account with full control. Generate a token with `business_management`, `whatsapp_business_management` and `whatsapp_business_messaging`. If you have to choose an end date, write it down: answers stop on that day.
4. Set `WHATSAPP_APP_SECRET` (App settings, Basic), `WHATSAPP_VERIFY_TOKEN` (any long random text you make up) and `WHATSAPP_ACCESS_TOKEN` (from step 3), and restart or deploy again.
5. In the app under Use cases, Customize, Configuration, set the webhook to `https://your-domain/api/integrations/whatsapp/webhook` with the same verify token, and subscribe to `messages`.
6. Register the number once, with a PIN of six digits that you keep. This is only possible with a command:
   `curl https://graph.facebook.com/v26.0/PHONE_NUMBER_ID/register -H "Authorization: Bearer TOKEN" -H "Content-Type: application/json" -d '{"messaging_product":"whatsapp","pin":"123456"}'`
7. Connect the app to the WhatsApp account once: `curl -X POST https://graph.facebook.com/v26.0/WABA_ID/subscribed_apps -H "Authorization: Bearer TOKEN"`
8. Publish the app, so that it is Live. Meta asks for an icon and the address of the privacy page (`/privacy`). Add a payment method in the billing hub, or answers stop after the free 1,000. Start the business verification; without it you can have only two numbers.
9. Link the number to its shop: `npm run whatsapp:link -- <business-slug> <phone_number_id> +251911000000` (with Docker, put `docker compose exec app` in front).
10. Write to the number from another phone and see that the answer arrives.
