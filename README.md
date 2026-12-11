# Suryan Solar ERP & CRM

A solar operations workspace for managing leads, customers, site surveys, quotations, projects, inventory, installation, accounts, and service.

## Try the demo

The frontend demo runs without Firebase, MySQL, email credentials, or an API server.

```powershell
cd client
npm ci
npm run dev
```

Open the Vite address shown in the terminal and choose **Explore demo workspace** on the sign-in page. Demo entries are sample data stored in that browser; they are not saved to SQL and are not real customer records. Real accounts and live modules require the backend setup below.

## Run the backend locally

Requirements: Node.js 20 or newer and MySQL 8 / MariaDB.

1. Copy `.env.example` to `.env` and set a database URL for a database named `solar_erp_crm`.
2. From the repository root, run:

   ```powershell
   npm ci
   npx prisma generate
   npx prisma migrate deploy
   npm run dev
   ```

3. In another terminal, run the frontend commands above. Optional Firebase, email, and provider credentials belong in ignored local environment files. Never commit `.env` or `.env.local` files.

The demo button works without these services. Creating a company account, Firebase sign-in, persistent SQL records, email receipts, and connected integrations need their respective local configuration.

## GitHub Pages demo

The repository includes a GitHub Actions workflow that builds and deploys the frontend demo when `main` is pushed. In the repository, open **Settings → Pages** and set the source to **GitHub Actions**. The static demo does not contain backend or provider secrets; do not add production credentials to GitHub Pages.

## Project layout

- `client/` — React, Vite, and TypeScript interface
- `src/` and `prisma/` — Express API, Prisma schema, and SQL migrations
- `HANDOVER.md` — deployment and ownership handover notes
- `INTEGRATIONS.md` — optional provider setup
- `PRIVACY_REVIEW.md` — privacy and launch review notes

## Production notes

Use HTTPS, a private SQL database, restricted credentials, private document storage, access-controlled backups, and reviewed company policies. Apply schema changes with `npx prisma migrate deploy` before starting a release. Configure third-party services only after provisioning their own credentials; see `INTEGRATIONS.md`.
