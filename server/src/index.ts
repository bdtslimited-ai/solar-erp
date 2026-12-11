
import "dotenv/config";
import express from "express";
import type { Request } from "express";
import cors from "cors";
import helmet from "helmet";
import { prisma } from "./lib/prisma.js";
import cookieParser from "cookie-parser";
import authRoutes from "./routes/authRoutes.js";
import crmRoutes from "./routes/crmRoutes.js";
import { createDueReminders } from "./services/reminders.js";
import paymentRoutes, { razorpayWebhook } from "./routes/paymentRoutes.js";

const app = express();
const PORT = Number(process.env.PORT) || 5000;

app.use(helmet());

app.use(
  cors({
    origin: (origin, callback) => {
      const allowedOrigins = new Set([
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        process.env.CLIENT_URL,
      ].filter((value): value is string => Boolean(value)));

      if (!origin || allowedOrigins.has(origin)) {
        callback(null, true);
        return;
      }

      callback(new Error("Origin is not allowed by CORS"));
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    allowedHeaders: ["Content-Type", "Authorization"],
  }),
);

app.use(express.json({ limit: "12mb", verify: (req, _res, buffer) => { (req as Request & { rawBody?: Buffer }).rawBody = Buffer.from(buffer); } }));
app.use(cookieParser());
app.use("/api/auth", authRoutes);
app.use("/api/payments", paymentRoutes);
app.post("/api/webhooks/razorpay", razorpayWebhook);
app.use("/api/v1", crmRoutes);

app.get("/api/health", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "Solar ERP & CRM API is running",
    timestamp: new Date().toISOString(),
  });
});

app.get("/api/health/database", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;

    res.status(200).json({
      success: true,
      message: "Database connection successful",
    });
  } catch (error) {
    console.error("Database health check failed:", error);

    res.status(503).json({
      success: false,
      message: "Database connection failed",
    });
  }
});

app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error("Unhandled API error:", error);
  res.status(500).json({
    success: false,
    message: "An unexpected server error occurred",
  });
});

app.use((_req, res) => {
  res.status(404).json({
    success: false,
    message: "API endpoint not found",
  });
});

const server = app.listen(PORT, () => {
  console.log(`Solar ERP & CRM API running on port ${PORT}`);
  void createDueReminders().catch((error) => console.error("Reminder check failed:", error));
});

const reminderTimer = setInterval(() => {
  void createDueReminders().catch((error) => console.error("Reminder check failed:", error));
}, 60 * 60 * 1000);
reminderTimer.unref();

async function shutdown() {
  clearInterval(reminderTimer);
  server.close();
  await prisma.$disconnect();
  process.exit(0);
}

process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());
