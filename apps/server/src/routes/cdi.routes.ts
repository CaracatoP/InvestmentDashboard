import { Router } from "express";
import { getCurrentUserId } from "../auth/auth-context";
import { rateLimit } from "../middlewares/rate-limit";
import { getCdiStatusRecord, refreshCdiRecord } from "../controllers/cdi.controller";

export const cdiRoutes = Router();
const refreshLimiter = rateLimit({ keyPrefix: "cdi-refresh", windowMs: 15 * 60 * 1000, max: 10, key: () => getCurrentUserId() });

cdiRoutes.get("/status", getCdiStatusRecord);
cdiRoutes.post("/refresh", refreshLimiter, refreshCdiRecord);
