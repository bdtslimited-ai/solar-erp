import { Router } from "express";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/requireAuth.js";
import type { Request, Response } from "express";

const router = Router();
const apiBase = "https://api.razorpay.com/v1";
function credentials() {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !secret) return null;
  return { keyId, secret };
}
function secureEqual(left: string, right: string) {
  const a = Buffer.from(left); const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function recordCapturedPayment(invoiceId: string, paymentId: string, amountPaise: number) {
  return prisma.$transaction(async (tx) => {
    if (await tx.payment.findFirst({ where: { reference: paymentId }, select: { id: true } })) return;
    const invoice = await tx.invoice.findUnique({ where: { id: invoiceId } });
    if (!invoice) throw new Error("Invoice not found for captured payment");
    const amount = amountPaise / 100;
    const outstanding = Number(invoice.total) - Number(invoice.paidAmount);
    if (amount <= 0 || amount > outstanding) throw new Error("Captured amount does not match invoice balance");
    const paidAmount = Number(invoice.paidAmount) + amount;
    await tx.payment.create({ data: { invoiceId, amount, method: "RAZORPAY", reference: paymentId } });
    await tx.invoice.update({ where: { id: invoiceId }, data: { paidAmount, status: paidAmount >= Number(invoice.total) ? "PAID" : "PART_PAID" } });
  });
}

router.post("/razorpay/order", requireAuth, async (req, res, next) => {
  try {
    const config = credentials();
    if (!config) return res.status(503).json({ success: false, message: "Online payments are not configured for this workspace" });
    const parsed = z.object({ invoiceId: z.string().min(1) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Choose an invoice to pay" });
    const role = req.auth!.role;
    const where = { id: parsed.data.invoiceId, tenantId: req.auth!.tenantId, ...(role === "CUSTOMER" ? { customerId: req.auth!.customerId || "" } : {}) };
    if (role !== "CUSTOMER" && !["OWNER", "ADMIN", "ACCOUNTS"].includes(role)) return res.status(403).json({ success: false, message: "Your role cannot initiate invoice payments" });
    const invoice = await prisma.invoice.findFirst({ where, include: { refunds: { select: { amount: true } } } });
    if (!invoice) return res.status(404).json({ success: false, message: "Invoice not found" });
    const balance = Number(invoice.total) - Number(invoice.paidAmount);
    if (balance <= 0) return res.status(409).json({ success: false, message: "This invoice has no balance due" });
    const response = await fetch(`${apiBase}/orders`, { method: "POST", headers: { Authorization: `Basic ${Buffer.from(`${config.keyId}:${config.secret}`).toString("base64")}`, "Content-Type": "application/json" }, body: JSON.stringify({ amount: Math.round(balance * 100), currency: "INR", receipt: invoice.number.slice(0, 40), notes: { invoiceId: invoice.id, tenantId: invoice.tenantId } }) });
    const order = await response.json() as { id?: string; amount?: number; currency?: string; error?: { description?: string } };
    if (!response.ok || !order.id) return res.status(502).json({ success: false, message: order.error?.description || "Could not create payment order" });
    res.status(201).json({ success: true, data: { keyId: config.keyId, orderId: order.id, amount: order.amount, currency: order.currency, invoiceId: invoice.id, invoiceNumber: invoice.number } });
  } catch (error) { next(error); }
});

router.post("/razorpay/verify", requireAuth, async (req, res, next) => {
  try {
    const config = credentials();
    if (!config) return res.status(503).json({ success: false, message: "Online payments are not configured" });
    const parsed = z.object({ invoiceId: z.string().min(1), razorpay_order_id: z.string().min(1), razorpay_payment_id: z.string().min(1), razorpay_signature: z.string().min(1) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Incomplete payment verification details" });
    const expected = createHmac("sha256", config.secret).update(`${parsed.data.razorpay_order_id}|${parsed.data.razorpay_payment_id}`).digest("hex");
    if (!secureEqual(expected, parsed.data.razorpay_signature)) return res.status(400).json({ success: false, message: "Payment signature verification failed" });
    const response = await fetch(`${apiBase}/orders/${encodeURIComponent(parsed.data.razorpay_order_id)}`, { headers: { Authorization: `Basic ${Buffer.from(`${config.keyId}:${config.secret}`).toString("base64")}` } });
    const order = await response.json() as { id?: string; amount?: number; status?: string; notes?: Record<string, string> };
    if (!response.ok || order.id !== parsed.data.razorpay_order_id || order.notes?.invoiceId !== parsed.data.invoiceId) return res.status(400).json({ success: false, message: "Payment order does not match this invoice" });
    const paymentResponse = await fetch(`${apiBase}/payments/${encodeURIComponent(parsed.data.razorpay_payment_id)}`, { headers: { Authorization: `Basic ${Buffer.from(`${config.keyId}:${config.secret}`).toString("base64")}` } });
    const payment = await paymentResponse.json() as { id?: string; order_id?: string; amount?: number; status?: string };
    if (!paymentResponse.ok || payment.order_id !== order.id || payment.status !== "captured") return res.status(409).json({ success: false, message: "Payment has not been captured" });
    await recordCapturedPayment(parsed.data.invoiceId, payment.id!, payment.amount!);
    res.json({ success: true, message: "Payment verified and invoice updated" });
  } catch (error) { next(error); }
});

export async function razorpayWebhook(req: Request, res: Response) {
  const config = credentials();
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
  const signature = req.header("x-razorpay-signature");
  if (!config || !webhookSecret || !rawBody || !signature) return res.status(503).json({ success: false, message: "Payment webhook is not configured" });
  const expected = createHmac("sha256", webhookSecret).update(rawBody).digest("hex");
  if (!secureEqual(expected, signature)) return res.status(401).json({ success: false, message: "Invalid webhook signature" });
  const body = req.body as { event?: string; payload?: { payment?: { entity?: { id?: string; amount?: number; order_id?: string } } } };
  const entity = body.payload?.payment?.entity;
  if (body.event === "payment.captured" && entity?.id && entity.order_id && typeof entity.amount === "number") {
    try {
      const config = credentials()!;
      const orderResponse = await fetch(`${apiBase}/orders/${encodeURIComponent(entity.order_id)}`, { headers: { Authorization: `Basic ${Buffer.from(`${config.keyId}:${config.secret}`).toString("base64")}` } });
      const order = await orderResponse.json() as { notes?: Record<string, string> };
      const invoiceId = order.notes?.invoiceId;
      if (orderResponse.ok && invoiceId) await recordCapturedPayment(invoiceId, entity.id, entity.amount);
    } catch (error) { console.error("Razorpay webhook reconciliation failed:", error); return res.status(500).json({ success: false }); }
  }
  return res.json({ success: true, received: true });
}

export default router;
