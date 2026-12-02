import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { getConfig } from "../config.js";

export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const errors = {
  unauthorized: () => new AppError(401, "UNAUTHORIZED", "Please sign in to continue."),
  forbidden: () =>
    new AppError(403, "FORBIDDEN", "Your role does not allow this action."),
  notFound: (what = "Record") => new AppError(404, "NOT_FOUND", `${what} was not found.`),
  conflict: (message: string, details?: Record<string, unknown>) =>
    new AppError(409, "CONFLICT", message, details),
  badRequest: (message: string) => new AppError(400, "BAD_REQUEST", message),
};

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  if (res.headersSent) return;

  if (err instanceof AppError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Some fields are invalid.",
        details: {
          fields: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
        },
      },
    });
    return;
  }

  // Prisma unique-constraint violation (e.g. duplicate SKU, or two simultaneous corrections).
  if ((err as { code?: string }).code === "P2002") {
    res.status(409).json({
      error: { code: "CONFLICT", message: "This value conflicts with an existing record. Check for duplicates and try again." },
    });
    return;
  }

  // Body parser errors (malformed JSON, payload too large) come with an HTTP status.
  const httpStatus = (err as { status?: number }).status;
  if (typeof httpStatus === "number" && httpStatus >= 400 && httpStatus < 500) {
    res.status(httpStatus).json({ error: { code: "BAD_REQUEST", message: "The request could not be processed." } });
    return;
  }

  // Never leak internals. Log only the error name and route, not request bodies or secrets.
  const name = err instanceof Error ? err.name : "UnknownError";
  if (getConfig().NODE_ENV !== "test") {
    console.error(`[error] ${req.method} ${req.path} -> ${name}`);
  }
  res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "Something went wrong. Please try again." } });
}
