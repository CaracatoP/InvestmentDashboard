import { Router } from "express";
import { createDividendRecord, deleteDividendRecord, listDividends, receiveDividendRecord, showDividendRecord, showExpectedDividends, syncDividendRecords, updateDividendRecord } from "../controllers/dividends.controller";

export const dividendsRoutes = Router();

dividendsRoutes.get("/", listDividends);
dividendsRoutes.post("/", createDividendRecord);
dividendsRoutes.post("/sync", syncDividendRecords);
dividendsRoutes.post("/:id/receive", receiveDividendRecord);
dividendsRoutes.get("/expected", showExpectedDividends);
dividendsRoutes.get("/:id", showDividendRecord);
dividendsRoutes.put("/:id", updateDividendRecord);
dividendsRoutes.delete("/:id", deleteDividendRecord);
