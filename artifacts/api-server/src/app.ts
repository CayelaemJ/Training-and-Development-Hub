import express, { type Express } from "express";
import path from "node:path";
import fs from "node:fs";
import cors from "cors";
import cookieParser from "cookie-parser";
import pinoHttp from "pino-http";
import { authMiddleware } from "./middlewares/authMiddleware";
import { clientPlatformHeartbeat } from "./middlewares/clientPlatformHeartbeat";
import { privilegedMfaGuard } from "./middlewares/privilegedMfaGuard";
import router from "./routes";
import qstashMaterialPreviewRouter from "./routes/qstashMaterialPreview";
import { logger } from "./lib/logger";
import {permittedBrowserOrigin, permittedMutationOrigin} from "./lib/originPolicy";
import { apiRateLimit } from "./middlewares/rateLimit";
import { schoolDataReleaseMiddleware } from "./middlewares/schoolDataRelease";
import { safeRequestCategory, safeErrorType, safeRequestReference } from "./lib/httpPrivacy";
import { randomUUID } from "node:crypto";

const app: Express = express();
app.set("trust proxy", process.env.TRUST_PROXY_HOPS === "1" ? 1 : false);

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          routeGroup: safeRequestCategory(req.url),
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use((req,res,next)=>{res.setHeader("X-Content-Type-Options","nosniff");res.setHeader("Referrer-Policy","strict-origin-when-cross-origin");res.setHeader("X-Frame-Options","DENY");next()});
// Production serves only the compiled script and its same-origin chunks.
if (process.env.NODE_ENV === "production") {
  const policy = [
    "script-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    "form-action 'self'",
  ].join("; ");
  app.use((_req, res, next) => {
    res.setHeader("Content-Security-Policy", policy);
    next();
  });
}
app.use(cors({credentials:true,origin:(origin,callback)=>callback(null,origin&&permittedBrowserOrigin(origin,process.env)?origin:false)}));
app.use((req,res,next)=>{if(["POST","PATCH","PUT","DELETE"].includes(req.method)&&!permittedMutationOrigin({origin:req.headers.origin,referer:req.headers.referer,cookie:req.headers.cookie},process.env)){res.status(403).json({error:"Untrusted browser origin"});return}next()});
// Reject abusive API traffic before cookie/session lookups and body parsing.
// The limiter keys on req.originalUrl and req.ip, neither requires body or auth.
app.use("/api", apiRateLimit);
app.use(cookieParser());
// Parse only this signed callback with byte-preserving verification first.
// Keep the ordinary JSON middleware unchanged for all other API routes.
app.use("/api/internal/qstash/material-preview", express.json({
  limit: "1kb",
  verify(req, _res, body) {
    (req as typeof req & { rawBody?: Buffer }).rawBody = Buffer.from(body);
  },
}));
// Paystack signs the exact bytes it sends, so keep them for verification.
app.use("/api/ai-credits/webhooks/paystack", express.json({
  limit: "64kb",
  verify(req, _res, body) {
    (req as typeof req & { rawBody?: Buffer }).rawBody = Buffer.from(body);
  },
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(authMiddleware);
app.use(clientPlatformHeartbeat);
// Requires explicit provider migration/MFA acceptance; otherwise existing workflows remain unchanged.
app.use("/api", privilegedMfaGuard);
// Explicit rollout flag. Remains off on established Render services until
// both migrations, per-school clearance evidence and blocked-route client
// migrations have passed synthetic staging end-to-end tests.
if (process.env.CABO_COUNTRY_PILOT_ENFORCEMENT === "true") {
  app.use("/api", schoolDataReleaseMiddleware);
}
app.use("/api", qstashMaterialPreviewRouter);
app.use("/api", router);
app.use((error: any, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if(error?.type === 'entity.too.large'){res.status(413).json({error:'Choose a file of 30 MB or less, or split it into smaller parts.'});return;}
  if(error instanceof SyntaxError && 'body' in error){res.status(400).json({error:'We couldn’t read this request. Please try again.'});return;}
  next(error);
});

// Final API error boundary: do not emit untrusted error messages, stacks,
// SQL text, learner identifiers or credentials in API responses or logs.
// This is not a substitute for external alert delivery or tracing.
app.use((error: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (res.headersSent) { next(error); return; }
  const requestId = safeRequestReference((req as express.Request & {id?: unknown}).id) ?? randomUUID();
  req.log.error({
    requestId, errorType: safeErrorType(error), method: req.method,
    routeGroup: safeRequestCategory(req.originalUrl), statusCode: 500,
  }, "Unhandled request failure");
  res.setHeader("Cache-Control", "no-store");
  res.status(500).json({ error: "This request could not be completed.", reference: requestId });
});

// Optional single-origin deployment: deliver the built React SPA from the API server.
// Keep /api separate so unknown API requests do not receive HTML.
const uiDist = path.resolve(process.cwd(), process.env.FRONTEND_DIST_DIR || "artifacts/training-platform/dist/public");
if (fs.existsSync(path.join(uiDist, "index.html"))) {
  app.use(express.static(uiDist, { index: false }));
  app.get("/{*path}", (req, res, next) => {
    if (req.path.startsWith("/api/")) return next();
    res.sendFile(path.join(uiDist, "index.html"));
  });
}


export default app;
