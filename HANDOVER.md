# Client handover guide

This project is prepared for handover to its receiving company. The recipient should own the production accounts, credentials, hosting and customer data.

## Before sharing the project

- Share the source repository or a clean source archive.
- Do **not** include `server/.env`, `client/.env`, `client/.env.local`, production database dumps, private document files, or API keys.
- The repository ignores environment files and server private storage, but check the handoff archive before sending it.
- Do not copy the developer's local database into the recipient's system. Ask the recipient to create their own empty database and company workspace.
- Review branding/sample text in `client/src/App.tsx` and `client/index.html`; replace product and demo names with the recipient's approved brand.
- Recipient should choose their own first company-owner login and immediately store it in their password manager.

## Recipient setup (local or staging)

1. Install Node.js 20 or newer and MySQL 8/MariaDB.
2. Create an empty database and a database user owned by the recipient.
3. Copy `server/.env.example` to `server/.env`; set the recipient's `DATABASE_URL`. Keep the file private.
4. From `server`, run `npm install`, `npx prisma generate`, `npx prisma migrate deploy`, and `npm run dev`.
5. Copy `client/.env.example` to `client/.env.local`; set `VITE_API_URL` and, optionally, a browser-restricted Google Maps key.
6. From `client`, run `npm install` and `npm run dev`. Open the Vite URL and create the recipient's company workspace.
7. Verify lead creation, customer creation, quotation, inventory and a test invoice before importing business records.

### Company onboarding, project workflow and data handover

- After signing in as the company owner or admin, open **Company Setup** to save the legal name, GSTIN, contact details, address and optional logo URL. Follow the checklist to create branches, invite team members, add solar products and configure warehouses.
- Open **Projects** for the delivery board. Projects move through Planned → Survey → Procurement → Installation → Commissioning → Completed. The stage action updates the existing project record. Keep the survey, quotation, procurement, installation, net-metering and service records in their corresponding modules.
- The dashboard introduces each role to the work relevant to that role. Existing in-app notifications and scheduled reminders remain active; configure the mail provider below to deliver email.
- Workspace tables have **Import CSV** and **Export CSV** actions. Export a small sample first to learn that table's column names, keep IDs and foreign-key references intact for linked records, and import in dependency order (customers before projects, for example). Check the audit trail after imports.
- The repository includes CSV table exports, not a full database restore tool. For a complete backup, use a recipient-owned encrypted MySQL backup and test restoration to a separate database before handover. Do not send production dumps through chat or email.
- Apply the new company-profile migration on the intended database with `npx prisma migrate deploy` from `server` after taking a backup. Regenerate the Prisma client with `npx prisma generate`, then restart the API.
- Apply the privacy-consent migration the same way. Configure the real legal business name/address and grievance/privacy contacts from `client/.env.example`; the example values are placeholders and must not be used as public disclosures.
- Read [PRIVACY_REVIEW.md](PRIVACY_REVIEW.md) before go-live. Its DPDP, consumer, provider-transfer and retention issues require the operator's decisions and legal/security review.
- The optional AI helper sends only aggregate tenant counts and a fixed task category to Gemini, with per-request opt-in. It requires a paid-tier API key and `GEMINI_PAID_TIER_CONFIRMED=true` in the server environment. Do not use a free-tier key for company data.

### Firebase email/password and Google sign-in

1. The recipient creates and owns a Firebase project, adds a Web app, and enables **Authentication → Sign-in method → Email/Password** and **Google**. Email/password registration requires at least 6 characters.
2. Copy the Web App config values from Firebase Project settings into `client/.env.local`: `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, and `VITE_FIREBASE_APP_ID`. Put the same API key in `FIREBASE_API_KEY` in `server/.env`. These must belong to the same Firebase project. Restart both dev servers after changing environment files.
3. In **Authentication → Settings → Authorized domains**, confirm `localhost` is listed for local development. Add the recipient's real frontend domain before production.
4. On the sign-in screen, enter the company URL and select **Continue with Google**. A new workspace owner can switch to **Create account**, enter company name and full name, then choose Google. New team members need an active company user record with the same email; their first Google sign-in then provisions their Firebase identity.
5. For an existing Firebase email/password user, if Firebase reports a provider conflict, enter their existing password once in the password field and choose Google again to link Google to that Firebase account.
6. **Forgot password?** sends Firebase's password reset email. Configure the Firebase email template and authorized domains for the recipient's deployed frontend before production.

Google sign-in uses Firebase's modular Web SDK from Google's `gstatic` CDN (pinned to version 13.4.0), so the browser needs outbound access to that host and Firebase Authentication. The backend verifies the resulting Firebase ID token before creating the app session.

The Firebase Web API key is a public project identifier, not a secret. Restrict it to the recipient's authorized domains where supported. Never put Firebase service-account credentials in the browser or commit environment files.

## Connect the recipient's providers

Integrations are **optional** and should be enabled only after the recipient creates and owns each provider account. The current integrations use server environment variables shared by one deployment; they are not independently connected per SaaS tenant. For a deployment hosting several unrelated companies, implement per-tenant OAuth/token storage and provider settings before enabling these connections.

### Welcome email and reminders

The recipient creates a Resend account, verifies a sending domain using their DNS provider, and creates a sending-only API key. Set `RESEND_API_KEY` and `NOTIFICATION_FROM_EMAIL` in the recipient's server environment. A welcome email is sent after company account creation; daily reminders use the same provider. Verify the sender domain and send a test email before production.

### Google Maps, Calendar and Drive

The recipient creates a Google Cloud project, enables Maps Embed, Calendar API and Drive API as required, configures an OAuth web client, and grants only the required Calendar event-write and Drive file scopes. Set the recipient's Google OAuth values and private Drive folder in the server environment; set the restricted Maps key in the client environment. Never reuse the developer's Google credentials.

### WhatsApp Business

The recipient owns the Meta Business/WABA, phone number, long-lived access token and approved message template. Set the WhatsApp values in the recipient server environment. Test with an opted-in lead first; the CRM blocks sending when the lead has not opted in.

### Razorpay

The recipient owns and activates the Razorpay merchant account. Start with **Test Mode** keys and test the customer portal payment and webhook. Configure the webhook URL as `https://<recipient-api-domain>/api/webhooks/razorpay` with event `payment.captured`, and keep the webhook secret private. Switch to separate Live Mode keys only after the recipient has completed merchant activation and tested the production domain.

See `server/.env.example` and [INTEGRATIONS.md](INTEGRATIONS.md) for the exact variable names and provider notes.

## Production handover checklist

- Recipient controls the source repository, DNS, hosting, database and billing accounts.
- API is behind HTTPS and CORS allows only the recipient frontend domain.
- Database and `server/storage` use recipient-owned persistent encrypted storage and backup policies.
- Production secrets are entered directly into the host's secret manager, not committed to Git or sent in chat/email.
- Apply migrations to the recipient database only after taking a backup.
- Recipient has an owner login and has invited their own team; revoke/remove developer access after acceptance.
- Confirm data retention, privacy notice, customer consent, support contact and go-live responsibility with the recipient.
