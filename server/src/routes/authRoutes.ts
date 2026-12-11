
import { Router } from "express";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/requireAuth.js";
import { sendWelcomeEmail } from "../services/email.js";
import {
  generateSessionToken,
  getSessionExpiry,
  hashSessionToken,
} from "../utils/auth.js";

const router = Router();

const isProduction = process.env.NODE_ENV === "production";

const cookieOptions = {
  httpOnly: true,
  secure: isProduction,
  sameSite: "lax" as const,
  path: "/",
};

const registerSchema = z.object({
  companyName: z.string().trim().min(2).max(100),
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(254).transform((value) =>
    value.toLowerCase(),
  ),
  password: z.string().min(6).max(72),
  privacyAccepted: z.literal(true),
  termsAccepted: z.literal(true),
  policyVersion: z.string().min(1).max(40),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(3)
    .max(50)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
});

const loginSchema = z.object({
  email: z.string().trim().email().max(254).transform((value) =>
    value.toLowerCase(),
  ),
  password: z.string().min(1).max(72),
  tenantSlug: z
    .string()
    .trim()
    .toLowerCase()
    .min(3)
    .max(50)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
});

function setSessionCookie(
  res: import("express").Response,
  token: string,
  expiresAt: Date,
) {
  res.cookie("session", token, {
    ...cookieOptions,
    expires: expiresAt,
  });
}

router.post("/register", async (req, res, next) => {
  try {
    const parsed = registerSchema.safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: "Invalid registration details",
        errors: parsed.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
      return;
    }

    const { companyName, name, email, password, slug, policyVersion } = parsed.data;

    const existingTenant = await prisma.tenant.findUnique({
      where: { slug },
      select: { id: true },
    });

    if (existingTenant) {
      res.status(409).json({
        success: false,
        message: "This company URL is already registered",
      });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const token = generateSessionToken();
    const tokenHash = hashSessionToken(token);
    const expiresAt = getSessionExpiry();

    const result = await prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: {
          name: companyName,
          slug,
        },
      });

      const user = await tx.user.create({
        data: {
          tenantId: tenant.id,
          name,
          email,
          passwordHash,
          role: "OWNER",
          policyVersion,
          policyAcceptedAt: new Date(),
          termsVersion: policyVersion,
          termsAcceptedAt: new Date(),
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          tenantId: true,
        },
      });

      const session = await tx.session.create({
        data: {
          userId: user.id,
          tokenHash,
          expiresAt,
        },
        select: { id: true },
      });

      return { tenant, user, session };
    });

    setSessionCookie(res, token, expiresAt);

    let welcomeEmailSent = false;
    try {
      welcomeEmailSent = await sendWelcomeEmail(result.user.email, result.user.name, result.tenant.name);
    } catch {
      console.error("Welcome email could not be delivered");
    }

    res.status(201).json({
      success: true,
      message: "Company account created successfully",
      welcomeEmailSent,
      user: result.user,
      tenant: {
        id: result.tenant.id,
        name: result.tenant.name,
        slug: result.tenant.slug,
      },
    });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      res.status(409).json({
        success: false,
        message: "This company URL or email is already registered",
      });
      return;
    }

    next(error);
  }
});

router.post("/login", async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: "Invalid login details",
        errors: parsed.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
      return;
    }

    const { email, password, tenantSlug } = parsed.data;

    const user = await prisma.user.findFirst({
      where: {
        email,
        tenant: { slug: tenantSlug },
      },
      select: {
        id: true,
        tenantId: true,
        name: true,
        email: true,
        passwordHash: true,
        role: true,
        isActive: true,
      },
    });

    if (
      !user ||
      !user.isActive ||
      !(await bcrypt.compare(password, user.passwordHash))
    ) {
      res.status(401).json({
        success: false,
        message: "Invalid email, password, or company URL",
      });
      return;
    }

    const token = generateSessionToken();
    const tokenHash = hashSessionToken(token);
    const expiresAt = getSessionExpiry();

    await prisma.session.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt,
      },
    });

    setSessionCookie(res, token, expiresAt);

    res.status(200).json({
      success: true,
      message: "Login successful",
      user: {
        id: user.id,
        tenantId: user.tenantId,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    next(error);
  }
});

const firebaseLoginSchema = z.object({
  idToken: z.string().min(20),
  tenantSlug: loginSchema.shape.tenantSlug,
});

