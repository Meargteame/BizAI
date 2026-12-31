# The ten steps to launch

Each step says where to click. After every step run `npm run check:setup`: it tries your settings and shows what is still missing. New settings go into `.env.vercel` and into Vercel (Environment Variables, only Production); then deploy again. Never paste keys into a chat.

`PROJECT` stands for the name Vercel gives your site, as in `https://PROJECT.vercel.app`.

## 1. Database: done

Neon holds the data. Your computer uses the branch `development`, the live site uses `production`.

**Before real customers:** on Neon's free plan you can only go back 6 hours. Choose a plan with a longer history, or save your own copies with `npm run backup -- .env.vercel` (see [vercel.md](vercel.md#good-to-know)), so that a mistake noticed the next day can be undone.

## 2. Gemini: turn on billing

1. Open [aistudio.google.com/api-keys](https://aistudio.google.com/api-keys) with the account that owns the key.
2. Find the key's project and click **Set up billing**. The first payment is usually $5.
3. On [the billing page](https://aistudio.google.com/billing) set a monthly limit. This is the only limit over all shops together; Sellumi.ai itself only limits each shop.

The key stays the same. Do not let real customers write before this is done: with a free key, people at Google may read the chats, and Google says not to send personal information.

## 3. Vercel

Follow [vercel.md](vercel.md). The settings to paste are in `.env.vercel`.

## 4. Server secrets: done

They are in `.env.vercel`. Keep a copy in a password manager.

## 5. Google sign-in

1. Open [Google Auth Platform](https://console.cloud.google.com/auth/overview), make a project named Sellumi.ai and click **Get started**. Choose the audience **External**, never Personal: that cannot be changed later.
2. Under **Branding** add `PROJECT.vercel.app` as an authorized domain, `https://PROJECT.vercel.app` as the home page and `https://PROJECT.vercel.app/privacy` as the privacy policy. `https://PROJECT.vercel.app/terms` is the terms of service (optional). Without the home page and the privacy policy, **Publish app** stays grey. Leave the logo out: it needs a review.
3. Under **Clients** create a client of the type **Web application**. Add these redirect URIs, exactly:
   - `https://PROJECT.vercel.app/api/auth/google/callback`
   - `http://localhost:5180/api/auth/google/callback`
4. Copy both values at once; the secret is shown only once. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
5. Under **Audience** click **Publish app**. No review is needed for name and email.

It can take from five minutes to a few hours to work.

## 6. Telegram: the Sellumi bot

One bot serves all shops. Sellers connect their own Telegram account to it, and sign in with it. If they want a bot with their shop's name, it makes one for them. They never need a token.

1. In @BotFather make one bot for Sellumi.ai itself, not for a shop. People see its name and picture.
2. In its settings set its privacy policy to `https://PROJECT.vercel.app/privacy`.
3. Set `TELEGRAM_BOT_TOKEN` to its token. Every deployment then connects the bot to the site and turns on Secretary Mode (sellers' own accounts), Bot Management Mode (bots for shops) and Inline Mode (sharing products). If one stays off, the deployment log says so; turn it on in @BotFather. Never paste this token under Integrations.
4. For signing in, open the @BotFather mini app, choose the bot, then **Login Widget**. Add these allowed URLs: `https://PROJECT.vercel.app` and `https://PROJECT.vercel.app/api/auth/telegram/callback`. Keep the signing algorithm at RS256.
5. Set `TELEGRAM_LOGIN_CLIENT_ID` and `TELEGRAM_LOGIN_CLIENT_SECRET` from the same page. The secret is not the bot's token.
6. Redeploy, then try it: under Integrations press **Connect my Telegram**, and let a friend write to you. Then press **Create my shop's bot**.
7. Try the new bot from another Telegram account: ask for a price, press each button, and open **Shop** next to the text box. Then press **Add to my channel** and post a product with a price and a photo.

## 7. Email

Without a domain, a Gmail account is the simplest. Make a new one for Sellumi.ai: everybody who gets an email sees its address.

1. Turn on 2-Step Verification for it, then make an app password at [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords).
2. Set `SMTP_URL=smtps://NAME%40gmail.com:APPPASSWORD@smtp.gmail.com` (the password without spaces) and `MAIL_FROM=Sellumi <NAME@gmail.com>`.
3. Set `ALERT_EMAIL` (where you hear about problems) and `CONTACT_EMAIL` (shown to everybody on the privacy page).
4. On the live site use "Forgot password?" and look for the email, also in the spam folder. If Google blocked the sign-in from the server, confirm it under Security, Recent activity in that account. If it goes on blocking, use Brevo (300 emails a day).

## 8. WhatsApp (optional)

Follow [deploy.md](deploy.md#whatsapp-optional). It takes the longest, and sellers mostly use Telegram, so leave it for later.

## 9. Checks by people

- **A lawyer in Ethiopia, before real customers.** The Personal Data Protection Proclamation No. 1321/2024 says that personal data collected in Ethiopia must be stored on a server in Ethiopia (Article 22). Vercel and Neon store it in the USA. Ask about this first.
- **A native speaker** reads the AI's Amharic answers.

## 10. Sellers

Three Telegram sellers who try it with their own products. Begin with made-up customers until the lawyer has answered.
