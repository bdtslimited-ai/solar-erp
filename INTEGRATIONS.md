# External integrations

The core CRM and ERP workflows run with the database and private local file storage. External providers need live credentials and tenant consent before they can exchange customer data.

For client delivery, use only provider accounts and credentials owned by the receiving company. Never transfer the developer's `.env` or personal API keys. The current provider environment variables are deployment-wide; a single deployment should serve one connected provider account. Multi-company SaaS with different provider accounts per tenant needs tenant-specific OAuth and encrypted token storage. See [HANDOVER.md](HANDOVER.md).

## Credentials to provision

| Provider | Environment variables | Status |
| --- | --- | --- |
| Welcome email and reminders | `RESEND_API_KEY`, `NOTIFICATION_FROM_EMAIL` | A welcome email is sent after company registration, and a daily due reminder digest goes to active company owners/admins. Configure both variables. In-app notifications work without credentials. |
| Google Maps | `VITE_GOOGLE_MAPS_API_KEY` | GPS capture is built in; a restricted Embed API key shows the captured site on the survey map. |
| Google Calendar / Drive | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`, `GOOGLE_DRIVE_FOLDER_ID` | Lead follow-up event sync and private Drive document mirroring are implemented. Local private storage remains the fallback. OAuth must grant Calendar event write and Drive file scopes. |
| WhatsApp Business | `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_API_VERSION`, `WHATSAPP_TEMPLATE_NAME`, `WHATSAPP_TEMPLATE_LANGUAGE` | Approved-template sending is implemented for leads with explicit opt-in; successful sends are added to the lead activity timeline. |
| Razorpay | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | Customer portal checkout, server-side signature verification and captured-payment webhook reconciliation are implemented. Add the HTTPS webhook URL `/api/webhooks/razorpay` in the Razorpay dashboard. |

Never place provider secrets in the Vite client environment. Keep secrets in the API server environment, restrict browser keys by domain and API, and set a public HTTPS webhook URL before enabling payment callbacks.

## File storage

Uploaded files are stored outside the public web root under `server/storage/private-documents/<tenant-id>` and served only after session and tenant checks. Production must mount that directory on persistent encrypted storage and include it in backups. To use Google Drive, the service account/OAuth principal must have access to a private folder; public sharing links are not supported.

## Database changes

Prisma migrations are checked into `server/prisma/migrations`. Back up the database, then run `npx prisma migrate deploy` from `server` during deployment. Do not point development migrations at production data.
