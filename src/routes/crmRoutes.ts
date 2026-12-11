import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/requireAuth.js";
import type { UserRole } from "../generated/prisma/client.js";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { getGoogleAccessToken } from "../services/google.js";
import { sendChangeConfirmation } from "../services/email.js";

const router = Router();
router.use(requireAuth);
const moduleForPath = (path: string) => {
  const first = path.split("/").filter(Boolean)[0];
  const modules: Record<string, string> = { leads: "leads", customers: "customers", sites: "customers", surveys: "surveys", products: "inventory", "serial-numbers": "inventory", projects: "projects", quotations: "quotations", "approved-quotations": "quotations", "sales-orders": "sales-orders", vendors: "procurement", "purchase-orders": "procurement", rfqs: "procurement", warehouses: "inventory", inventory: "inventory", installations: "installations", "net-metering": "installations", invoices: "accounts", refunds: "accounts", expenses: "accounts", tickets: "service", "amc-contracts": "service", "warranty-claims": "service", documents: "documents", messages: "leads", calendar: "leads", notifications: "dashboard", assistant: "dashboard", users: "users", permissions: "permissions", "audit-logs": "audit-logs", branches: "settings", "company-profile": "settings", dashboard: "dashboard", portal: "customer-portal" };
  return modules[first] || "workspace";
};
const rolesByModule: Partial<Record<UserRole, string[]>> = {
  SALES: ["dashboard", "leads", "customers", "surveys", "quotations", "sales-orders", "projects", "inventory", "documents"],
  SURVEYOR: ["dashboard", "leads", "customers", "surveys", "projects"], DESIGNER: ["dashboard", "customers", "surveys", "products", "quotations", "inventory"],
  PURCHASE: ["dashboard", "procurement", "inventory", "warehouses", "products"], STORE: ["dashboard", "procurement", "inventory", "warehouses", "products"],
  INSTALLER: ["dashboard", "projects", "installations", "inventory"], PROJECT_MANAGER: ["dashboard", "projects", "installations", "procurement", "inventory"],
  ACCOUNTS: ["dashboard", "accounts", "customers", "projects", "installations"], SERVICE: ["dashboard", "service", "customers", "installations", "documents"],
  CUSTOMER: ["customer-portal"], STAFF: ["dashboard"], OWNER: [], ADMIN: [],
};
const viewOnlyModules: Partial<Record<UserRole, string[]>> = {
  SALES: ["inventory", "accounts", "service", "installations"], SURVEYOR: ["leads", "customers", "projects"], DESIGNER: ["customers", "products", "inventory"],
  PURCHASE: ["products"], STORE: ["products"], INSTALLER: ["projects"], PROJECT_MANAGER: [], ACCOUNTS: ["customers", "projects"], SERVICE: ["customers", "installations"],
  CUSTOMER: ["customer-portal"], STAFF: ["dashboard"],
};
router.use(async (req, res, next) => {
  try {
    const tenantId = req.auth!.tenantId;
    const role = req.auth!.role as UserRole;
    const module = moduleForPath(req.path);
    const action = req.method === "GET" ? "view" : req.method === "POST" ? "create" : req.method === "PATCH" || req.method === "PUT" ? "edit" : req.method === "DELETE" ? "delete" : "view";
    const override = await prisma.rolePermission.findUnique({ where: { tenantId_role_module_action: { tenantId, role, module, action } }, select: { granted: true } });
    const portalCreate = role === "CUSTOMER" && action === "create" && (req.path === "/portal/tickets" || /^\/portal\/quotations\/[^/]+\/decision$/.test(req.path));
    const defaultAllowed = role === "OWNER" || role === "ADMIN" || portalCreate || ((rolesByModule[role] || []).includes(module) && ((viewOnlyModules[role] || []).includes(module) ? action === "view" : action !== "delete"));
    if (!(override?.granted ?? defaultAllowed)) return res.status(403).json({ success: false, message: `The ${role.toLowerCase()} role cannot ${action} ${module}` });
    if (req.method !== "GET" && req.method !== "HEAD") res.on("finish", () => {
      if (res.statusCode >= 400) return;
      void prisma.auditLog.create({ data: { tenantId, userId: req.auth!.userId, module, action, recordId: typeof req.params.id === "string" ? req.params.id : null, details: req.path === "/assistant" ? "AI request submitted with aggregate-data sharing consent" : `${req.method} ${req.path}`, ipAddress: typeof req.ip === "string" ? req.ip : null } }).catch((error) => console.error("Could not save audit event:", error));

      const noReceiptPaths = ["/assistant", "/messages/whatsapp", "/calendar/lead-follow-up"];
      const shouldSendReceipt = action !== "view" && !noReceiptPaths.includes(req.path) && !req.path.startsWith("/notifications/");
      if (!shouldSendReceipt) return;
      const actionLabel = action === "create" ? "created" : action === "edit" ? "updated" : action === "delete" ? "deleted" : "changed";
      void prisma.user.findUnique({ where: { id: req.auth!.userId }, select: { name: true, email: true, tenant: { select: { name: true } } } })
        .then(async (actor) => {
          if (actor) await sendChangeConfirmation(actor.email, actor.name, actor.tenant.name, module, actionLabel);
        })
        .catch((error) => console.error("Change confirmation email could not be sent:", error));
    });
    next();
  } catch (error) { next(error); }
});

router.get("/company-profile", async (req, res, next) => {
  try {
    const tenantId = req.auth!.tenantId;
    const [company, users, branches, products, warehouses] = await Promise.all([
      prisma.tenant.findUnique({ where: { id: tenantId }, select: { id: true, name: true, slug: true, legalName: true, gstin: true, phone: true, email: true, address: true, logoUrl: true, onboardingCompleted: true } }),
      prisma.user.count({ where: { tenantId } }), prisma.branch.count({ where: { tenantId } }),
      prisma.product.count({ where: { tenantId } }), prisma.warehouse.count({ where: { tenantId } }),
    ]);
    res.json({ success: true, data: { ...company, setup: { users, branches, products, warehouses } } });
  } catch (error) { next(error); }
});

router.patch("/company-profile", async (req, res, next) => {
  try {
    if (!(["OWNER", "ADMIN"] as string[]).includes(req.auth!.role)) return res.status(403).json({ success: false, message: "Only company owners and admins can change company details" });
    const parsed = z.object({ name: z.string().trim().min(2).max(120), legalName: z.string().trim().max(160).optional().nullable(), gstin: z.string().trim().max(20).optional().nullable(), phone: z.string().trim().max(30).optional().nullable(), email: z.union([z.string().email(), z.literal("")]).optional().nullable(), address: z.string().trim().max(2000).optional().nullable(), logoUrl: z.union([z.string().url().max(1000), z.literal("")]).optional().nullable(), onboardingCompleted: z.boolean().optional() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Check the company name, email and logo URL" });
    const company = await prisma.tenant.update({ where: { id: req.auth!.tenantId }, data: { ...parsed.data, legalName: parsed.data.legalName || null, gstin: parsed.data.gstin || null, phone: parsed.data.phone || null, email: parsed.data.email || null, address: parsed.data.address || null, logoUrl: parsed.data.logoUrl || null } });
    res.json({ success: true, data: company });
  } catch (error) { next(error); }
});

router.get("/users", async (req, res, next) => {
  try { res.json({ success: true, data: await prisma.user.findMany({ where: { tenantId: req.auth!.tenantId }, select: { id: true, name: true, email: true, role: true, isActive: true, createdAt: true }, orderBy: { name: "asc" } }) }); }
  catch (error) { next(error); }
});

router.post("/users", async (req, res, next) => {
  try {
    const parsed = z.object({ name: z.string().trim().min(2).max(100), email: z.string().trim().email().transform((value) => value.toLowerCase()), password: z.string().min(6).max(72), role: z.enum(["ADMIN", "SALES", "SURVEYOR", "DESIGNER", "PURCHASE", "STORE", "INSTALLER", "PROJECT_MANAGER", "ACCOUNTS", "SERVICE", "CUSTOMER", "STAFF"]), customerId: z.string().optional() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid team member details" });
    if (parsed.data.role === "CUSTOMER" && (!parsed.data.customerId || !await prisma.customer.findFirst({ where: { id: parsed.data.customerId, tenantId: req.auth!.tenantId }, select: { id: true } }))) return res.status(400).json({ success: false, message: "Link customer portal users to a customer profile in this company" });
    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    const user = await prisma.user.create({ data: { ...parsed.data, passwordHash, tenantId: req.auth!.tenantId }, select: { id: true, name: true, email: true, role: true, isActive: true } });
    res.status(201).json({ success: true, data: user });
  } catch (error) { next(error); }
});

router.get("/permissions", async (req, res, next) => {
  try { res.json({ success: true, data: await prisma.rolePermission.findMany({ where: { tenantId: req.auth!.tenantId }, orderBy: [{ role: "asc" }, { module: "asc" }, { action: "asc" }] }) }); }
  catch (error) { next(error); }
});

router.put("/permissions/:role/:module/:action", async (req, res, next) => {
  try {
    const parsed = z.object({ role: z.enum(["ADMIN", "SALES", "SURVEYOR", "DESIGNER", "PURCHASE", "STORE", "INSTALLER", "PROJECT_MANAGER", "ACCOUNTS", "SERVICE", "CUSTOMER", "STAFF"]), module: z.string().min(2).max(60), action: z.enum(["view", "create", "edit", "delete", "approve", "export"]), granted: z.boolean() }).safeParse({ ...req.params, granted: req.body?.granted });
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid permission details" });
    const { role, module, action, granted } = parsed.data;
    const permission = await prisma.rolePermission.upsert({ where: { tenantId_role_module_action: { tenantId: req.auth!.tenantId, role, module, action } }, create: { tenantId: req.auth!.tenantId, role, module, action, granted }, update: { granted } });
    res.json({ success: true, data: permission });
  } catch (error) { next(error); }
});

router.get("/audit-logs", async (req, res, next) => {
  try { res.json({ success: true, data: await prisma.auditLog.findMany({ where: { tenantId: req.auth!.tenantId }, orderBy: { createdAt: "desc" }, take: 200 }) }); }
  catch (error) { next(error); }
});

router.get("/branches", async (req, res, next) => {
  try { res.json({ success: true, data: await prisma.branch.findMany({ where: { tenantId: req.auth!.tenantId }, orderBy: { name: "asc" } }) }); }
  catch (error) { next(error); }
});

router.post("/branches", async (req, res, next) => {
  try {
    const parsed = z.object({ name: z.string().trim().min(2).max(100), code: z.string().trim().min(2).max(20), address: z.string().max(300).optional(), phone: z.string().max(30).optional() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid branch details" });
    res.status(201).json({ success: true, data: await prisma.branch.create({ data: { ...parsed.data, tenantId: req.auth!.tenantId } }) });
  } catch (error) { next(error); }
});

const assistantRequests = new Map<string, { start: number; count: number }>();
router.post("/assistant", async (req, res, next) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || process.env.GEMINI_PAID_TIER_CONFIRMED !== "true") return res.status(503).json({ success: false, message: "AI helper is off. The owner must configure a paid Gemini API plan and set GEMINI_PAID_TIER_CONFIRMED=true." });
    const parsed = z.object({ question: z.string().trim().min(3).max(800), shareAggregatedData: z.literal(true) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Enter a short question and confirm data sharing." });
    const now = Date.now();
    const current = assistantRequests.get(req.auth!.userId);
    if (current && now - current.start < 60_000 && current.count >= 10) return res.status(429).json({ success: false, message: "AI helper limit reached. Try again in a minute." });
    assistantRequests.set(req.auth!.userId, !current || now - current.start >= 60_000 ? { start: now, count: 1 } : { ...current, count: current.count + 1 });

    const tenantId = req.auth!.tenantId;
    const role = req.auth!.role as UserRole;
    const [leads, projects, products, stockRows] = await Promise.all([
      prisma.lead.groupBy({ by: ["status"], where: { tenantId }, _count: { _all: true } }),
      prisma.project.groupBy({ by: ["status"], where: { tenantId }, _count: { _all: true } }),
      prisma.product.count({ where: { tenantId } }),
      prisma.inventoryStock.findMany({ where: { warehouse: { tenantId } }, select: { quantity: true, reorderLevel: true } }),
    ]);
    const summary = { leadCountsByStage: Object.fromEntries(leads.map(({ status, _count }) => [status, _count._all])), projectCountsByStage: Object.fromEntries(projects.map(({ status, _count }) => [status, _count._all])), productCount: products, lowStockItems: stockRows.filter((row) => Number(row.quantity) <= Number(row.reorderLevel)).length };
    const roleSummary = role === "OWNER" || role === "ADMIN" || role === "ACCOUNTS" || role === "SALES" || role === "PROJECT_MANAGER" ? summary : { projectCountsByStage: summary.projectCountsByStage, productCount: summary.productCount, lowStockItems: summary.lowStockItems };
    const query = parsed.data.question.toLowerCase();
    const intent = /\b(stock|inventory|warehouse|reorder)\b/.test(query) ? "Summarize inventory and low-stock counts." : /\b(lead|pipeline|follow-up)\b/.test(query) ? "Summarize lead counts by status." : /\b(project|installation|stage|milestone)\b/.test(query) ? "Summarize project counts by stage." : null;
    if (!intent) return res.status(400).json({ success: false, message: "Ask about aggregate lead stages, project stages, inventory, or low-stock counts. Do not include names or personal details." });
    const prompt = `You are a brief assistant for a solar ERP workspace. Answer the task using only the aggregate company summary and fixed task below. Never ask for, infer, or reveal names, contact details, invoice values, credentials, or records of any other tenant. If the summary does not answer the task, say so. Do not give legal, tax, financial, electrical-safety, or engineering advice. The summary contains counts only.\nCompany aggregate summary: ${JSON.stringify(roleSummary)}\nTask: ${intent}`;
    const model = process.env.GEMINI_MODEL || "gemini-3.8-flash";
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey }, body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.2, maxOutputTokens: 350 } }), signal: AbortSignal.timeout(20_000) });
    const result = await response.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>; error?: { message?: string } };
    if (!response.ok) return res.status(502).json({ success: false, message: "The AI provider could not answer. Check the Gemini model and billing settings." });
    const answer = result.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("\n").trim();
    if (!answer) return res.status(502).json({ success: false, message: "The AI provider returned no answer." });
    res.json({ success: true, data: { answer } });
  } catch (error) { next(error); }
});

