import fs from "node:fs";
import path from "node:path";
import express, { type NextFunction, type Request, type Response } from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { getConfig } from "./config.js";
import { prisma } from "./db.js";
import { requireAuth, requireMembership } from "./auth/middleware.js";
import { authRouter } from "./routes/auth.js";
import { orgRouter } from "./routes/org.js";
import { catalogRouter } from "./routes/catalog.js";
import { stockRouter } from "./routes/stock.js";
import { reportsRouter } from "./routes/reports.js";
import { AppError, errorHandler } from "./http/errors.js";
import { z } from "zod";

export function createApp() {
  const config = getConfig();
  const app = express();

  app.disable("x-powered-by");
  if (config.TRUST_PROXY) app.set("trust proxy", 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"], // Tailwind/Vite injects inline styles in dev
          imgSrc: ["'self'", "data:"],
          connectSrc: ["'self'"],
          frameAncestors: ["'none'"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          // Force HTTPS for sub-resources only in production; plain-HTTP local testing would break otherwise.
          upgradeInsecureRequests: config.NODE_ENV === "production" ? [] : null,
        },
      },
      crossOriginEmbedderPolicy: false,
    }),
  );

  // Small JSON bodies only. Cross-site forms cannot send application/json without a CORS
  // preflight, which this API does not grant, so this also limits CSRF exposure.
  app.use(express.json({ limit: "100kb" }));

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 300,
    skip: () => config.NODE_ENV === "test",
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error: { code: "RATE_LIMITED", message: "Too many requests. Slow down and try again shortly." } },
  });
  app.use("/api", apiLimiter);

  app.get("/api/health", async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ status: "ok", database: "ok", time: new Date().toISOString() });
    } catch {
      res.status(503).json({ status: "degraded", database: "unavailable" });
    }
  });

  app.use("/api/auth", authRouter);

  // Organizations: the signed-in user creates or lists organizations here.
  const orgsRouter = express.Router();
  orgsRouter.use(requireAuth);
  orgsRouter.post("/", async (req, res) => {
    const input = z
      .object({ name: z.string().trim().min(2, "Enter an organization name.").max(120) })
      .parse(req.body);
    const org = await prisma.$transaction(async (tx) => {
      const created = await tx.organization.create({ data: { name: input.name } });
      await tx.membership.create({ data: { organizationId: created.id, userId: req.user!.id, role: "OWNER" } });
      return created;
    });
    res.status(201).json({ organization: { id: org.id, name: org.name } });
  });

  // Every route under /:orgId requires an active membership in that organization.
  orgsRouter.use("/:orgId", requireMembership);
  orgsRouter.use("/:orgId", orgRouter);
  orgsRouter.use("/:orgId", catalogRouter);
  orgsRouter.use("/:orgId", stockRouter);
  orgsRouter.use("/:orgId/reports", reportsRouter);
  app.use("/api/orgs", orgsRouter);

  app.use("/api", (_req: Request, _res: Response, next: NextFunction) => {
    next(new AppError(404, "NOT_FOUND", "This API endpoint does not exist."));
  });

  // Serve the built web app in production (same origin, so no CORS needed).
  const webDist = config.WEB_DIST_DIR;
  if (fs.existsSync(path.join(webDist, "index.html"))) {
    app.use(express.static(webDist, { index: false, maxAge: "1h" }));
    app.get(/^(?!\/api\/).*/, (_req, res) => {
      res.sendFile(path.join(webDist, "index.html"));
    });
  }

  app.use(errorHandler);
  return app;
}
