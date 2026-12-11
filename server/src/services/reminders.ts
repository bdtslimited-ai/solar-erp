import { prisma } from "../lib/prisma.js";
import { sendReminderDigest } from "./email.js";

/** Creates in-app reminders once per tenant and calendar day. Delivery channels
 * such as email and WhatsApp can consume these records when credentials exist. */
export async function createDueReminders() {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const tomorrow = new Date(today.getTime() + 24 * 60 * 60 * 1000);
  const tenants = await prisma.tenant.findMany({ select: { id: true } });

  for (const { id: tenantId } of tenants) {
    const [followUps, amcs, serials] = await Promise.all([
      prisma.lead.findMany({ where: { tenantId, nextFollowUp: { lt: tomorrow }, status: { notIn: ["WON", "LOST"] } }, select: { id: true, name: true, nextFollowUp: true }, take: 100 }),
      prisma.amcContract.findMany({ where: { tenantId, status: "ACTIVE", endDate: { gte: today, lt: tomorrow } }, include: { customer: { select: { name: true } } }, take: 100 }),
      prisma.serialNumber.findMany({ where: { stock: { warehouse: { tenantId } }, warrantyUntil: { gte: today, lt: tomorrow } }, include: { stock: { include: { product: { select: { name: true } } } } }, take: 100 }),
    ]);
    const candidates = [
      ...followUps.map((lead) => ({ title: "Lead follow-up due", body: `${lead.name} · follow-up is due`, type: "FOLLOW_UP" })),
      ...amcs.map((contract) => ({ title: "AMC renewal due", body: `${contract.number} · ${contract.customer.name}`, type: "AMC_RENEWAL" })),
      ...serials.map((serial) => ({ title: "Warranty expires today", body: `${serial.stock.product.name} · ${serial.serial}`, type: "WARRANTY" })),
    ];
    if (!candidates.length) continue;
    const existing = await prisma.notification.findMany({ where: { tenantId, userId: null, createdAt: { gte: today }, title: { in: candidates.map((item) => item.title) } }, select: { title: true, body: true } });
    const seen = new Set(existing.map((item) => `${item.title}\0${item.body}`));
    const fresh = candidates.filter((item) => !seen.has(`${item.title}\0${item.body}`));
    if (fresh.length) {
      await prisma.notification.createMany({ data: fresh.map((item) => ({ ...item, tenantId })) });
      try {
        const owners = await prisma.user.findMany({ where: { tenantId, isActive: true, role: { in: ["OWNER", "ADMIN"] } }, select: { email: true } });
        await sendReminderDigest(owners.map((user) => user.email), fresh);
      } catch (error) { console.error(`Reminder email delivery failed for tenant ${tenantId}:`, error); }
    }
  }
}