router.post("/firebase-login", async (req, res, next) => {
  try {
    const parsed = firebaseLoginSchema.safeParse(req.body);
    const apiKey = process.env.FIREBASE_API_KEY;
    if (!parsed.success || !apiKey) {
      res.status(parsed.success ? 503 : 400).json({ success: false, message: parsed.success ? "Firebase sign-in is not configured on this server" : "Invalid Firebase login details" });
      return;
    }

    const verification = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken: parsed.data.idToken }),
    });
    const identity = await verification.json() as { users?: Array<{ email?: string; emailVerified?: boolean; disabled?: boolean }> };
    const firebaseUser = identity.users?.[0];
    if (!verification.ok || !firebaseUser?.email || firebaseUser.disabled) {
      res.status(401).json({ success: false, message: "Firebase sign-in token is invalid or expired" });
      return;
    }

    const user = await prisma.user.findFirst({
      where: { email: firebaseUser.email.toLowerCase(), tenant: { slug: parsed.data.tenantSlug }, isActive: true },
      select: { id: true, tenantId: true, name: true, email: true, role: true },
    });
    if (!user) {
      res.status(401).json({ success: false, message: "No active company account matches this email and company URL" });
      return;
    }

    const token = generateSessionToken();
    const expiresAt = getSessionExpiry();
    await prisma.session.create({ data: { userId: user.id, tokenHash: hashSessionToken(token), expiresAt } });
    setSessionCookie(res, token, expiresAt);
    res.status(200).json({ success: true, message: "Login successful", user });
  } catch (error) {
    next(error);
  }
});

const firebaseRegisterSchema = z.object({
  idToken: z.string().min(20),
  companyName: registerSchema.shape.companyName,
  name: registerSchema.shape.name,
  slug: registerSchema.shape.slug,
  privacyAccepted: z.literal(true),
  termsAccepted: z.literal(true),
  policyVersion: registerSchema.shape.policyVersion,
});

router.post("/firebase-register", async (req, res, next) => {
  try {
    const parsed = firebaseRegisterSchema.safeParse(req.body);
    const apiKey = process.env.FIREBASE_API_KEY;
    if (!parsed.success || !apiKey) {
      res.status(parsed.success ? 503 : 400).json({ success: false, message: parsed.success ? "Firebase sign-in is not configured on this server" : "Invalid registration details" });
      return;
    }
    const verification = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken: parsed.data.idToken }),
    });
    const identity = await verification.json() as { users?: Array<{ email?: string; emailVerified?: boolean; disabled?: boolean }> };
    const firebaseUser = identity.users?.[0];
    if (!verification.ok || !firebaseUser?.email || firebaseUser.disabled) {
      res.status(401).json({ success: false, message: "Google sign-in token is invalid or expired" });
      return;
    }
    const { companyName, name, slug, policyVersion } = parsed.data;
    const existingTenant = await prisma.tenant.findUnique({ where: { slug }, select: { id: true } });
    if (existingTenant) {
      res.status(409).json({ success: false, message: "This company URL is already registered" });
      return;
    }

    const token = generateSessionToken();
    const expiresAt = getSessionExpiry();
    const result = await prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({ data: { name: companyName, slug } });
      const user = await tx.user.create({
        data: {
          tenantId: tenant.id,
          name,
          email: firebaseUser.email!.toLowerCase(),
          passwordHash: await bcrypt.hash(randomBytes(32).toString("hex"), 12),
          role: "OWNER",
          policyVersion,
          policyAcceptedAt: new Date(),
          termsVersion: policyVersion,
          termsAcceptedAt: new Date(),
        },
        select: { id: true, name: true, email: true, role: true, tenantId: true },
      });
      await tx.session.create({ data: { userId: user.id, tokenHash: hashSessionToken(token), expiresAt } });
      return { tenant, user };
    });
    setSessionCookie(res, token, expiresAt);
    let welcomeEmailSent = false;
    try {
      welcomeEmailSent = await sendWelcomeEmail(result.user.email, result.user.name, result.tenant.name);
    } catch {
      console.error("Welcome email could not be delivered");
    }
    res.status(201).json({
      success: true,
      message: "Company account created successfully",
      welcomeEmailSent,
      user: result.user,
      tenant: { id: result.tenant.id, name: result.tenant.name, slug: result.tenant.slug },
    });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
      res.status(409).json({ success: false, message: "This company URL or email is already registered" });
      return;
    }
    next(error);
  }
});

router.get("/me", requireAuth, async (req, res, next) => {
  try {
    const auth = req.auth!;

    const user = await prisma.user.findFirst({
      where: {
        id: auth.userId,
        tenantId: auth.tenantId,
        isActive: true,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        tenant: {
          select: {
            id: true,
            name: true,
            slug: true,
          },
        },
      },
    });

    if (!user) {
      res.status(401).json({
        success: false,
        message: "User account is unavailable",
      });
      return;
    }

    res.status(200).json({
      success: true,
      user,
    });
  } catch (error) {
    next(error);
  }
});

router.post("/logout", requireAuth, async (req, res, next) => {
  try {
    await prisma.session.delete({
      where: { id: req.auth!.sessionId },
    });

    res.clearCookie("session", cookieOptions);

    res.status(200).json({
      success: true,
      message: "Logout successful",
    });
  } catch (error) {
    next(error);
  }
});

export default router;
