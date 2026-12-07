import { Router } from "express";
import { getCurrentUserId } from "../auth/auth-context";
import { rateLimit } from "../middlewares/rate-limit";
import { refreshMarket, showCryptoQuote, showMarketStatus } from "../controllers/market.controller";

export const marketRoutes = Router();
const refreshLimiter = rateLimit({ keyPrefix: "market-refresh", windowMs: 15 * 60 * 1000, max: 10, key: () => getCurrentUserId() });

marketRoutes.get("/status", showMarketStatus);
marketRoutes.get("/crypto/quote", showCryptoQuote);
marketRoutes.post("/refresh", refreshLimiter, refreshMarket);