router.get("/dashboard", async (req, res, next) => {
  try {
    const tenantId = req.auth!.tenantId;
    const role = req.auth!.role as UserRole;
    const canSeeFinance = ["OWNER", "ADMIN", "ACCOUNTS"].includes(role);
    const canSeeSalesValues = ["OWNER", "ADMIN", "SALES"].includes(role);
    const now = new Date();
    const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1);
    const [leadCount, projectCount, invoiceAggregate, monthlyInvoices, monthlyRefunds, outstandingInvoices, leadsByStatus, lowStock, stock, projects, overdueInvoices, followUps, activities, team] = await Promise.all([
      prisma.lead.count({ where: { tenantId } }),
      prisma.project.count({ where: { tenantId, status: { not: "COMPLETED" } } }),
      prisma.invoice.aggregate({ where: { tenantId }, _sum: { total: true, paidAmount: true } }),
      prisma.invoice.findMany({ where: { tenantId, issueDate: { gte: sixMonthsAgo } }, select: { issueDate: true, paidAmount: true } }),
      prisma.refund.findMany({ where: { tenantId, createdAt: { gte: sixMonthsAgo } }, select: { createdAt: true, amount: true } }),
      prisma.invoice.findMany({ where: { tenantId, dueDate: { lt: now }, status: { notIn: ["PAID", "CANCELLED"] } }, select: { dueDate: true, total: true, paidAmount: true } }),
      prisma.lead.groupBy({ by: ["status"], where: { tenantId }, _count: { _all: true } }),
      prisma.inventoryStock.findMany({ where: { warehouse: { tenantId } }, include: { product: true, warehouse: true } }),
      prisma.inventoryStock.findMany({ where: { warehouse: { tenantId } }, include: { product: { select: { costPrice: true } } } }),
      prisma.project.findMany({ where: { tenantId, budget: { not: null } }, select: { budget: true, actualCost: true } }),
      prisma.invoice.count({ where: { tenantId, dueDate: { lt: now }, status: { notIn: ["PAID", "CANCELLED"] } } }),
      prisma.lead.findMany({ where: { tenantId, nextFollowUp: { lte: new Date(now.getTime() + 24 * 60 * 60 * 1000) } }, select: { id: true, name: true, nextFollowUp: true, temperature: true }, orderBy: { nextFollowUp: "asc" }, take: 8 }),
      prisma.leadActivity.findMany({ where: { tenantId }, include: { lead: { select: { name: true } } }, orderBy: { createdAt: "desc" }, take: 8 }),
      prisma.lead.groupBy({ by: ["ownerName"], where: { tenantId, ownerName: { not: null } }, _count: { _all: true }, _sum: { estimatedValue: true }, orderBy: { _sum: { estimatedValue: "desc" } }, take: 5 }),
    ]);

    const months = Array.from({ length: 6 }, (_, index) => {
      const date = new Date(now.getFullYear(), now.getMonth() - 5 + index, 1);
      const key = `${date.getFullYear()}-${date.getMonth()}`;
      return { month: date.toLocaleString("en", { month: "short" }), key, value: 0 };
    });
    for (const invoice of monthlyInvoices) {
      const key = `${invoice.issueDate.getFullYear()}-${invoice.issueDate.getMonth()}`;
      const month = months.find((entry) => entry.key === key);
      if (month) month.value += Number(invoice.paidAmount);
    }
    for (const refund of monthlyRefunds) {
      const key = `${refund.createdAt.getFullYear()}-${refund.createdAt.getMonth()}`;
      const month = months.find((entry) => entry.key === key);
      if (month) month.value -= Number(refund.amount);
    }
    const projectBudget = projects.reduce((sum, project) => sum + Number(project.budget || 0), 0);
    const projectCost = projects.reduce((sum, project) => sum + Number(project.actualCost || 0), 0);
    const receivableAgeing = outstandingInvoices.reduce((buckets, invoice) => {
      const daysPastDue = Math.floor((now.getTime() - invoice.dueDate!.getTime()) / (24 * 60 * 60 * 1000));
      const balance = Math.max(0, Number(invoice.total) - Number(invoice.paidAmount));
      const bucket = daysPastDue <= 30 ? "days1to30" : daysPastDue <= 60 ? "days31to60" : daysPastDue <= 90 ? "days61to90" : "daysOver90";
      buckets[bucket] += balance;
      return buckets;
    }, { days1to30: 0, days31to60: 0, days61to90: 0, daysOver90: 0 });

    res.json({
      success: true,
      data: {
        leads: leadCount,
        projects: projectCount,
        lowStock: lowStock.filter((item) => Number(item.quantity) <= Number(item.reorderLevel)).length,
        ...(canSeeFinance ? {
          revenue: months.at(-1)?.value || 0,
          outstanding: Number(invoiceAggregate._sum.total || 0) - Number(invoiceAggregate._sum.paidAmount || 0),
          receivableAgeing,
          stockValuation: stock.reduce((sum, item) => sum + Number(item.quantity) * Number(item.product.costPrice), 0),
          projectMargin: projectBudget ? ((projectBudget - projectCost) / projectBudget) * 100 : 0,
          overdueInvoices,
          monthlyRevenue: months.map(({ month, value }) => ({ month, value })),
        } : {}),
        pipeline: leadsByStatus.map(({ status, _count }) => ({ status, count: _count._all })),
        upcomingFollowUps: followUps,
        recentActivities: activities.map((activity) => ({ id: activity.id, type: activity.type, summary: activity.summary, leadName: activity.lead.name, createdAt: activity.createdAt })),
        ...(canSeeSalesValues ? { team: team.map((member) => ({ name: member.ownerName, leads: member._count._all, ...(canSeeSalesValues ? { pipelineValue: Number(member._sum.estimatedValue || 0) } : {}) })) } : {}),
      },
    });
  } catch (error) {
    next(error);
  }
});

const leadSchema = z.object({
  name: z.string().trim().min(2).max(100),
  phone: z.string().trim().min(8).max(20),
  email: z.string().email().optional().or(z.literal("")),
  location: z.string().trim().max(180).optional(),
  status: z.enum(["NEW", "CONTACTED", "QUALIFIED", "PROPOSAL", "WON", "LOST"]).optional(),
  temperature: z.enum(["COLD", "WARM", "HOT"]).optional(),
  estimatedValue: z.coerce.number().nonnegative().optional(),
  nextFollowUp: z.coerce.date().optional(),
  source: z.string().trim().max(80).optional(),
  whatsappOptIn: z.boolean().optional(),
  ownerName: z.string().trim().max(100).optional(),
  notes: z.string().max(3000).optional(),
});

router.get("/leads", async (req, res, next) => {
  try {
    const search = typeof req.query.search === "string" ? req.query.search : "";
    const leads = await prisma.lead.findMany({
      where: {
        tenantId: req.auth!.tenantId,
        ...(search ? {
          OR: [
            { name: { contains: search } },
            { phone: { contains: search } },
            { email: { contains: search } },
            { location: { contains: search } },
          ],
        } : {}),
      },
      include: { activities: { orderBy: { createdAt: "desc" }, take: 5 } },
      orderBy: { createdAt: "desc" },
    });
    res.json({ success: true, data: leads });
  } catch (error) {
    next(error);
  }
});

router.post("/leads", async (req, res, next) => {
  try {
    const parsed = leadSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid lead details", errors: parsed.error.issues });
    const duplicate = await prisma.lead.findFirst({ where: { tenantId: req.auth!.tenantId, OR: [{ phone: parsed.data.phone }, ...(parsed.data.email ? [{ email: parsed.data.email }] : [])] }, select: { id: true, name: true } });
    if (duplicate) return res.status(409).json({ success: false, message: `Possible duplicate lead: ${duplicate.name}`, duplicateId: duplicate.id });
    const lead = await prisma.lead.create({
      data: {
        tenantId: req.auth!.tenantId,
        ...parsed.data,
        email: parsed.data.email || null,
        estimatedValue: parsed.data.estimatedValue,
      },
    });
    res.status(201).json({ success: true, data: lead });
  } catch (error) {
    next(error);
  }
});

