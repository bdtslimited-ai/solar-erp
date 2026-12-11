# Suryan Solar ERP & CRM

A tenant-scoped solar business workspace for lead-to-installation operations and after-sales service.

## Modules

- Dashboard analytics, sales funnel, receivable/stock alerts, scheduled in-app reminders
- Leads, follow-ups, call/WhatsApp activity timeline, customer 360° and customer sites
- Solar site survey, GPS capture, on-grid/off-grid/hybrid sizing and BOM records
- GST quotations with printable PDF, approval and sales-order conversion
- Projects, tasks, milestones, project expenses and profitability
- Vendors, RFQs, purchase orders, goods receipts, warehouses, stock adjustments/transfers and serial warranty tracking
- Installation scheduling, QC, customer sign-off, net-metering and subsidy status
- Invoices, payments, expenses, receivables and refunds
- Service tickets, visits, AMC renewals and warranty claims
- Customer portal, team roles, tenant permissions, audit events and private document storage
- CSV import/export for workspace data tables

## Local development

Requirements: Node.js 20+ and MySQL 8/MariaDB.

1. Copy `server/.env.example` to `server/.env` and set a database URL.
2. In `server`, run `npm install`, `npx prisma generate`, `npx prisma migrate deploy`, then `npm run dev`.
3. In `client`, copy `.env.example` to `.env.local`, run `npm install`, then `npm run dev`.
4. Open the Vite URL, create a company workspace, then add users, customers, products, warehouses and vendors in that order.

The first company account becomes its tenant owner. The demo workspace is a local browser-only preview; operational data should be created in an authenticated company workspace.

## Production notes

Use HTTPS, a persistent MySQL-compatible database, a persistent private volume for `server/storage`, and scheduled encrypted database backups. Apply schema changes with `npx prisma migrate deploy` before starting a release. Set `CLIENT_URL`, `VITE_API_URL`, secure cookies and database credentials for the deployed environment. Configure third-party services only after provisioning their own credentials; see `INTEGRATIONS.md`.

For transferring this project to another company, follow [HANDOVER.md](../HANDOVER.md). The recipient should create and own the production accounts, database, provider credentials and customer records.