router.patch("/leads/:id", async (req, res, next) => {
  try {
    const parsed = leadSchema.partial().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid lead details" });
    const lead = await prisma.lead.updateMany({
      where: { id: req.params.id, tenantId: req.auth!.tenantId },
      data: parsed.data,
    });
    if (!lead.count) return res.status(404).json({ success: false, message: "Lead not found" });
    res.json({ success: true, data: await prisma.lead.findUnique({ where: { id: req.params.id }, include: { activities: true } }) });
  } catch (error) {
    next(error);
  }
});

router.delete("/leads/:id", async (req, res, next) => {
  try {
    const result = await prisma.lead.deleteMany({ where: { id: req.params.id, tenantId: req.auth!.tenantId } });
    if (!result.count) return res.status(404).json({ success: false, message: "Lead not found" });
    res.json({ success: true, message: "Lead deleted" });
  } catch (error) {
    next(error);
  }
});

router.get("/leads/:id/activities", async (req, res, next) => {
  try {
    const lead = await prisma.lead.findFirst({ where: { id: req.params.id, tenantId: req.auth!.tenantId }, select: { id: true } });
    if (!lead) return res.status(404).json({ success: false, message: "Lead not found" });
    const activities = await prisma.leadActivity.findMany({ where: { leadId: lead.id, tenantId: req.auth!.tenantId }, orderBy: { createdAt: "desc" } });
    res.json({ success: true, data: activities });
  } catch (error) { next(error); }
});

router.post("/leads/:id/activities", async (req, res, next) => {
  try {
    const parsed = z.object({ type: z.enum(["CALL", "WHATSAPP", "EMAIL", "MEETING", "NOTE", "FOLLOW_UP"]), summary: z.string().trim().min(2).max(1000) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid activity details" });
    const lead = await prisma.lead.findFirst({ where: { id: req.params.id, tenantId: req.auth!.tenantId }, select: { id: true } });
    if (!lead) return res.status(404).json({ success: false, message: "Lead not found" });
    const activity = await prisma.leadActivity.create({ data: { ...parsed.data, leadId: lead.id, tenantId: req.auth!.tenantId, createdBy: req.auth!.userId } });
    res.status(201).json({ success: true, data: activity });
  } catch (error) { next(error); }
});

router.post("/messages/whatsapp", async (req, res, next) => {
  try {
    const parsed = z.object({ recipientType: z.enum(["LEAD", "CUSTOMER"]), recipientId: z.string().min(1), parameters: z.array(z.string().trim().max(500)).max(10).default([]) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid WhatsApp template request" });
    const token = process.env.WHATSAPP_ACCESS_TOKEN;
    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    const templateName = process.env.WHATSAPP_TEMPLATE_NAME;
    if (!token || !phoneNumberId || !templateName) return res.status(503).json({ success: false, message: "WhatsApp Business is not configured" });
    const recipient = parsed.data.recipientType === "LEAD"
      ? await prisma.lead.findFirst({ where: { id: parsed.data.recipientId, tenantId: req.auth!.tenantId }, select: { id: true, name: true, phone: true, whatsappOptIn: true } })
      : await prisma.customer.findFirst({ where: { id: parsed.data.recipientId, tenantId: req.auth!.tenantId }, select: { id: true, name: true, phone: true, whatsappOptIn: true } });
    if (!recipient) return res.status(404).json({ success: false, message: "Recipient not found" });
    if (!recipient.whatsappOptIn) return res.status(409).json({ success: false, message: "Record explicit WhatsApp consent before sending a message" });
    const phone = recipient.phone.replace(/[^0-9]/g, "");
    if (phone.length < 10 || phone.length > 15) return res.status(400).json({ success: false, message: "Recipient phone number must include country code" });
    const graphVersion = process.env.WHATSAPP_API_VERSION || "v22.0";
    const response = await fetch(`https://graph.facebook.com/${graphVersion}/${encodeURIComponent(phoneNumberId)}/messages`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ messaging_product: "whatsapp", to: phone, type: "template", template: { name: templateName, language: { code: process.env.WHATSAPP_TEMPLATE_LANGUAGE || "en_US" }, ...(parsed.data.parameters.length ? { components: [{ type: "body", parameters: parsed.data.parameters.map((text) => ({ type: "text", text })) }] } : {}) } }) });
    const result = await response.json() as { messages?: { id?: string }[]; error?: { message?: string } };
    if (!response.ok) return res.status(502).json({ success: false, message: result.error?.message || "WhatsApp could not send this template" });
    if (parsed.data.recipientType === "LEAD") await prisma.leadActivity.create({ data: { tenantId: req.auth!.tenantId, leadId: recipient.id, createdBy: req.auth!.userId, type: "WHATSAPP", summary: `Template ${templateName} sent` } });
    res.status(202).json({ success: true, data: { messageId: result.messages?.[0]?.id || null, recipient: recipient.name } });
  } catch (error) { next(error); }
});

router.post("/calendar/lead-follow-up", async (req, res, next) => {
  try {
    const parsed = z.object({ leadId: z.string().min(1) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Choose a lead to sync" });
    const lead = await prisma.lead.findFirst({ where: { id: parsed.data.leadId, tenantId: req.auth!.tenantId } });
    if (!lead) return res.status(404).json({ success: false, message: "Lead not found" });
    if (!lead.nextFollowUp) return res.status(409).json({ success: false, message: "Set a follow-up date before syncing to Calendar" });
    const accessToken = await getGoogleAccessToken();
    if (!accessToken) return res.status(503).json({ success: false, message: "Google Calendar OAuth is not configured" });
    const start = new Date(lead.nextFollowUp); start.setHours(10, 0, 0, 0);
    const end = new Date(start.getTime() + 30 * 60 * 1000);
    const event = { summary: `Solar follow-up · ${lead.name}`, description: `Lead ${lead.name}\nPhone: ${lead.phone}\n${lead.location || ""}`, start: { dateTime: start.toISOString(), timeZone: "Asia/Kolkata" }, end: { dateTime: end.toISOString(), timeZone: "Asia/Kolkata" } };
    const calendarId = process.env.GOOGLE_CALENDAR_ID || "primary";
    const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events${lead.calendarEventId ? `/${encodeURIComponent(lead.calendarEventId)}` : ""}`;
    const response = await fetch(url, { method: lead.calendarEventId ? "PATCH" : "POST", headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" }, body: JSON.stringify(event) });
    const result = await response.json() as { id?: string; error?: { message?: string } };
    if (!response.ok || !result.id) return res.status(502).json({ success: false, message: result.error?.message || "Google Calendar could not save this event" });
    await prisma.lead.update({ where: { id: lead.id }, data: { calendarEventId: result.id } });
    await prisma.leadActivity.create({ data: { tenantId: req.auth!.tenantId, leadId: lead.id, createdBy: req.auth!.userId, type: "FOLLOW_UP", summary: "Follow-up synced to Google Calendar" } });
    res.json({ success: true, message: "Follow-up synced to Google Calendar" });
  } catch (error) { next(error); }
});

router.post("/leads/:id/convert-to-customer", async (req, res, next) => {
  try {
    const lead = await prisma.lead.findFirst({ where: { id: req.params.id, tenantId: req.auth!.tenantId } });
    if (!lead) return res.status(404).json({ success: false, message: "Lead not found" });
    const existing = await prisma.customer.findFirst({ where: { tenantId: req.auth!.tenantId, phone: lead.phone }, select: { id: true, name: true } });
    if (existing) return res.status(409).json({ success: false, message: `A customer with this phone already exists: ${existing.name}` });
    const customer = await prisma.$transaction(async (tx) => {
      const saved = await tx.customer.create({ data: { tenantId: req.auth!.tenantId, name: lead.name, phone: lead.phone, email: lead.email, address: lead.location, notes: lead.notes } });
      await tx.lead.update({ where: { id: lead.id }, data: { status: "WON" } });
      await tx.leadActivity.create({ data: { tenantId: req.auth!.tenantId, leadId: lead.id, createdBy: req.auth!.userId, type: "NOTE", summary: "Converted to customer profile" } });
      return saved;
    });
    res.status(201).json({ success: true, data: customer });
  } catch (error) { next(error); }
});

const customerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  phone: z.string().trim().min(8).max(20),
  email: z.string().email().optional().or(z.literal("")),
  gstin: z.string().trim().max(20).optional(),
  address: z.string().trim().max(300).optional(),
  city: z.string().trim().max(100).optional(),
  state: z.string().trim().max(100).optional(),
  whatsappOptIn: z.boolean().optional(),
  notes: z.string().max(3000).optional(),
});

router.get("/customers", async (req, res, next) => {
  try {
    const customers = await prisma.customer.findMany({
      where: { tenantId: req.auth!.tenantId },
      include: { sites: true, projects: true, quotations: true, invoices: true, tickets: true },
      orderBy: { createdAt: "desc" },
    });
    res.json({ success: true, data: customers });
  } catch (error) {
    next(error);
  }
});

router.get("/customers/:id/360", async (req, res, next) => {
  try {
    const customer = await prisma.customer.findFirst({ where: { id: req.params.id, tenantId: req.auth!.tenantId }, include: { sites: { include: { surveys: { include: { solarDesign: true } } } }, projects: { include: { tasks: true, milestones: true, installations: true, expenses: true } }, quotations: { include: { items: true } }, invoices: { include: { payments: true } }, tickets: { include: { visits: true } } } });
    if (!customer) return res.status(404).json({ success: false, message: "Customer not found" });
    res.json({ success: true, data: customer });
  } catch (error) { next(error); }
});

router.post("/customers", async (req, res, next) => {
  try {
    const parsed = customerSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid customer details" });
    if (await prisma.customer.findFirst({ where: { tenantId: req.auth!.tenantId, phone: parsed.data.phone }, select: { id: true } })) return res.status(409).json({ success: false, message: "A customer with this phone number already exists" });
    const customer = await prisma.customer.create({
      data: { tenantId: req.auth!.tenantId, ...parsed.data, email: parsed.data.email || null },
    });
    res.status(201).json({ success: true, data: customer });
  } catch (error) {
    next(error);
  }
});

router.get("/sites", async (req, res, next) => {
  try { res.json({ success: true, data: await prisma.customerSite.findMany({ where: { customer: { tenantId: req.auth!.tenantId } }, include: { customer: true, surveys: true }, orderBy: { createdAt: "desc" } }) }); }
  catch (error) { next(error); }
});

router.post("/sites", async (req, res, next) => {
  try {
    const parsed = z.object({ customerId: z.string().min(1), name: z.string().trim().min(2).max(120), address: z.string().trim().min(5).max(500), latitude: z.coerce.number().min(-90).max(90).optional(), longitude: z.coerce.number().min(-180).max(180).optional() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid customer site details" });
    if (!await prisma.customer.findFirst({ where: { id: parsed.data.customerId, tenantId: req.auth!.tenantId }, select: { id: true } })) return res.status(404).json({ success: false, message: "Customer not found" });
    res.status(201).json({ success: true, data: await prisma.customerSite.create({ data: parsed.data, include: { customer: true } }) });
  } catch (error) { next(error); }
});

router.patch("/sites/:id", async (req, res, next) => {
  try {
    const parsed = z.object({ name: z.string().trim().min(2).max(120).optional(), address: z.string().trim().min(5).max(500).optional(), latitude: z.coerce.number().min(-90).max(90).nullable().optional(), longitude: z.coerce.number().min(-180).max(180).nullable().optional() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid site update" });
    const site = await prisma.customerSite.findFirst({ where: { id: req.params.id, customer: { tenantId: req.auth!.tenantId } }, select: { id: true } });
    if (!site) return res.status(404).json({ success: false, message: "Site not found" });
    res.json({ success: true, data: await prisma.customerSite.update({ where: { id: site.id }, data: parsed.data, include: { customer: true } }) });
  } catch (error) { next(error); }
});

router.patch("/customers/:id", async (req, res, next) => {
  try {
    const parsed = customerSchema.partial().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid customer details" });
    const result = await prisma.customer.updateMany({ where: { id: req.params.id, tenantId: req.auth!.tenantId }, data: { ...parsed.data, ...(parsed.data.email === undefined ? {} : { email: parsed.data.email || null }) } });
    if (!result.count) return res.status(404).json({ success: false, message: "Customer not found" });
    res.json({ success: true, data: await prisma.customer.findFirst({ where: { id: req.params.id, tenantId: req.auth!.tenantId }, include: { sites: true, projects: true, invoices: true, tickets: true, quotations: true } }) });
  } catch (error) { next(error); }
});

router.delete("/customers/:id", async (req, res, next) => {
  try {
    const result = await prisma.customer.deleteMany({ where: { id: req.params.id, tenantId: req.auth!.tenantId } });
    if (!result.count) return res.status(404).json({ success: false, message: "Customer not found" });
    res.json({ success: true, message: "Customer deleted" });
  } catch (error) { next(error); }
});

const surveySchema = z.object({
  leadId: z.string().optional(),
  siteId: z.string().optional(),
  surveyedBy: z.string().optional(),
  status: z.string().optional(),
  latitude: z.coerce.number().optional(),
  longitude: z.coerce.number().optional(),
  roofAreaSqFt: z.coerce.number().nonnegative().optional(),
  shadeLossPercent: z.coerce.number().min(0).max(80).optional(),
  monthlyUnits: z.coerce.number().nonnegative().optional(),
  monthlyBill: z.coerce.number().nonnegative().optional(),
  systemType: z.enum(["ON_GRID", "OFF_GRID", "HYBRID"]).optional(),
  recommendedKw: z.coerce.number().nonnegative().optional(),
  notes: z.string().optional(),
});

router.get("/surveys", async (req, res, next) => {
  try {
    const surveys = await prisma.siteSurvey.findMany({
      where: { tenantId: req.auth!.tenantId },
      include: { site: true, solarDesign: { include: { bomItems: { include: { product: true } } } } },
      orderBy: { createdAt: "desc" },
    });
    res.json({ success: true, data: surveys });
  } catch (error) {
    next(error);
  }
});

router.post("/surveys", async (req, res, next) => {
  try {
    const parsed = surveySchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid survey details" });
    if (parsed.data.leadId && !await prisma.lead.findFirst({ where: { id: parsed.data.leadId, tenantId: req.auth!.tenantId }, select: { id: true } })) return res.status(404).json({ success: false, message: "Lead not found" });
    if (parsed.data.siteId && !await prisma.customerSite.findFirst({ where: { id: parsed.data.siteId, customer: { tenantId: req.auth!.tenantId } }, select: { id: true } })) return res.status(404).json({ success: false, message: "Customer site not found" });
    const survey = await prisma.siteSurvey.create({
      data: { tenantId: req.auth!.tenantId, ...parsed.data },
    });
    res.status(201).json({ success: true, data: survey });
  } catch (error) {
    next(error);
  }
});

router.post("/surveys/:id/design", async (req, res, next) => {
  try {
    const parsed = z.object({ capacityKw: z.coerce.number().positive(), panelCount: z.coerce.number().int().positive(), panelWatt: z.coerce.number().int().positive(), inverterKw: z.coerce.number().positive(), batteryKwh: z.coerce.number().nonnegative().optional(), annualGenerationKwh: z.coerce.number().nonnegative().optional(), estimatedCost: z.coerce.number().nonnegative().optional() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid solar design" });
    const survey = await prisma.siteSurvey.findFirst({ where: { id: req.params.id, tenantId: req.auth!.tenantId }, select: { id: true } });
    if (!survey) return res.status(404).json({ success: false, message: "Site survey not found" });
    const panelCost = parsed.data.estimatedCost ? parsed.data.estimatedCost * 0.55 / parsed.data.panelCount : 0;
    const inverterCost = parsed.data.estimatedCost ? parsed.data.estimatedCost * 0.18 : 0;
    const balanceCost = parsed.data.estimatedCost ? parsed.data.estimatedCost * 0.27 : 0;
    const design = await prisma.solarDesign.create({ data: { surveyId: survey.id, ...parsed.data, bomItems: { create: [
      { description: `${parsed.data.panelWatt} W solar panels`, quantity: parsed.data.panelCount, unitPrice: panelCost, gstPercent: 12 },
      { description: `${parsed.data.inverterKw} kW inverter`, quantity: 1, unitPrice: inverterCost, gstPercent: 18 },
      { description: "Mounting, protection, cables and balance of system", quantity: 1, unitPrice: balanceCost, gstPercent: 18 },
      ...(Number(parsed.data.batteryKwh || 0) > 0 ? [{ description: `${parsed.data.batteryKwh} kWh battery storage`, quantity: 1, unitPrice: 0, gstPercent: 18 }] : []),
    ] } }, include: { bomItems: true } });
    res.status(201).json({ success: true, data: design });
  } catch (error) { next(error); }
});

const productSchema = z.object({
  sku: z.string().trim().min(1).max(50),
  name: z.string().trim().min(2).max(150),
  category: z.string().trim().min(2).max(50),
  brand: z.string().trim().max(80).optional(),
  unit: z.string().trim().max(20).optional(),
  salePrice: z.coerce.number().nonnegative(),
  costPrice: z.coerce.number().nonnegative(),
  gstPercent: z.coerce.number().min(0).max(100).optional(),
  warrantyMonths: z.coerce.number().int().nonnegative().optional(),
});

router.get("/products", async (req, res, next) => {
  try {
    res.json({ success: true, data: await prisma.product.findMany({ where: { tenantId: req.auth!.tenantId }, include: { stock: true }, orderBy: { name: "asc" } }) });
  } catch (error) {
    next(error);
  }
});

router.post("/products", async (req, res, next) => {
  try {
    const parsed = productSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid product details" });
    const product = await prisma.product.create({ data: { tenantId: req.auth!.tenantId, ...parsed.data } });
    res.status(201).json({ success: true, data: product });
  } catch (error) {
    next(error);
  }
});

router.get("/projects", async (req, res, next) => {
  try {
    const projects = await prisma.project.findMany({
      where: { tenantId: req.auth!.tenantId },
      include: { customer: true, tasks: true, milestones: true, installations: true },
      orderBy: { createdAt: "desc" },
    });
    res.json({ success: true, data: projects });
  } catch (error) {
    next(error);
  }
});

router.post("/projects", async (req, res, next) => {
  try {
    const schema = z.object({
      number: z.string().min(1),
      name: z.string().min(2),
      customerId: z.string().optional(),
      capacityKw: z.coerce.number().optional(),
      status: z.enum(["PLANNED", "SURVEY", "PROCUREMENT", "INSTALLATION", "COMMISSIONING", "COMPLETED", "ON_HOLD"]).optional(),
      progress: z.coerce.number().int().min(0).max(100).optional(),
      budget: z.coerce.number().nonnegative().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid project details" });
    if (parsed.data.customerId && !await prisma.customer.findFirst({ where: { id: parsed.data.customerId, tenantId: req.auth!.tenantId }, select: { id: true } })) return res.status(404).json({ success: false, message: "Customer not found" });
    const project = await prisma.project.create({ data: { tenantId: req.auth!.tenantId, ...parsed.data } });
    res.status(201).json({ success: true, data: project });
  } catch (error) {
    next(error);
  }
});

router.patch("/projects/:id", async (req, res, next) => {
  try {
    const schema = z.object({ name: z.string().min(2).optional(), status: z.enum(["PLANNED", "SURVEY", "PROCUREMENT", "INSTALLATION", "COMMISSIONING", "COMPLETED", "ON_HOLD"]).optional(), progress: z.coerce.number().int().min(0).max(100).optional(), budget: z.coerce.number().nonnegative().optional(), actualCost: z.coerce.number().nonnegative().optional(), targetDate: z.coerce.date().optional() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid project updates" });
    const result = await prisma.project.updateMany({ where: { id: req.params.id, tenantId: req.auth!.tenantId }, data: parsed.data });
    if (!result.count) return res.status(404).json({ success: false, message: "Project not found" });
    res.json({ success: true, data: await prisma.project.findFirst({ where: { id: req.params.id, tenantId: req.auth!.tenantId }, include: { customer: true, tasks: true, milestones: true } }) });
  } catch (error) { next(error); }
});

router.post("/projects/:id/tasks", async (req, res, next) => {
  try {
    const parsed = z.object({ title: z.string().trim().min(2).max(180), assignee: z.string().optional(), status: z.string().optional(), dueDate: z.coerce.date().optional() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid task details" });
    const project = await prisma.project.findFirst({ where: { id: req.params.id, tenantId: req.auth!.tenantId }, select: { id: true } });
    if (!project) return res.status(404).json({ success: false, message: "Project not found" });
    res.status(201).json({ success: true, data: await prisma.projectTask.create({ data: { projectId: project.id, ...parsed.data } }) });
  } catch (error) { next(error); }
});

router.post("/projects/:id/milestones", async (req, res, next) => {
  try {
    const parsed = z.object({ title: z.string().trim().min(2).max(180), dueDate: z.coerce.date().optional() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid milestone details" });
    const project = await prisma.project.findFirst({ where: { id: req.params.id, tenantId: req.auth!.tenantId }, select: { id: true } });
    if (!project) return res.status(404).json({ success: false, message: "Project not found" });
    res.status(201).json({ success: true, data: await prisma.projectMilestone.create({ data: { projectId: project.id, ...parsed.data } }) });
  } catch (error) { next(error); }
});

router.get("/invoices", async (req, res, next) => {
  try {
    res.json({ success: true, data: await prisma.invoice.findMany({ where: { tenantId: req.auth!.tenantId }, include: { customer: true, payments: true }, orderBy: { issueDate: "desc" } }) });
  } catch (error) {
    next(error);
  }
});

router.post("/invoices", async (req, res, next) => {
  try {
    const schema = z.object({
      number: z.string().min(1),
      customerId: z.string().optional(),
      subtotal: z.coerce.number().nonnegative(),
      gstAmount: z.coerce.number().nonnegative(),
      total: z.coerce.number().nonnegative(),
      dueDate: z.coerce.date().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid invoice details" });
    if (parsed.data.customerId && !await prisma.customer.findFirst({ where: { id: parsed.data.customerId, tenantId: req.auth!.tenantId }, select: { id: true } })) return res.status(404).json({ success: false, message: "Customer not found" });
    const invoice = await prisma.invoice.create({ data: { tenantId: req.auth!.tenantId, ...parsed.data } });
    res.status(201).json({ success: true, data: invoice });
  } catch (error) {
    next(error);
  }
});

router.post("/invoices/:id/payments", async (req, res, next) => {
  try {
    const parsed = z.object({ amount: z.coerce.number().positive(), method: z.enum(["CASH", "BANK_TRANSFER", "UPI", "CARD", "RAZORPAY", "CHEQUE", "OTHER"]), reference: z.string().max(120).optional() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid payment details" });
    const invoice = await prisma.invoice.findFirst({ where: { id: req.params.id, tenantId: req.auth!.tenantId } });
    if (!invoice) return res.status(404).json({ success: false, message: "Invoice not found" });
    const balance = Number(invoice.total) - Number(invoice.paidAmount);
    if (parsed.data.amount > balance) return res.status(400).json({ success: false, message: "Payment exceeds the invoice balance" });
    const paidAmount = Number(invoice.paidAmount) + parsed.data.amount;
    const payment = await prisma.$transaction(async (tx) => {
      const saved = await tx.payment.create({ data: { invoiceId: invoice.id, ...parsed.data } });
      await tx.invoice.update({ where: { id: invoice.id }, data: { paidAmount, status: paidAmount >= Number(invoice.total) ? "PAID" : "PART_PAID" } });
      return saved;
    });
    res.status(201).json({ success: true, data: payment });
  } catch (error) { next(error); }
});

router.get("/expenses", async (req, res, next) => {
  try {
    res.json({ success: true, data: await prisma.expense.findMany({ where: { OR: [{ tenantId: req.auth!.tenantId }, { project: { tenantId: req.auth!.tenantId } }] }, include: { project: true }, orderBy: { expenseDate: "desc" } }) });
  } catch (error) { next(error); }
});

router.post("/expenses", async (req, res, next) => {
  try {
    const parsed = z.object({ projectId: z.string().optional(), category: z.string().trim().min(2).max(80), description: z.string().max(500).optional(), amount: z.coerce.number().positive(), expenseDate: z.coerce.date().optional() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid expense details" });
    if (parsed.data.projectId && !await prisma.project.findFirst({ where: { id: parsed.data.projectId, tenantId: req.auth!.tenantId }, select: { id: true } })) return res.status(404).json({ success: false, message: "Project not found" });
    const expense = await prisma.$transaction(async (tx) => {
      const saved = await tx.expense.create({ data: { ...parsed.data, tenantId: req.auth!.tenantId } });
      if (parsed.data.projectId) await tx.project.update({ where: { id: parsed.data.projectId }, data: { actualCost: { increment: parsed.data.amount } } });
      return saved;
    });
    res.status(201).json({ success: true, data: expense });
  } catch (error) { next(error); }
});

router.get("/sales-orders", async (req, res, next) => {
  try { res.json({ success: true, data: await prisma.salesOrder.findMany({ where: { tenantId: req.auth!.tenantId }, include: { quotation: { include: { customer: true } }, projects: true }, orderBy: { createdAt: "desc" } }) }); }
  catch (error) { next(error); }
});

router.post("/sales-orders", async (req, res, next) => {
  try {
    const parsed = z.object({ number: z.string().trim().min(1), quotationId: z.string().min(1) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "A sales order number and approved quotation are required" });
    const quotation = await prisma.quotation.findFirst({ where: { id: parsed.data.quotationId, tenantId: req.auth!.tenantId, status: "APPROVED" } });
    if (!quotation) return res.status(404).json({ success: false, message: "Approved quotation not found" });
    const order = await prisma.salesOrder.create({ data: { tenantId: req.auth!.tenantId, number: parsed.data.number, quotationId: quotation.id, total: quotation.total } });
    res.status(201).json({ success: true, data: order });
  } catch (error) { next(error); }
});

router.get("/tickets", async (req, res, next) => {
  try {
    res.json({ success: true, data: await prisma.serviceTicket.findMany({ where: { tenantId: req.auth!.tenantId }, include: { customer: true, visits: true }, orderBy: { createdAt: "desc" } }) });
  } catch (error) {
    next(error);
  }
});

router.post("/tickets", async (req, res, next) => {
  try {
    const schema = z.object({
      number: z.string().min(1),
      subject: z.string().min(3),
      description: z.string().optional(),
      customerId: z.string().optional(),
      priority: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).optional(),
      assignee: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid ticket details" });
    if (parsed.data.customerId && !await prisma.customer.findFirst({ where: { id: parsed.data.customerId, tenantId: req.auth!.tenantId }, select: { id: true } })) return res.status(404).json({ success: false, message: "Customer not found" });
    const ticket = await prisma.serviceTicket.create({ data: { tenantId: req.auth!.tenantId, ...parsed.data } });
    res.status(201).json({ success: true, data: ticket });
  } catch (error) {
    next(error);
  }
});

router.patch("/tickets/:id", async (req, res, next) => {
  try {
    const parsed = z.object({ status: z.enum(["OPEN", "ASSIGNED", "IN_PROGRESS", "RESOLVED", "CLOSED"]).optional(), priority: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).optional(), assignee: z.string().optional(), slaDueAt: z.coerce.date().optional() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid ticket updates" });
    const result = await prisma.serviceTicket.updateMany({ where: { id: req.params.id, tenantId: req.auth!.tenantId }, data: parsed.data });
    if (!result.count) return res.status(404).json({ success: false, message: "Ticket not found" });
    res.json({ success: true, data: await prisma.serviceTicket.findFirst({ where: { id: req.params.id, tenantId: req.auth!.tenantId }, include: { customer: true, visits: true } }) });
  } catch (error) { next(error); }
});

router.post("/tickets/:id/visits", async (req, res, next) => {
  try {
    const parsed = z.object({ scheduledAt: z.coerce.date(), technician: z.string().optional(), status: z.string().optional(), notes: z.string().max(2000).optional() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid service visit details" });
    const ticket = await prisma.serviceTicket.findFirst({ where: { id: req.params.id, tenantId: req.auth!.tenantId }, select: { id: true } });
    if (!ticket) return res.status(404).json({ success: false, message: "Ticket not found" });
    res.status(201).json({ success: true, data: await prisma.serviceVisit.create({ data: { ticketId: ticket.id, ...parsed.data } }) });
  } catch (error) { next(error); }
});

router.get("/approved-quotations", async (req, res, next) => {
  try { res.json({ success: true, data: await prisma.quotation.findMany({ where: { tenantId: req.auth!.tenantId, status: "APPROVED" }, select: { id: true, number: true, total: true }, orderBy: { createdAt: "desc" } }) }); }
  catch (error) { next(error); }
});

router.get("/quotations", async (req, res, next) => {
  try {
    res.json({
      success: true,
      data: await prisma.quotation.findMany({
        where: { tenantId: req.auth!.tenantId },
        include: { customer: true, items: true },
        orderBy: { createdAt: "desc" },
      }),
    });
  } catch (error) {
    next(error);
  }
});

router.post("/quotations", async (req, res, next) => {
  try {
    const schema = z.object({
      number: z.string().min(1),
      customerId: z.string().optional(),
      subtotal: z.coerce.number().nonnegative(),
      discount: z.coerce.number().nonnegative().optional(),
      gstAmount: z.coerce.number().nonnegative(),
      total: z.coerce.number().nonnegative(),
      validUntil: z.coerce.date().optional(),
      notes: z.string().optional(),
      items: z.array(z.object({
        description: z.string().min(1),
        quantity: z.coerce.number().positive(),
        unitPrice: z.coerce.number().nonnegative(),
        gstPercent: z.coerce.number().min(0).max(100),
        lineTotal: z.coerce.number().nonnegative(),
      })).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid quotation details" });
    if (parsed.data.customerId && !await prisma.customer.findFirst({ where: { id: parsed.data.customerId, tenantId: req.auth!.tenantId }, select: { id: true } })) return res.status(404).json({ success: false, message: "Customer not found" });
    const { items, ...quotationData } = parsed.data;
    const quotation = await prisma.quotation.create({
      data: {
        tenantId: req.auth!.tenantId,
        ...quotationData,
        items: items?.length ? { create: items } : undefined,
      },
      include: { customer: true, items: true },
    });
    res.status(201).json({ success: true, data: quotation });
  } catch (error) {
    next(error);
  }
});

router.patch("/quotations/:id", async (req, res, next) => {
  try {
    const schema = z.object({ status: z.enum(["DRAFT", "SENT", "APPROVED", "REJECTED", "EXPIRED"]) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid quotation status" });
    const result = await prisma.quotation.updateMany({
      where: { id: req.params.id, tenantId: req.auth!.tenantId },
      data: { status: parsed.data.status },
    });
    if (!result.count) return res.status(404).json({ success: false, message: "Quotation not found" });
    res.json({ success: true, message: "Quotation updated" });
  } catch (error) {
    next(error);
  }
});

router.get("/vendors", async (req, res, next) => {
  try {
    res.json({ success: true, data: await prisma.vendor.findMany({ where: { tenantId: req.auth!.tenantId }, include: { purchaseOrders: true }, orderBy: { name: "asc" } }) });
  } catch (error) {
    next(error);
  }
});

router.post("/vendors", async (req, res, next) => {
  try {
    const schema = z.object({
      name: z.string().min(2),
      contactName: z.string().optional(),
      phone: z.string().optional(),
      email: z.string().email().optional().or(z.literal("")),
      gstin: z.string().optional(),
      address: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid vendor details" });
    const vendor = await prisma.vendor.create({
      data: { tenantId: req.auth!.tenantId, ...parsed.data, email: parsed.data.email || null },
    });
    res.status(201).json({ success: true, data: vendor });
  } catch (error) {
    next(error);
  }
});

router.get("/purchase-orders", async (req, res, next) => {
  try {
    res.json({ success: true, data: await prisma.purchaseOrder.findMany({ where: { tenantId: req.auth!.tenantId }, include: { vendor: true, receipts: true, items: { include: { product: true } } }, orderBy: { createdAt: "desc" } }) });
  } catch (error) {
    next(error);
  }
});

router.post("/purchase-orders", async (req, res, next) => {
  try {
    const schema = z.object({
      number: z.string().min(1),
      vendorId: z.string().min(1),
      items: z.array(z.object({ productId: z.string().min(1), quantity: z.coerce.number().positive(), unitPrice: z.coerce.number().nonnegative(), gstPercent: z.coerce.number().min(0).max(100) })).optional(),
      productId: z.string().optional(), quantity: z.coerce.number().positive().optional(), unitPrice: z.coerce.number().nonnegative().optional(), gstPercent: z.coerce.number().min(0).max(100).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid purchase order details" });
    if (!await prisma.vendor.findFirst({ where: { id: parsed.data.vendorId, tenantId: req.auth!.tenantId }, select: { id: true } })) return res.status(404).json({ success: false, message: "Vendor not found" });
    const items = parsed.data.items || (parsed.data.productId && parsed.data.quantity !== undefined && parsed.data.unitPrice !== undefined ? [{ productId: parsed.data.productId, quantity: parsed.data.quantity, unitPrice: parsed.data.unitPrice, gstPercent: parsed.data.gstPercent ?? 18 }] : []);
    if (!items.length) return res.status(400).json({ success: false, message: "Add at least one purchase order line item" });
    const availableProducts = await prisma.product.findMany({ where: { tenantId: req.auth!.tenantId, id: { in: items.map((item) => item.productId) } }, select: { id: true } });
    if (availableProducts.length !== new Set(items.map((item) => item.productId)).size) return res.status(404).json({ success: false, message: "One or more products were not found" });
    const subtotal = items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
    const gstAmount = items.reduce((sum, item) => sum + item.quantity * item.unitPrice * item.gstPercent / 100, 0);
    const purchaseOrder = await prisma.purchaseOrder.create({ data: { tenantId: req.auth!.tenantId, number: parsed.data.number, vendorId: parsed.data.vendorId, subtotal, gstAmount, total: subtotal + gstAmount, items: { create: items.map((item) => ({ ...item, lineTotal: item.quantity * item.unitPrice })) } }, include: { items: { include: { product: true } }, vendor: true } });
    res.status(201).json({ success: true, data: purchaseOrder });
  } catch (error) {
    next(error);
  }
});

router.post("/purchase-orders/:id/receipts", async (req, res, next) => {
  try {
    const parsed = z.object({ number: z.string().trim().min(1), status: z.enum(["RECEIVED", "PARTIAL"]).optional(), warehouseId: z.string().optional(), items: z.array(z.object({ purchaseOrderItemId: z.string().min(1), quantity: z.coerce.number().positive() })).optional() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid goods receipt" });
    const order = await prisma.purchaseOrder.findFirst({ where: { id: req.params.id, tenantId: req.auth!.tenantId }, include: { items: true } });
    if (!order) return res.status(404).json({ success: false, message: "Purchase order not found" });
    if (!parsed.data.items?.length) return res.status(400).json({ success: false, message: "Enter the received quantities for this delivery" });
    if (!parsed.data.warehouseId || !await prisma.warehouse.findFirst({ where: { id: parsed.data.warehouseId, tenantId: req.auth!.tenantId }, select: { id: true } })) return res.status(404).json({ success: false, message: "A valid receiving warehouse is required" });
    const orderLines = new Map(order.items.map((item) => [item.id, item]));
    for (const item of parsed.data.items) {
      const orderLine = orderLines.get(item.purchaseOrderItemId);
      if (!orderLine || Number(orderLine.receivedQuantity) + item.quantity > Number(orderLine.quantity)) return res.status(400).json({ success: false, message: "Received quantity exceeds the remaining purchase order quantity" });
    }
    const receipt = await prisma.$transaction(async (tx) => {
      const saved = await tx.goodsReceipt.create({ data: { purchaseOrderId: order.id, number: parsed.data.number, status: parsed.data.status || "RECEIVED", items: { create: parsed.data.items } } });
      for (const received of parsed.data.items!) {
        const orderLine = orderLines.get(received.purchaseOrderItemId)!;
        const currentStock = await tx.inventoryStock.findUnique({ where: { warehouseId_productId: { warehouseId: parsed.data.warehouseId!, productId: orderLine.productId } } });
        const before = Number(currentStock?.quantity || 0);
        const stock = await tx.inventoryStock.upsert({ where: { warehouseId_productId: { warehouseId: parsed.data.warehouseId!, productId: orderLine.productId } }, create: { warehouseId: parsed.data.warehouseId!, productId: orderLine.productId, quantity: received.quantity }, update: { quantity: { increment: received.quantity } } });
        await tx.purchaseOrderItem.update({ where: { id: orderLine.id }, data: { receivedQuantity: { increment: received.quantity } } });
        await tx.inventoryTransaction.create({ data: { tenantId: req.auth!.tenantId, stockId: stock.id, userId: req.auth!.userId, type: "GOODS_RECEIPT", quantity: received.quantity, quantityBefore: before, quantityAfter: Number(stock.quantity), reference: parsed.data.number } });
      }
      const complete = order.items.every((line) => Number(line.receivedQuantity) + (parsed.data.items!.find((received) => received.purchaseOrderItemId === line.id)?.quantity || 0) >= Number(line.quantity));
      await tx.purchaseOrder.update({ where: { id: order.id }, data: { status: complete ? "RECEIVED" : "PARTIALLY_RECEIVED" } });
      return saved;
    });
    res.status(201).json({ success: true, data: receipt });
  } catch (error) { next(error); }
});

router.get("/warehouses", async (req, res, next) => {
  try {
    res.json({ success: true, data: await prisma.warehouse.findMany({ where: { tenantId: req.auth!.tenantId }, include: { stock: { include: { product: true, serialNumbers: true } } }, orderBy: { name: "asc" } }) });
  } catch (error) {
    next(error);
  }
});

router.get("/inventory", async (req, res, next) => {
  try {
    const stock = await prisma.inventoryStock.findMany({ where: { warehouse: { tenantId: req.auth!.tenantId } }, include: { product: true, warehouse: true, serialNumbers: true }, orderBy: [{ product: { name: "asc" } }, { warehouse: { name: "asc" } }] });
    res.json({ success: true, data: stock });
  } catch (error) { next(error); }
});

router.post("/inventory/adjustments", async (req, res, next) => {
  try {
    const parsed = z.object({ warehouseId: z.string().min(1), productId: z.string().min(1), action: z.enum(["RECEIPT", "ISSUE"]), quantity: z.coerce.number().positive(), reorderLevel: z.coerce.number().nonnegative().optional() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid stock adjustment" });
    const { warehouseId, productId, action, quantity, reorderLevel } = parsed.data;
    const [warehouse, product] = await Promise.all([
      prisma.warehouse.findFirst({ where: { id: warehouseId, tenantId: req.auth!.tenantId }, select: { id: true } }),
      prisma.product.findFirst({ where: { id: productId, tenantId: req.auth!.tenantId }, select: { id: true } }),
    ]);
    if (!warehouse || !product) return res.status(404).json({ success: false, message: "Warehouse or product not found" });
    const stock = await prisma.$transaction(async (tx) => {
      const current = await tx.inventoryStock.findUnique({ where: { warehouseId_productId: { warehouseId, productId } } });
      const before = Number(current?.quantity || 0);
      let updated;
      if (action === "RECEIPT") updated = await tx.inventoryStock.upsert({ where: { warehouseId_productId: { warehouseId, productId } }, create: { warehouseId, productId, quantity, reorderLevel: reorderLevel ?? 0 }, update: { quantity: { increment: quantity }, ...(reorderLevel === undefined ? {} : { reorderLevel }) } });
      else {
        const result = await tx.inventoryStock.updateMany({ where: { warehouseId, productId, quantity: { gte: quantity } }, data: { quantity: { decrement: quantity } } });
        if (!result.count) throw new Error("Not enough stock available for this issue");
        updated = await tx.inventoryStock.findUniqueOrThrow({ where: { warehouseId_productId: { warehouseId, productId } } });
      }
      await tx.inventoryTransaction.create({ data: { tenantId: req.auth!.tenantId, stockId: updated.id, userId: req.auth!.userId, type: action, quantity, quantityBefore: before, quantityAfter: Number(updated.quantity) } });
      return updated;
    });
    res.status(201).json({ success: true, data: stock });
  } catch (error) {
    if (error instanceof Error && error.message.includes("Not enough stock")) return res.status(409).json({ success: false, message: error.message });
    next(error);
  }
});

router.get("/inventory/transactions", async (req, res, next) => {
  try { res.json({ success: true, data: await prisma.inventoryTransaction.findMany({ where: { tenantId: req.auth!.tenantId }, include: { stock: { include: { product: true, warehouse: true } } }, orderBy: { createdAt: "desc" }, take: 200 }) }); }
  catch (error) { next(error); }
});

router.post("/inventory/transfers", async (req, res, next) => {
  try {
    const parsed = z.object({ productId: z.string().min(1), fromWarehouseId: z.string().min(1), toWarehouseId: z.string().min(1), quantity: z.coerce.number().positive(), reference: z.string().max(120).optional() }).safeParse(req.body);
    if (!parsed.success || parsed.data.fromWarehouseId === parsed.data.toWarehouseId) return res.status(400).json({ success: false, message: "Choose two different warehouses and a positive transfer quantity" });
    const { productId, fromWarehouseId, toWarehouseId, quantity, reference } = parsed.data;
    const [product, warehouses] = await Promise.all([prisma.product.findFirst({ where: { id: productId, tenantId: req.auth!.tenantId }, select: { id: true } }), prisma.warehouse.findMany({ where: { id: { in: [fromWarehouseId, toWarehouseId] }, tenantId: req.auth!.tenantId }, select: { id: true } })]);
    if (!product || warehouses.length !== 2) return res.status(404).json({ success: false, message: "Product or warehouse not found" });
    const result = await prisma.$transaction(async (tx) => {
      const source = await tx.inventoryStock.findUnique({ where: { warehouseId_productId: { warehouseId: fromWarehouseId, productId } } });
      if (!source || Number(source.quantity) < quantity) throw new Error("Not enough stock available for this transfer");
      await tx.inventoryStock.update({ where: { id: source.id }, data: { quantity: { decrement: quantity } } });
      const destination = await tx.inventoryStock.upsert({ where: { warehouseId_productId: { warehouseId: toWarehouseId, productId } }, create: { warehouseId: toWarehouseId, productId, quantity }, update: { quantity: { increment: quantity } } });
      await tx.inventoryTransaction.createMany({ data: [
        { tenantId: req.auth!.tenantId, stockId: source.id, userId: req.auth!.userId, type: "TRANSFER_OUT", quantity, quantityBefore: Number(source.quantity), quantityAfter: Number(source.quantity) - quantity, reference },
        { tenantId: req.auth!.tenantId, stockId: destination.id, userId: req.auth!.userId, type: "TRANSFER_IN", quantity, quantityBefore: Number(destination.quantity) - quantity, quantityAfter: Number(destination.quantity), reference },
      ] });
      return destination;
    });
    res.status(201).json({ success: true, data: result });
  } catch (error) {
    if (error instanceof Error && error.message.includes("Not enough stock")) return res.status(409).json({ success: false, message: error.message });
    next(error);
  }
});

router.get("/serial-numbers", async (req, res, next) => {
  try { res.json({ success: true, data: await prisma.serialNumber.findMany({ where: { stock: { warehouse: { tenantId: req.auth!.tenantId } } }, include: { stock: { include: { product: true, warehouse: true } }, warrantyClaims: true }, orderBy: { serial: "asc" } }) }); }
  catch (error) { next(error); }
});

router.post("/serial-numbers", async (req, res, next) => {
  try {
    const parsed = z.object({ stockId: z.string().min(1), serial: z.string().trim().min(2).max(120), warrantyUntil: z.coerce.date().optional() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid serial number" });
    const stock = await prisma.inventoryStock.findFirst({ where: { id: parsed.data.stockId, warehouse: { tenantId: req.auth!.tenantId } }, select: { id: true } });
    if (!stock) return res.status(404).json({ success: false, message: "Stock item not found" });
    res.status(201).json({ success: true, data: await prisma.serialNumber.create({ data: { ...parsed.data, stockId: stock.id } }) });
  } catch (error) { next(error); }
});

router.post("/warehouses", async (req, res, next) => {
  try {
    const schema = z.object({ name: z.string().min(2), code: z.string().min(2).max(20), address: z.string().optional() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid warehouse details" });
    const warehouse = await prisma.warehouse.create({ data: { tenantId: req.auth!.tenantId, ...parsed.data } });
    res.status(201).json({ success: true, data: warehouse });
  } catch (error) {
    next(error);
  }
});

router.get("/installations", async (req, res, next) => {
  try {
    res.json({ success: true, data: await prisma.installation.findMany({ where: { project: { tenantId: req.auth!.tenantId } }, include: { project: { include: { customer: true } } }, orderBy: { scheduledAt: "asc" } }) });
  } catch (error) {
    next(error);
  }
});

router.post("/installations", async (req, res, next) => {
  try {
    const schema = z.object({
      projectId: z.string().min(1),
      number: z.string().min(1),
      scheduledAt: z.coerce.date().optional(),
      technician: z.string().optional(),
      status: z.string().optional(),
      qcStatus: z.string().optional(),
      checklist: z.array(z.object({ label: z.string().min(1).max(180), completed: z.boolean() })).optional(),
      customerSignOff: z.boolean().optional(),
      discomApplication: z.string().optional(),
      subsidyStatus: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid installation details" });
    const project = await prisma.project.findFirst({ where: { id: parsed.data.projectId, tenantId: req.auth!.tenantId }, select: { id: true } });
    if (!project) return res.status(404).json({ success: false, message: "Project not found" });
    const installation = await prisma.installation.create({ data: { ...parsed.data, checklist: parsed.data.checklist || ["Mounting structure secure", "DC wiring and polarity verified", "Earthing and surge protection verified", "Inverter commissioning complete", "Safety labels installed", "Customer walkthrough and sign-off"].map((label) => ({ label, completed: false })) } });
    res.status(201).json({ success: true, data: installation });
  } catch (error) {
    next(error);
  }
});

router.patch("/installations/:id", async (req, res, next) => {
  try {
    const parsed = z.object({ scheduledAt: z.coerce.date().optional(), technician: z.string().optional(), status: z.string().optional(), qcStatus: z.enum(["PENDING", "PASSED", "FAILED"]).optional(), checklist: z.array(z.object({ label: z.string().min(1).max(180), completed: z.boolean() })).optional(), customerSignOff: z.boolean().optional(), discomApplication: z.string().optional(), subsidyStatus: z.string().optional() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid installation updates" });
    if (parsed.data.qcStatus === "PASSED" && (!parsed.data.checklist?.length || parsed.data.checklist.some((item) => !item.completed))) return res.status(409).json({ success: false, message: "Complete every installation QC checklist item before passing QC" });
    if (parsed.data.qcStatus === "PASSED" && parsed.data.customerSignOff !== true) return res.status(409).json({ success: false, message: "Record customer sign-off before passing installation QC" });
    const result = await prisma.installation.updateMany({ where: { id: req.params.id, project: { tenantId: req.auth!.tenantId } }, data: parsed.data });
    if (!result.count) return res.status(404).json({ success: false, message: "Installation not found" });
    res.json({ success: true, data: await prisma.installation.findFirst({ where: { id: req.params.id, project: { tenantId: req.auth!.tenantId } }, include: { project: true } }) });
  } catch (error) { next(error); }
});

router.get("/amc-contracts", async (req, res, next) => {
  try { res.json({ success: true, data: await prisma.amcContract.findMany({ where: { tenantId: req.auth!.tenantId }, include: { customer: true }, orderBy: { endDate: "asc" } }) }); }
  catch (error) { next(error); }
});

router.post("/amc-contracts", async (req, res, next) => {
  try {
    const parsed = z.object({ number: z.string().trim().min(1), customerId: z.string().min(1), startDate: z.coerce.date(), endDate: z.coerce.date(), amount: z.coerce.number().nonnegative(), renewalNoticeDays: z.coerce.number().int().min(1).max(365).optional(), notes: z.string().max(3000).optional() }).safeParse(req.body);
    if (!parsed.success || parsed.data.endDate <= parsed.data.startDate) return res.status(400).json({ success: false, message: "Invalid AMC contract dates or details" });
    if (!await prisma.customer.findFirst({ where: { id: parsed.data.customerId, tenantId: req.auth!.tenantId }, select: { id: true } })) return res.status(404).json({ success: false, message: "Customer not found" });
    res.status(201).json({ success: true, data: await prisma.amcContract.create({ data: { ...parsed.data, tenantId: req.auth!.tenantId } }) });
  } catch (error) { next(error); }
});

router.patch("/amc-contracts/:id", async (req, res, next) => {
  try {
    const parsed = z.object({ status: z.enum(["ACTIVE", "EXPIRED", "CANCELLED", "RENEWED"]).optional(), endDate: z.coerce.date().optional(), amount: z.coerce.number().nonnegative().optional() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid AMC update" });
    const result = await prisma.amcContract.updateMany({ where: { id: req.params.id, tenantId: req.auth!.tenantId }, data: parsed.data });
    if (!result.count) return res.status(404).json({ success: false, message: "AMC contract not found" });
    res.json({ success: true, data: await prisma.amcContract.findFirst({ where: { id: req.params.id, tenantId: req.auth!.tenantId }, include: { customer: true } }) });
  } catch (error) { next(error); }
});

router.get("/warranty-claims", async (req, res, next) => {
  try { res.json({ success: true, data: await prisma.warrantyClaim.findMany({ where: { tenantId: req.auth!.tenantId }, include: { customer: true, serialNumber: { include: { stock: { include: { product: true } } } } }, orderBy: { filedAt: "desc" } }) }); }
  catch (error) { next(error); }
});

router.post("/warranty-claims", async (req, res, next) => {
  try {
    const parsed = z.object({ number: z.string().trim().min(1), customerId: z.string().min(1), serialNumberId: z.string().optional(), issue: z.string().trim().min(5).max(3000) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid warranty claim" });
    if (!await prisma.customer.findFirst({ where: { id: parsed.data.customerId, tenantId: req.auth!.tenantId }, select: { id: true } })) return res.status(404).json({ success: false, message: "Customer not found" });
    if (parsed.data.serialNumberId) {
      const serial = await prisma.serialNumber.findFirst({ where: { id: parsed.data.serialNumberId, stock: { warehouse: { tenantId: req.auth!.tenantId } } }, select: { id: true, warrantyUntil: true } });
      if (!serial) return res.status(404).json({ success: false, message: "Serial number not found" });
      if (serial.warrantyUntil && serial.warrantyUntil < new Date()) return res.status(409).json({ success: false, message: "The recorded warranty has expired" });
    }
    res.status(201).json({ success: true, data: await prisma.warrantyClaim.create({ data: { ...parsed.data, tenantId: req.auth!.tenantId } }) });
  } catch (error) { next(error); }
});

router.patch("/warranty-claims/:id", async (req, res, next) => {
  try {
    const parsed = z.object({ status: z.enum(["OPEN", "SUBMITTED", "APPROVED", "REJECTED", "RESOLVED"]), resolution: z.string().max(3000).optional() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid warranty claim update" });
    const result = await prisma.warrantyClaim.updateMany({ where: { id: req.params.id, tenantId: req.auth!.tenantId }, data: { ...parsed.data, ...(parsed.data.status === "RESOLVED" ? { resolvedAt: new Date() } : {}) } });
    if (!result.count) return res.status(404).json({ success: false, message: "Warranty claim not found" });
    res.json({ success: true, data: await prisma.warrantyClaim.findFirst({ where: { id: req.params.id, tenantId: req.auth!.tenantId } }) });
  } catch (error) { next(error); }
});

router.get("/net-metering", async (req, res, next) => {
  try { res.json({ success: true, data: await prisma.netMeteringApplication.findMany({ where: { tenantId: req.auth!.tenantId }, include: { project: { include: { customer: true } } }, orderBy: { createdAt: "desc" } }) }); }
  catch (error) { next(error); }
});

router.post("/net-metering", async (req, res, next) => {
  try {
    const parsed = z.object({ projectId: z.string().min(1), discom: z.string().trim().min(2).max(120), applicationNumber: z.string().max(120).optional(), submittedAt: z.coerce.date().optional(), subsidyAmount: z.coerce.number().nonnegative().optional(), subsidyStatus: z.string().optional(), notes: z.string().max(3000).optional() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid net-metering application" });
    if (!await prisma.project.findFirst({ where: { id: parsed.data.projectId, tenantId: req.auth!.tenantId }, select: { id: true } })) return res.status(404).json({ success: false, message: "Project not found" });
    res.status(201).json({ success: true, data: await prisma.netMeteringApplication.create({ data: { ...parsed.data, tenantId: req.auth!.tenantId, status: parsed.data.submittedAt ? "SUBMITTED" : "DRAFT" } }) });
  } catch (error) { next(error); }
});

router.patch("/net-metering/:id", async (req, res, next) => {
  try {
    const parsed = z.object({ status: z.enum(["DRAFT", "SUBMITTED", "UNDER_REVIEW", "APPROVED", "REJECTED", "COMPLETED"]).optional(), applicationNumber: z.string().max(120).optional(), subsidyStatus: z.string().optional(), subsidyAmount: z.coerce.number().nonnegative().optional(), notes: z.string().max(3000).optional() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid net-metering update" });
    const result = await prisma.netMeteringApplication.updateMany({ where: { id: req.params.id, tenantId: req.auth!.tenantId }, data: parsed.data });
    if (!result.count) return res.status(404).json({ success: false, message: "Application not found" });
    res.json({ success: true, data: await prisma.netMeteringApplication.findFirst({ where: { id: req.params.id, tenantId: req.auth!.tenantId }, include: { project: true } }) });
  } catch (error) { next(error); }
});

router.get("/rfqs", async (req, res, next) => {
  try { res.json({ success: true, data: await prisma.requestForQuote.findMany({ where: { tenantId: req.auth!.tenantId }, include: { vendor: true, product: true }, orderBy: { createdAt: "desc" } }) }); }
  catch (error) { next(error); }
});

router.post("/rfqs", async (req, res, next) => {
  try {
    const parsed = z.object({ number: z.string().trim().min(2).max(80), vendorId: z.string().min(1), productId: z.string().min(1), quantity: z.coerce.number().positive(), requiredBy: z.coerce.date().optional(), notes: z.string().max(3000).optional() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid request for quotation" });
    const [vendor, product] = await Promise.all([prisma.vendor.findFirst({ where: { id: parsed.data.vendorId, tenantId: req.auth!.tenantId }, select: { id: true } }), prisma.product.findFirst({ where: { id: parsed.data.productId, tenantId: req.auth!.tenantId }, select: { id: true } })]);
    if (!vendor || !product) return res.status(404).json({ success: false, message: "Vendor or product not found" });
    res.status(201).json({ success: true, data: await prisma.requestForQuote.create({ data: { ...parsed.data, tenantId: req.auth!.tenantId }, include: { vendor: true, product: true } }) });
  } catch (error) { next(error); }
});

router.patch("/rfqs/:id", async (req, res, next) => {
  try {
    const parsed = z.object({ quotedPrice: z.coerce.number().nonnegative().optional(), quoteGstPercent: z.coerce.number().min(0).max(100).optional(), validUntil: z.coerce.date().optional(), status: z.enum(["DRAFT", "SENT", "RECEIVED", "ACCEPTED", "DECLINED", "EXPIRED"]).optional(), notes: z.string().max(3000).optional() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid RFQ update" });
    const result = await prisma.requestForQuote.updateMany({ where: { id: req.params.id, tenantId: req.auth!.tenantId }, data: parsed.data });
    if (!result.count) return res.status(404).json({ success: false, message: "RFQ not found" });
    res.json({ success: true, data: await prisma.requestForQuote.findFirst({ where: { id: req.params.id, tenantId: req.auth!.tenantId }, include: { vendor: true, product: true } }) });
  } catch (error) { next(error); }
});

router.get("/refunds", async (req, res, next) => {
  try { res.json({ success: true, data: await prisma.refund.findMany({ where: { tenantId: req.auth!.tenantId }, include: { invoice: { include: { customer: true } } }, orderBy: { createdAt: "desc" } }) }); }
  catch (error) { next(error); }
});

router.post("/refunds", async (req, res, next) => {
  try {
    const parsed = z.object({ invoiceId: z.string().min(1), amount: z.coerce.number().positive(), reason: z.string().trim().min(3).max(1000), method: z.string().max(40).optional(), reference: z.string().max(120).optional() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid refund details" });
    const invoice = await prisma.invoice.findFirst({ where: { id: parsed.data.invoiceId, tenantId: req.auth!.tenantId }, include: { refunds: { select: { amount: true } } } });
    if (!invoice) return res.status(404).json({ success: false, message: "Invoice not found" });
    const alreadyRefunded = invoice.refunds.reduce((sum, refund) => sum + Number(refund.amount), 0);
    if (parsed.data.amount > Number(invoice.paidAmount) - alreadyRefunded) return res.status(409).json({ success: false, message: "Refund exceeds the collected, unrefunded amount" });
    res.status(201).json({ success: true, data: await prisma.refund.create({ data: { ...parsed.data, tenantId: req.auth!.tenantId }, include: { invoice: true } }) });
  } catch (error) { next(error); }
});

const privateDocumentRoot = fileURLToPath(new URL("../../storage/private-documents", import.meta.url));
router.get("/documents", async (req, res, next) => {
  try { res.json({ success: true, data: await prisma.document.findMany({ where: { tenantId: req.auth!.tenantId }, include: { customer: true, project: true }, orderBy: { createdAt: "desc" } }) }); }
  catch (error) { next(error); }
});

router.post("/documents", async (req, res, next) => {
  try {
    const parsed = z.object({ originalName: z.string().trim().min(1).max(180), mimeType: z.string().min(1).max(120), dataBase64: z.string().min(1), customerId: z.string().optional(), projectId: z.string().optional() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Choose a file and provide valid document details" });
    const data = parsed.data.dataBase64.replace(/^data:[^,]+,/, "");
    const bytes = Buffer.from(data, "base64");
    if (!bytes.length || bytes.length > 8 * 1024 * 1024) return res.status(413).json({ success: false, message: "Documents must be smaller than 8 MB" });
    const [customer, project] = await Promise.all([
      parsed.data.customerId ? prisma.customer.findFirst({ where: { id: parsed.data.customerId, tenantId: req.auth!.tenantId }, select: { id: true } }) : null,
      parsed.data.projectId ? prisma.project.findFirst({ where: { id: parsed.data.projectId, tenantId: req.auth!.tenantId }, select: { id: true } }) : null,
    ]);
    if ((parsed.data.customerId && !customer) || (parsed.data.projectId && !project)) return res.status(404).json({ success: false, message: "Linked customer or project not found" });
    const storageKey = randomUUID();
    const directory = join(privateDocumentRoot, req.auth!.tenantId);
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, storageKey), bytes, { flag: "wx" });
    try {
      const document = await prisma.document.create({ data: { tenantId: req.auth!.tenantId, uploadedBy: req.auth!.userId, customerId: customer?.id, projectId: project?.id, originalName: parsed.data.originalName.replace(/[\\/\\0-\\x1f]/g, "_").slice(0, 180), mimeType: parsed.data.mimeType, sizeBytes: bytes.length, storageKey }, include: { customer: true, project: true } });
      let driveMessage: string | undefined;
      if (process.env.GOOGLE_DRIVE_FOLDER_ID) {
        try {
          const accessToken = await getGoogleAccessToken();
          if (!accessToken) throw new Error("Google Drive OAuth is not configured");
          const boundary = `suryan_${randomUUID().replace(/-/g, "")}`;
          const metadata = { name: document.originalName, parents: [process.env.GOOGLE_DRIVE_FOLDER_ID], appProperties: { tenantId: req.auth!.tenantId, documentId: document.id } };
          const body = Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${document.mimeType}\r\n\r\n`), bytes, Buffer.from(`\r\n--${boundary}--`)]);
          const driveResponse = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id", { method: "POST", headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": `multipart/related; boundary=${boundary}` }, body });
          const driveResult = await driveResponse.json() as { id?: string; error?: { message?: string } };
          if (!driveResponse.ok || !driveResult.id) throw new Error(driveResult.error?.message || "Google Drive upload failed");
          await prisma.document.update({ where: { id: document.id }, data: { driveFileId: driveResult.id } });
          document.driveFileId = driveResult.id;
        } catch (error) { driveMessage = error instanceof Error ? `Local upload succeeded; Drive sync failed: ${error.message}` : "Local upload succeeded; Drive sync failed"; }
      }
      res.status(201).json({ success: true, data: document, ...(driveMessage ? { warning: driveMessage } : {}) });
    } catch (error) { await unlink(join(directory, storageKey)).catch(() => {}); throw error; }
  } catch (error) { next(error); }
});

router.get("/documents/:id/download", async (req, res, next) => {
  try {
    const document = await prisma.document.findFirst({ where: { id: req.params.id, tenantId: req.auth!.tenantId } });
    if (!document) return res.status(404).json({ success: false, message: "Document not found" });
    const bytes = await readFile(join(privateDocumentRoot, req.auth!.tenantId, document.storageKey));
    res.setHeader("Content-Type", document.mimeType);
    res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(document.originalName)}`);
    res.setHeader("Content-Length", bytes.length);
    res.send(bytes);
  } catch (error) { next(error); }
});

router.delete("/documents/:id", async (req, res, next) => {
  try {
    const document = await prisma.document.findFirst({ where: { id: req.params.id, tenantId: req.auth!.tenantId } });
    if (!document) return res.status(404).json({ success: false, message: "Document not found" });
    await prisma.document.delete({ where: { id: document.id } });
    await unlink(join(privateDocumentRoot, req.auth!.tenantId, document.storageKey)).catch(() => {});
    res.json({ success: true, message: "Document deleted" });
  } catch (error) { next(error); }
});

router.get("/portal", async (req, res, next) => {
  try {
    if (req.auth!.role !== "CUSTOMER" || !req.auth!.customerId) return res.status(403).json({ success: false, message: "This account is not linked to a customer profile" });
    const customer = await prisma.customer.findFirst({ where: { id: req.auth!.customerId, tenantId: req.auth!.tenantId }, include: { sites: { include: { surveys: { include: { solarDesign: { include: { bomItems: true } } } } } }, projects: { include: { tasks: true, milestones: true, installations: true } }, quotations: { include: { items: true } }, invoices: { include: { payments: true } }, tickets: { include: { visits: true } }, amcContracts: true } });
    if (!customer) return res.status(404).json({ success: false, message: "Customer profile not found" });
    res.json({ success: true, data: customer });
  } catch (error) { next(error); }
});

router.post("/portal/quotations/:id/decision", async (req, res, next) => {
  try {
    if (!req.auth!.customerId) return res.status(403).json({ success: false, message: "This account is not linked to a customer profile" });
    const parsed = z.object({ decision: z.enum(["APPROVED", "REJECTED"]) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Choose approve or reject" });
    const result = await prisma.quotation.updateMany({ where: { id: req.params.id, tenantId: req.auth!.tenantId, customerId: req.auth!.customerId, status: { in: ["SENT", "DRAFT"] } }, data: { status: parsed.data.decision } });
    if (!result.count) return res.status(404).json({ success: false, message: "Quotation is unavailable for this customer" });
    res.json({ success: true, message: `Quotation ${parsed.data.decision.toLowerCase()}` });
  } catch (error) { next(error); }
});

router.post("/portal/tickets", async (req, res, next) => {
  try {
    if (!req.auth!.customerId) return res.status(403).json({ success: false, message: "This account is not linked to a customer profile" });
    const parsed = z.object({ subject: z.string().trim().min(3).max(180), description: z.string().max(3000).optional(), priority: z.enum(["LOW", "MEDIUM", "HIGH"]).optional(), privacyAcknowledged: z.literal(true) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid service request" });
    const { privacyAcknowledged: _privacyAcknowledged, ...ticketData } = parsed.data;
    const ticket = await prisma.serviceTicket.create({ data: { tenantId: req.auth!.tenantId, customerId: req.auth!.customerId, number: `PORTAL-${Date.now()}`, ...ticketData, privacyAcknowledgedAt: new Date() } });
    res.status(201).json({ success: true, data: ticket });
  } catch (error) { next(error); }
});

router.get("/notifications", async (req, res, next) => {
  try { res.json({ success: true, data: await prisma.notification.findMany({ where: { tenantId: req.auth!.tenantId, OR: [{ userId: req.auth!.userId }, { userId: null }] }, orderBy: [{ readAt: "asc" }, { createdAt: "desc" }], take: 100 }) }); }
  catch (error) { next(error); }
});

router.patch("/notifications/:id/read", async (req, res, next) => {
  try {
    const result = await prisma.notification.updateMany({ where: { id: req.params.id, tenantId: req.auth!.tenantId, OR: [{ userId: req.auth!.userId }, { userId: null }] }, data: { readAt: new Date() } });
    if (!result.count) return res.status(404).json({ success: false, message: "Notification not found" });
    res.json({ success: true, message: "Notification marked as read" });
  } catch (error) { next(error); }
});

export default router;
