import { randomUUID } from "crypto";
import {
addMonthlyExpense,
addMonthlyIncomeEntry,
completeMonthlyExpense,
completeMonthlyIncomeEntry,
getLocalTimestampWithOffset,
getMonthlyPlanningOverview,
getOrCreateMonthlyPlan,
parseLocalExpenseDate,
saveMonthlyPlan
} from "../../services/monthly-planning.service";
import { getPortfolio,registerContribution,registerGoal,updateSettings } from "../../services/portfolio.service";
import { findMatchingExpectedDividend,markDividendReceived,registerReceivedDividend } from "../../services/dividend.service";
import { getCryptoMarketQuoteByQuery } from "../../services/market-data.service";
import { findMonthlyPlanById,listAllMonthlyExpenses,listAllMonthlyIncomeEntries } from "../../repositories/monthly-planning.repository";
import {
createOperation,
listAssets,
listCashBoxes
} from "../../repositories/investment.repository";
import {
appendAiActionAudit,
createAiPendingAction,
findActiveAiPendingAction,
findExecutedAiPendingActionByIdempotencyKey,
updateAiPendingAction
} from "../../repositories/ai.repository";
import { contributionSchema } from "../../validators/contribution.validator";
import { dividendSchema } from "../../validators/dividend.validator";
import { goalSchema } from "../../validators/goal.validator";
import { monthlyExpenseSchema,monthlyIncomeEntrySchema,monthlyPlanSchema } from "../../validators/monthly-planning.validator";
import { operationSchema } from "../../validators/operation.validator";
import { settingsUpdateSchema } from "../../validators/settings.validator";
import type {
AiChatStructuredResponse,
AiPendingActionRecord,
AiPendingActionRiskLevel,
AiToolName
} from "../schemas/ai.schema";
import { createErrorResponse,createStructuredResponse } from "../utils/ai-structured-response";
import { DEFAULT_APP_TIME_ZONE,shiftDateKey } from "../../utils/timezone";
import { getAiToolCatalogEntry,getAiToolPrimaryRoute } from "./ai-tool-catalog";
import { findKnownCryptoByQuery } from "../../services/ticker.service";
import { orchestrateAssistantRead } from "../orchestrator/assistant-read-orchestrator";
import type { AssistantConversationState } from "../orchestrator/assistant-conversation-state";
import { type PreparedAction,type NoAction,type ToolInput,type ExtractedFields,type MissingField,type AiAffectedEntity,type PendingExpenseCandidate,type PendingIncomeCandidate,pendingActionTtlMs,confirmationPattern,cancelPattern,writeIntentPattern,settingsWriteIntentPattern,toolRequirements,missingFieldDefinitions,explicitReadIntentPattern,shortGreetingPattern,explicitWriteSwitchPattern,shortSelectionReplyPattern,spendingReadPattern,availableBudgetReadPattern,incomeReadPattern,balanceReadPattern,summaryReadIntentPattern,followUpReadIntentPattern,paymentStatusReadPattern,type RankedExpenseCandidate,type RankedIncomeEntryCandidate,pad,resolveCurrentAssistantTimeZone,nowFields,logAssistantDiagnostic,parseSelectionIndex,normalizeText,parseMoneyToCents,parseBrazilianNumber,parseQuantity,parseInvestmentPrice,parseFeesToCents,extractTicker,operationTypeLabel,formatCurrencyFromCents,formatMarketCurrency,formatQuantity,formatSignedPercent,formatDateBr,parseTargetMonth,monthKey,dateMonthKey,monthDistance,absoluteDayDistance,tokenizeSelectionSearch,pickResolvedCandidate,formatShortDateBr,buildSelectionOptionLabel,titleCaseDescription,sanitizeExtractedDescription,extractExplicitContributionDescription,extractProfileName,parseThemePreference,parseCurrencyPreference,buildSettingsPreviewFields,resolvePlanCategoryFromMessage,extractExpenseDescription,extractExpenseNote,buildPendingExpenseSearchText } from "./ai-action-parsers";

async function buildExpenseCategoryNameMap(expenses: Awaited<ReturnType<typeof listAllMonthlyExpenses>>) {
  const planIds = [...new Set(expenses.map((expense) => expense.planId).filter(Boolean))];
  const plans = await Promise.all(planIds.map(async (planId) => [planId, await findMonthlyPlanById(planId)] as const));
  const categoryNamesByPlanId = new Map(
    plans.map(([planId, plan]) => [
      planId,
      new Map((plan?.categories ?? []).map((category) => [category.id, category.name]))
    ])
  );

  const categoryNames = new Map<string, string>();
  for (const expense of expenses) {
    if (!expense.id) continue;
    const categoryName = categoryNamesByPlanId.get(expense.planId)?.get(expense.categoryId ?? "") ?? expense.categoryId ?? "";
    categoryNames.set(expense.id, categoryName);
  }

  return categoryNames;
}

function compareRankedExpenseCandidates(left: RankedExpenseCandidate, right: RankedExpenseCandidate) {
  return right.score - left.score || left.expense.date.localeCompare(right.expense.date) || left.expense.description.localeCompare(right.expense.description);
}

function compareRankedIncomeCandidates(left: RankedIncomeEntryCandidate, right: RankedIncomeEntryCandidate) {
  return right.score - left.score || left.entry.date.localeCompare(right.entry.date) || left.entry.description.localeCompare(right.entry.description);
}

function buildPendingExpenseCandidate(candidate: RankedExpenseCandidate): PendingExpenseCandidate {
  return {
    id: candidate.expense.id ?? "",
    label: buildSelectionOptionLabel([
      candidate.expense.description,
      formatCurrencyFromCents(candidate.expense.amountInCents),
      formatShortDateBr(candidate.expense.date),
      candidate.categoryName || null
    ]),
    description: candidate.expense.description,
    amountInCents: candidate.expense.amountInCents,
    date: candidate.expense.date,
    categoryName: candidate.categoryName,
    recurrenceId: candidate.expense.recurrenceId ?? null,
    recurrenceOriginalDate: candidate.expense.recurrenceOriginalDate ?? candidate.expense.date,
    recurrenceSourceId: candidate.expense.recurrenceSourceId ?? null
  };
}

function buildPendingIncomeCandidate(candidate: RankedIncomeEntryCandidate): PendingIncomeCandidate {
  return {
    id: candidate.entry.id ?? "",
    label: buildSelectionOptionLabel([
      candidate.entry.description,
      formatCurrencyFromCents(candidate.entry.amountInCents),
      formatShortDateBr(candidate.entry.date),
      candidate.entry.category
    ]),
    description: candidate.entry.description,
    amountInCents: candidate.entry.amountInCents,
    date: candidate.entry.date,
    category: candidate.entry.category,
    recurrenceId: candidate.entry.recurrenceId ?? null,
    recurrenceOriginalDate: candidate.entry.recurrenceOriginalDate ?? candidate.entry.date,
    recurrenceSourceId: candidate.entry.recurrenceSourceId ?? null
  };
}

function expenseCandidateOccurrenceKey(candidate: RankedExpenseCandidate) {
  if (candidate.expense.recurrenceId && (candidate.expense.recurrenceOriginalDate ?? candidate.expense.date)) {
    return `${candidate.expense.recurrenceId}:${candidate.expense.recurrenceOriginalDate ?? candidate.expense.date}`;
  }

  return candidate.expense.id ?? `expense:${candidate.expense.description}:${candidate.expense.date}:${candidate.expense.amountInCents}`;
}

function incomeCandidateOccurrenceKey(candidate: RankedIncomeEntryCandidate) {
  if (candidate.entry.recurrenceId && (candidate.entry.recurrenceOriginalDate ?? candidate.entry.date)) {
    return `${candidate.entry.recurrenceId}:${candidate.entry.recurrenceOriginalDate ?? candidate.entry.date}`;
  }

  return candidate.entry.id ?? `income:${candidate.entry.description}:${candidate.entry.date}:${candidate.entry.amountInCents}`;
}

function shouldReplaceExpenseCandidate(current: RankedExpenseCandidate, next: RankedExpenseCandidate) {
  const currentPreference = Number(Boolean(current.expense.recurrenceSourceId)) * 40 + current.score;
  const nextPreference = Number(Boolean(next.expense.recurrenceSourceId)) * 40 + next.score;
  return nextPreference > currentPreference;
}

function dedupeRankedExpenseCandidates(candidates: RankedExpenseCandidate[]) {
  const deduped = new Map<string, RankedExpenseCandidate>();
  const duplicateGroups = new Map<string, string[]>();

  for (const candidate of candidates) {
    const key = expenseCandidateOccurrenceKey(candidate);
    const existing = deduped.get(key);
    if (!existing) {
      deduped.set(key, candidate);
      duplicateGroups.set(key, [candidate.expense.id ?? ""]);
      continue;
    }

    duplicateGroups.get(key)?.push(candidate.expense.id ?? "");
    if (shouldReplaceExpenseCandidate(existing, candidate)) {
      deduped.set(key, candidate);
    }
  }

  const duplicatedKeys = [...duplicateGroups.entries()].filter(([, ids]) => ids.filter(Boolean).length > 1);
  if (duplicatedKeys.length > 0) {
    logAssistantDiagnostic("expense-candidate-duplicates-collapsed", {
      duplicateGroups: duplicatedKeys.map(([key, ids]) => ({ key, ids }))
    });
  }

  return [...deduped.values()].sort(compareRankedExpenseCandidates);
}

function dedupeRankedIncomeCandidates(candidates: RankedIncomeEntryCandidate[]) {
  const deduped = new Map<string, RankedIncomeEntryCandidate>();

  for (const candidate of candidates) {
    const key = incomeCandidateOccurrenceKey(candidate);
    const existing = deduped.get(key);
    if (!existing || candidate.score > existing.score) {
      deduped.set(key, candidate);
    }
  }

  return [...deduped.values()].sort(compareRankedIncomeCandidates);
}

async function rankExpenseCompletionCandidates(
  message: string,
  expenses: Awaited<ReturnType<typeof listAllMonthlyExpenses>>,
  timeZone = DEFAULT_APP_TIME_ZONE
) {
  const normalized = normalizeText(message);
  const candidateText = buildPendingExpenseSearchText(message);
  const tokens = tokenizeSelectionSearch(candidateText);
  const amountInCents = parseMoneyToCents(message);
  const period = parseTargetMonth(message, timeZone);
  const targetPeriodKey = monthKey(period.year, period.month);
  const now = nowFields(timeZone);
  const categoryNames = await buildExpenseCategoryNameMap(expenses);

  const ranked = expenses
    .filter((expense) => expense.status !== "completed" && !expense.recurrenceCancelled)
    .map((expense) => {
      const categoryName = categoryNames.get(expense.id ?? "") ?? "";
      const searchable = normalizeText([expense.description, expense.note ?? "", categoryName].filter(Boolean).join(" "));
      const description = normalizeText(expense.description);
      const directMatch = !candidateText || normalized.includes(description) || description.includes(candidateText) || candidateText.includes(description);
      const matchedTokens = tokens.filter((token) => searchable.includes(token)).length;
      const hasTextMatch = !candidateText || directMatch || matchedTokens > 0;
      const matchesAmount = !amountInCents || expense.amountInCents === amountInCents;
      if (!matchesAmount || !hasTextMatch) return null;

      const samePeriod = dateMonthKey(expense.date) === targetPeriodKey;
      let score = 0;
      if (amountInCents) score += 80;
      if (directMatch) score += 75;
      score += matchedTokens * 28;
      if (tokens.length > 0 && matchedTokens === tokens.length) score += 30;
      if (samePeriod) score += 140;
      else score += Math.max(0, 55 - monthDistance(expense.date, period.year, period.month) * 20);
      score += Math.max(0, 24 - absoluteDayDistance(expense.date, now.date));
      if (expense.recurring) score += 8;

      return { expense, score, samePeriod, directMatch, matchedTokens, categoryName } satisfies RankedExpenseCandidate;
    })
    .filter((candidate): candidate is RankedExpenseCandidate => candidate !== null)
    .sort(compareRankedExpenseCandidates);

  return dedupeRankedExpenseCandidates(ranked);
}

function buildExpenseSelectionMissingField(candidates: RankedExpenseCandidate[]): MissingField {
  return {
    ...fieldDefinition("expenseId"),
    options: candidates.slice(0, 8).map((candidate) => {
      const pendingCandidate = buildPendingExpenseCandidate(candidate);
      return { value: pendingCandidate.id, label: pendingCandidate.label };
    })
  };
}

function buildExpenseCompletionPreviewFields(expense: RankedExpenseCandidate["expense"], completedAt?: string | null, categoryName?: string) {
  return [
    { label: "Descricao", value: expense.description },
    { label: "Valor", value: formatCurrencyFromCents(expense.amountInCents) },
    { label: "Vencimento", value: formatDateBr(expense.date) },
    ...(categoryName ? [{ label: "Categoria", value: categoryName }] : []),
    ...(completedAt ? [{ label: "Pago em", value: formatDateBr(String(completedAt).slice(0, 10)) }] : [])
  ];
}

async function updateExpenseSelectionAction(
  action: AiPendingActionRecord,
  candidates: RankedExpenseCandidate[],
  completedAt?: string | null,
  message = "Encontrei mais de um gasto. Qual deles voce pagou?"
) {
  const missingFields = [buildExpenseSelectionMissingField(candidates)];
  const extractedFields: ExtractedFields = {
    ...(action.extractedFields as Record<string, unknown>),
    expenseId: null,
    candidateExpenseIds: candidates.map((candidate) => candidate.expense.id).filter(Boolean),
    candidateExpenses: candidates.map(buildPendingExpenseCandidate),
    ...(completedAt ? { completedAt } : {})
  };
  const updated = await updateAiPendingAction(action.id ?? "", { extractedFields, missingFields, status: "collecting" });
  if (!updated) return createErrorResponse("Nao consegui atualizar a selecao pendente.");
  const preview = buildPreview(
    updated,
    completedAt ? [{ label: "Pago em", value: formatDateBr(String(completedAt).slice(0, 10)) }] : [],
    "Escolher gasto para marcar como pago"
  );
  const withPreview = await updateAiPendingAction(action.id ?? "", { preview });
  return actionResponse(withPreview ?? { ...updated, preview }, message);
}

async function finalizeExpenseCompletionSelection(action: AiPendingActionRecord, candidate: RankedExpenseCandidate, completedAt?: string | null) {
  const extractedFields: ExtractedFields = {
    ...(action.extractedFields as Record<string, unknown>),
    expenseId: candidate.expense.id,
    description: candidate.expense.description,
    amountInCents: candidate.expense.amountInCents,
    expenseDate: candidate.expense.date,
    categoryName: candidate.categoryName,
    candidateExpenseIds: [candidate.expense.id].filter(Boolean),
    candidateExpenses: [buildPendingExpenseCandidate(candidate)],
    ...(completedAt ? { completedAt } : {})
  };
  const missingFields = getMissingRequiredFields(action.toolName, extractedFields);
  const status = missingFields.length ? "collecting" : "awaiting_confirmation";
  const updated = await updateAiPendingAction(action.id ?? "", { extractedFields, missingFields, status });
  if (!updated) return createErrorResponse("Nao consegui atualizar a acao pendente.");
  const preview = buildPreview(updated, buildExpenseCompletionPreviewFields(candidate.expense, completedAt, candidate.categoryName), "Marcar gasto como pago");
  const withPreview = await updateAiPendingAction(action.id ?? "", { preview });
  return actionResponse(withPreview ?? { ...updated, preview }, "Confirme para marcar este gasto como pago.");
}

function buildPendingIncomeSearchText(message: string) {
  return tokenizeSelectionSearch(
    normalizeText(message)
      .replace(/(?:r\$\s*)?\d[\d.,]*/gi, " ")
      .replace(/\b(?:entrada|receita|recebimento|real|reais)\b/g, " ")
  ).join(" ");
}

function rankIncomeEntryCandidates(
  message: string,
  entries: Awaited<ReturnType<typeof listAllMonthlyIncomeEntries>>,
  timeZone = DEFAULT_APP_TIME_ZONE
) {
  const normalized = normalizeText(message);
  const candidateText = buildPendingIncomeSearchText(message);
  const tokens = tokenizeSelectionSearch(candidateText);
  const amountInCents = parseMoneyToCents(message);
  const category = inferIncomeCategory(message);
  const period = parseTargetMonth(message, timeZone);
  const targetPeriodKey = monthKey(period.year, period.month);
  const now = nowFields(timeZone);

  const ranked = entries
    .filter((entry) => entry.status === "planned" && !entry.recurrenceCancelled)
    .map((entry) => {
      const searchable = normalizeText([entry.description, entry.category, entry.note ?? ""].filter(Boolean).join(" "));
      const description = normalizeText(entry.description);
      const categoryText = normalizeText(entry.category);
      const directMatch = !candidateText || description.includes(candidateText) || candidateText.includes(description) || categoryText.includes(candidateText);
      const matchedTokens = tokens.filter((token) => searchable.includes(token)).length;
      const hasTextMatch = !candidateText || directMatch || matchedTokens > 0;
      const matchesAmount = !amountInCents || entry.amountInCents === amountInCents;
      const matchesCategory = category === "Outros" || categoryText.includes(normalizeText(category));
      if (!matchesAmount || (!hasTextMatch && !matchesCategory)) return null;

      const samePeriod = dateMonthKey(entry.date) === targetPeriodKey;
      let score = 0;
      if (amountInCents) score += 80;
      if (directMatch) score += 70;
      if (matchesCategory) score += 28;
      score += matchedTokens * 24;
      if (tokens.length > 0 && matchedTokens === tokens.length) score += 24;
      if (samePeriod) score += 120;
      else score += Math.max(0, 48 - monthDistance(entry.date, period.year, period.month) * 18);
      score += Math.max(0, 20 - absoluteDayDistance(entry.date, now.date));

      return { entry, score, samePeriod, directMatch, matchedTokens } satisfies RankedIncomeEntryCandidate;
    })
    .filter((candidate): candidate is RankedIncomeEntryCandidate => candidate !== null)
    .sort(compareRankedIncomeCandidates);

  return dedupeRankedIncomeCandidates(ranked);
}

function buildIncomeEntrySelectionMissingField(candidates: RankedIncomeEntryCandidate[]): MissingField {
  return {
    ...fieldDefinition("incomeEntryId"),
    options: candidates.slice(0, 8).map((candidate) => {
      const pendingCandidate = buildPendingIncomeCandidate(candidate);
      return { value: pendingCandidate.id, label: pendingCandidate.label };
    })
  };
}

function buildIncomeEntryReceiptPreviewFields(entry: RankedIncomeEntryCandidate["entry"], receivedAt?: string | null) {
  return [
    { label: "Descricao", value: entry.description },
    { label: "Valor", value: formatCurrencyFromCents(entry.amountInCents) },
    { label: "Categoria", value: entry.category },
    { label: "Data prevista", value: formatDateBr(entry.date) },
    ...(receivedAt ? [{ label: "Recebido em", value: formatDateBr(String(receivedAt).slice(0, 10)) }] : [])
  ];
}

async function updateIncomeEntrySelectionAction(
  action: AiPendingActionRecord,
  candidates: RankedIncomeEntryCandidate[],
  receivedAt?: string | null,
  message = "Encontrei mais de uma entrada prevista. Qual delas voce recebeu?"
) {
  const missingFields = [buildIncomeEntrySelectionMissingField(candidates)];
  const extractedFields: ExtractedFields = {
    ...(action.extractedFields as Record<string, unknown>),
    incomeEntryId: null,
    candidateIncomeEntryIds: candidates.map((candidate) => candidate.entry.id).filter(Boolean),
    candidateIncomeEntries: candidates.map(buildPendingIncomeCandidate),
    ...(receivedAt ? { receivedAt } : {})
  };
  const updated = await updateAiPendingAction(action.id ?? "", { extractedFields, missingFields, status: "collecting" });
  if (!updated) return createErrorResponse("Nao consegui atualizar a selecao pendente.");
  const preview = buildPreview(
    updated,
    receivedAt ? [{ label: "Recebido em", value: formatDateBr(String(receivedAt).slice(0, 10)) }] : [],
    "Escolher entrada prevista"
  );
  const withPreview = await updateAiPendingAction(action.id ?? "", { preview });
  return actionResponse(withPreview ?? { ...updated, preview }, message);
}

async function finalizeIncomeEntrySelection(action: AiPendingActionRecord, candidate: RankedIncomeEntryCandidate, receivedAt?: string | null) {
  const extractedFields: ExtractedFields = {
    ...(action.extractedFields as Record<string, unknown>),
    incomeEntryId: candidate.entry.id,
    description: candidate.entry.description,
    category: candidate.entry.category,
    amountInCents: candidate.entry.amountInCents,
    incomeDate: candidate.entry.date,
    candidateIncomeEntryIds: [candidate.entry.id].filter(Boolean),
    candidateIncomeEntries: [buildPendingIncomeCandidate(candidate)],
    ...(receivedAt ? { receivedAt } : {})
  };
  const missingFields = getMissingRequiredFields(action.toolName, extractedFields);
  const status = missingFields.length ? "collecting" : "awaiting_confirmation";
  const updated = await updateAiPendingAction(action.id ?? "", { extractedFields, missingFields, status });
  if (!updated) return createErrorResponse("Nao consegui atualizar a acao pendente.");
  const preview = buildPreview(updated, buildIncomeEntryReceiptPreviewFields(candidate.entry, receivedAt), "Marcar entrada como recebida");
  const withPreview = await updateAiPendingAction(action.id ?? "", { preview });
  return actionResponse(withPreview ?? { ...updated, preview }, "Confirme para marcar esta entrada como recebida.");
}

async function resolveBudgetCategory(year: number, month: number, message: string, description?: string | null) {
  const plan = await getOrCreateMonthlyPlan(year, month);
  const resolved = resolvePlanCategoryFromMessage(plan.categories, message, description);
  if (resolved.category) {
    logAssistantDiagnostic("assistant-category-resolution", {
      period: `${year}-${pad(month)}`,
      description: description ?? null,
      categoryId: resolved.category.id,
      categoryName: resolved.category.name,
      resolution: resolved.reason
    });
    return { plan, categoryId: resolved.category.id, missing: [] };
  }

  logAssistantDiagnostic("assistant-category-resolution", {
    period: `${year}-${pad(month)}`,
    description: description ?? null,
    categoryId: null,
    resolution: "missing"
  });

  return {
    plan,
    categoryId: null,
    missing: [
      {
        name: "categoryId",
        label: "Setor",
        type: "select" as const,
        required: true,
        options: plan.categories.map((category) => ({ value: category.id, label: category.name }))
      }
    ]
  };
}

function isInvestmentPlanCategory(plan: Awaited<ReturnType<typeof getOrCreateMonthlyPlan>>, categoryId?: unknown) {
  if (typeof categoryId !== "string" || !categoryId) return false;
  const category = plan.categories.find((item) => item.id === categoryId);
  if (!category) return false;
  return normalizeText(category.id) === "investimentos" || normalizeText(category.name) === "investimentos";
}

function isPresent(value: unknown) {
  if (value === null || value === undefined) return false;
  if (typeof value === "string") return value.trim().length > 0;
  return true;
}

function fieldDefinition(name: string): MissingField {
  return missingFieldDefinitions[name] ?? { name, label: name, type: "text", required: true };
}

async function assetMissingField(): Promise<MissingField> {
  const assets = await listAssets();
  return {
    ...fieldDefinition("assetTicker"),
    options: assets.slice(0, 12).map((asset) => ({ value: asset.ticker, label: asset.ticker }))
  };
}

async function cashBoxMissingField(): Promise<MissingField> {
  const cashBoxes = await listCashBoxes();
  return {
    ...fieldDefinition("cashBoxId"),
    options: cashBoxes.slice(0, 12).map((cashBox) => ({ value: String(cashBox.id ?? cashBox.name), label: cashBox.name }))
  };
}

async function expenseCustomMissingFields(fields: ExtractedFields, timeZone = DEFAULT_APP_TIME_ZONE) {
  const currentPeriod = nowFields(timeZone);
  const plan = await getOrCreateMonthlyPlan(currentPeriod.year, currentPeriod.month);
  if (!isInvestmentPlanCategory(plan, fields.categoryId)) return [];

  const destination = typeof fields.investmentDestination === "string" ? fields.investmentDestination : "";
  if (!destination) return [fieldDefinition("investmentDestination")];

  if (destination === "asset") {
    const missing: MissingField[] = [];
    if (!isPresent(fields.assetTicker)) missing.push(await assetMissingField());
    if (!isPresent(fields.quantity)) missing.push(fieldDefinition("quantity"));
    if (!isPresent(fields.price)) missing.push(fieldDefinition("price"));
    return missing;
  }

  if (destination === "cashbox" && !isPresent(fields.cashBoxId)) {
    return [await cashBoxMissingField()];
  }

  return [];
}

function buildExpenseIntegrationFromFields(fields: ExtractedFields, idempotencyKey?: string) {
  const destination = typeof fields.investmentDestination === "string" ? fields.investmentDestination : "";
  if (destination === "asset") {
    return {
      destination: "asset" as const,
      assetTicker: typeof fields.assetTicker === "string" ? fields.assetTicker : undefined,
      operationType: "COMPRA" as const,
      quantity: isPresent(fields.quantity) ? Number(fields.quantity) : undefined,
      price: isPresent(fields.price) ? Number(fields.price) : undefined,
      fees: isPresent(fields.fees) ? Number(fields.fees) : 0,
      idempotencyKey
    };
  }

  if (destination === "cashbox") {
    return {
      destination: "cashbox" as const,
      cashBoxId: typeof fields.cashBoxId === "string" ? fields.cashBoxId : undefined,
      idempotencyKey
    };
  }

  return undefined;
}

function buildMonthlyExpenseToolPayload(fields: ExtractedFields, idempotencyKey?: string) {
  return {
    ...fields,
    integration: buildExpenseIntegrationFromFields(fields, idempotencyKey)
  };
}

function buildMonthlyIncomeEntryToolPayload(fields: ExtractedFields, idempotencyKey?: string) {
  return {
    ...fields,
    category: typeof fields.category === "string" ? fields.category : "Outros",
    incomeType: fields.recurring ? "recurring" : fields.incomeType ?? "single",
    recurring: Boolean(fields.recurring),
    sourceType: "manual",
    sourceId: null,
    idempotencyKey
  };
}

function getMissingRequiredFields(toolName: AiToolName, fields: ExtractedFields, customMissing: MissingField[] = []) {
  const customNames = new Set(customMissing.map((field) => field.name));
  const requiredMissing = toolRequirements[toolName].required
    .filter((field) => !customNames.has(field) && !isPresent(fields[field]))
    .map(fieldDefinition);

  return [...customMissing, ...requiredMissing].filter((field, index, all) => all.findIndex((item) => item.name === field.name) === index);
}

function validateToolFieldsForPreview(toolName: AiToolName, fields: ExtractedFields) {
  if (toolName === "createContribution") {
    contributionSchema.parse({
      date: String(fields.date),
      value: Number(fields.amountInCents) / 100,
      description: typeof fields.description === "string" ? fields.description : undefined
    });
    return;
  }

  if (toolName === "createMonthlyExpense") {
    monthlyExpenseSchema.parse(buildMonthlyExpenseToolPayload(fields));
    return;
  }

  if (toolName === "createIncomeEntry") {
    monthlyIncomeEntrySchema.parse(buildMonthlyIncomeEntryToolPayload(fields));
    return;
  }

  if (toolName === "updateMonthlyIncome") {
    const month = Number(fields.month);
    const year = Number(fields.year);
    const incomeInCents = Number(fields.incomeInCents);
    if (!Number.isInteger(month) || month < 1 || month > 12) throw new Error("Invalid month");
    if (!Number.isInteger(year) || year < 1970 || year > 2200) throw new Error("Invalid year");
    if (!Number.isInteger(incomeInCents) || incomeInCents < 0) throw new Error("Invalid income");
    return;
  }

  if (toolName === "createFinancialGoal") {
    goalSchema.parse({
      title: String(fields.title),
      type: fields.type,
      target: Number(fields.targetInCents) / 100,
      active: true,
      completed: false
    });
    return;
  }

  if (toolName === "markExpenseAsCompleted" && !isPresent(fields.expenseId)) {
    throw new Error("Expense id is required");
  }

  if (toolName === "markIncomeEntryAsReceived" && !isPresent(fields.incomeEntryId)) {
    throw new Error("Income entry id is required");
  }

  if (
    toolName === "createInvestmentPurchase" ||
    toolName === "createInvestmentSale" ||
    toolName === "registerBonus" ||
    toolName === "registerSplit" ||
    toolName === "registerReverseSplit"
  ) {
    const type = toolName === "createInvestmentPurchase"
      ? "COMPRA"
      : toolName === "createInvestmentSale"
        ? "VENDA"
        : toolName === "registerBonus"
          ? "BONIFICACAO"
          : toolName === "registerSplit"
            ? "DESDOBRAMENTO"
            : "GRUPAMENTO";
    operationSchema.parse({
      assetTicker: String(fields.assetTicker),
      type,
      quantity: Number(fields.quantity),
      price: Number(fields.price ?? 0),
      fees: Number(fields.fees ?? 0),
      totalValue: Number(fields.quantity) * Number(fields.price ?? 0),
      date: String(fields.date),
      notes: typeof fields.notes === "string" ? fields.notes : undefined
    });
    return;
  }

  if (toolName === "registerDividend" || toolName === "registerJCP") {
    dividendSchema.parse({
      assetTicker: String(fields.assetTicker),
      type: toolName === "registerJCP" ? "jcp" : "dividendo",
      totalValue: Number(fields.amountInCents) / 100,
      amountPerShare: isPresent(fields.amountPerShare) ? Number(fields.amountPerShare) : undefined,
      quantityEligible: isPresent(fields.quantityEligible) ? Number(fields.quantityEligible) : undefined,
      paymentDate: String(fields.paymentDate),
      status: "received",
      source: "manual",
      notes: typeof fields.notes === "string" ? fields.notes : undefined
    });
    return;
  }

  if (toolName === "markDividendReceived") {
    if (!isPresent(fields.dividendId)) throw new Error("Dividend id is required");
    return;
  }

  if (toolName === "updateSettingsProfile") {
    const parsed = settingsUpdateSchema.parse(fields);
    if (Object.keys(parsed).length === 0) {
      throw new Error("At least one settings field is required");
    }
  }
}

function meaningfulPreviewFields(fields: Array<{ label: string; value: string }>) {
  return fields.filter((field) => sanitizeExtractedDescription(field.value) || /valor|data|horario|periodo|renda|entrada|categoria|setor|tipo|ativo|quantidade|preco|taxas|total|evento/i.test(normalizeText(field.label)));
}

function buildPreview(action: AiPendingActionRecord, fields: Array<{ label: string; value: string }>, title: string): NonNullable<AiChatStructuredResponse["pendingAction"]> {
  return {
    id: action.id ?? "",
    actionType: action.actionType,
    title,
    status: action.status,
    riskLevel: action.riskLevel,
    fields: meaningfulPreviewFields(fields).map((field) => ({ name: field.label, label: field.label, value: field.value, type: "text", required: false })),
    missingFields: action.missingFields,
    confirmLabel: action.riskLevel === "high" ? "Confirmar alteracao sensivel" : "Confirmar operacao",
    cancelLabel: "Cancelar",
    editLabel: "Editar"
  };
}

async function createPendingAction(input: {
  sessionId: string;
  actionType: string;
  toolName: AiToolName;
  extractedFields: ExtractedFields;
  missingFields?: AiPendingActionRecord["missingFields"];
  riskLevel?: AiPendingActionRiskLevel;
  title: string;
  previewFields: Array<{ label: string; value: string }>;
}) {
  const missingFields = getMissingRequiredFields(input.toolName, input.extractedFields, input.missingFields ?? []);
  if (missingFields.length === 0) validateToolFieldsForPreview(input.toolName, input.extractedFields);
  const status = missingFields.length ? "collecting" : "awaiting_confirmation";
  const idempotencyKey = `${input.sessionId}:${input.toolName}:${randomUUID()}`;
  const action = await createAiPendingAction({
    sessionId: input.sessionId,
    actionType: input.actionType,
    toolName: input.toolName,
    extractedFields: input.extractedFields,
    missingFields,
    preview: null,
    status,
    riskLevel: input.riskLevel ?? getAiToolCatalogEntry(input.toolName).risk,
    expiresAt: new Date(Date.now() + pendingActionTtlMs),
    idempotencyKey
  });
  const preview = buildPreview(action, input.previewFields, input.title);
  const saved = action.id ? await updateAiPendingAction(action.id, { preview }) : action;
  return saved ? { ...saved, preview } : { ...action, preview };
}

function actionResponse(action: AiPendingActionRecord, message: string): AiChatStructuredResponse {
  if (action.status === "collecting") {
    const selectField = action.missingFields.find((field) => field.type === "select" && (field.options?.length ?? 0) > 0);
    return createStructuredResponse({
      responseType: "form",
      title: action.preview?.title ?? (selectField ? "Escolha uma opcao" : "Preciso de mais uma informacao"),
      message,
      pendingAction: action.preview,
      sections: [
        { type: "alert", items: [{ title: "Campo pendente", description: message, severity: "info" }] },
        ...(selectField
          ? [
              {
                type: "list" as const,
                title: selectField.label,
                items: (selectField.options ?? []).slice(0, 8).map((option) => ({ title: option.label, severity: "info" as const }))
              }
            ]
          : [])
      ],
      suggestions: selectField ? ["Responda com o numero ou com o nome", "cancelar"] : []
    });
  }

  return createStructuredResponse({
    responseType: "confirmation",
    title: action.preview?.title ?? "Confirmar operacao",
    message,
    pendingAction: action.preview,
    sections: [
      {
        type: "metrics",
        metrics: (action.preview?.fields ?? []).map((field) => ({
          label: field.label,
          value: String(field.value ?? ""),
          format: field.type === "currency" ? "currency" : "text",
          status: "neutral"
        }))
      }
    ]
  });
}

function inferEntityId(value: unknown) {
  if (!value || typeof value !== "object") return undefined;
  const record = value as Record<string, unknown>;
  if (typeof record.id === "string" && record.id.length > 0) return record.id;
  if (typeof record._id === "string" && record._id.length > 0) return record._id;
  return undefined;
}

function normalizeAffectedEntities(entities: AiAffectedEntity[]) {
  const unique = new Map<string, AiAffectedEntity>();

  for (const entity of entities) {
    if (!entity.type) continue;
    const id = entity.id ?? undefined;
    const key = `${entity.type}:${id ?? ""}`;
    if (!unique.has(key)) unique.set(key, id ? { type: entity.type, id } : { type: entity.type });
  }

  return [...unique.values()];
}

function inferAffectedEntities(action: AiPendingActionRecord, result: unknown): AiAffectedEntity[] {
  const fields = action.extractedFields;

  if (action.toolName === "createContribution") {
    return normalizeAffectedEntities([{ type: "contribution", id: inferEntityId(result) }]);
  }

  if (action.toolName === "createMonthlyExpense") {
    const expenseRecord = result as { id?: string; integration?: { linkedEntityType?: string | null; linkedEntityId?: string | null; assetTicker?: string | null; cashBoxId?: string | null } } | null;
    return normalizeAffectedEntities([
      { type: "monthlyExpense", id: inferEntityId(result) },
      ...(expenseRecord?.integration?.linkedEntityType === "operation"
        ? [
            { type: "operation", id: expenseRecord.integration.linkedEntityId ?? undefined },
            { type: "asset", id: expenseRecord.integration.assetTicker ?? undefined }
          ]
        : []),
      ...(expenseRecord?.integration?.linkedEntityType === "cashBoxMovement"
        ? [
            { type: "cashBoxMovement", id: expenseRecord.integration.linkedEntityId ?? undefined },
            { type: "cashBox", id: expenseRecord.integration.cashBoxId ?? undefined }
          ]
        : [])
    ]);
  }

  if (action.toolName === "createIncomeEntry") {
    return normalizeAffectedEntities([{ type: "monthlyIncomeEntry", id: inferEntityId(result) }]);
  }

  if (action.toolName === "updateMonthlyIncome") {
    return normalizeAffectedEntities([{ type: "monthlyPlan", id: inferEntityId(result) }]);
  }

  if (action.toolName === "createFinancialGoal") {
    return normalizeAffectedEntities([{ type: "goal", id: inferEntityId(result) }]);
  }

  if (action.toolName === "markExpenseAsCompleted") {
    const completionResult = result as { expense?: unknown } | null;
    return normalizeAffectedEntities([
      {
        type: "monthlyExpense",
        id: inferEntityId(completionResult?.expense) ?? (typeof fields.expenseId === "string" ? fields.expenseId : undefined)
      }
    ]);
  }

  if (action.toolName === "markIncomeEntryAsReceived") {
    const completionResult = result as { incomeEntry?: unknown } | null;
    return normalizeAffectedEntities([
      {
        type: "monthlyIncomeEntry",
        id: inferEntityId(completionResult?.incomeEntry) ?? (typeof fields.incomeEntryId === "string" ? fields.incomeEntryId : undefined)
      }
    ]);
  }

  if (
    action.toolName === "createInvestmentPurchase" ||
    action.toolName === "createInvestmentSale" ||
    action.toolName === "registerBonus" ||
    action.toolName === "registerSplit" ||
    action.toolName === "registerReverseSplit"
  ) {
    return normalizeAffectedEntities([
      { type: "operation", id: inferEntityId(result) },
      { type: "asset", id: typeof fields.assetTicker === "string" ? fields.assetTicker : undefined }
    ]);
  }

  if (action.toolName === "registerDividend" || action.toolName === "registerJCP" || action.toolName === "markDividendReceived") {
    return normalizeAffectedEntities([
      { type: "dividend", id: inferEntityId(result) ?? (typeof fields.dividendId === "string" ? fields.dividendId : undefined) },
      { type: "asset", id: typeof fields.assetTicker === "string" ? fields.assetTicker : undefined }
    ]);
  }

  if (action.toolName === "updateSettingsProfile") {
    return normalizeAffectedEntities([{ type: "settings" }]);
  }

  return [];
}

function successSuggestions(route?: string) {
  if (route === "/investimentos/aportes") return ["Como ficaram meus aportes?"];
  if (route === "/operacoes") return ["Como ficou minha carteira?"];
  if (route === "/dividendos") return ["Como ficaram meus dividendos?"];
  if (route === "/configuracoes") return ["Quais configuracoes estao ativas agora?"];
  return [];
}

function resolveSuccessRouteLabel(route?: string) {
  if (route === "/investimentos/aportes") return "Ver aportes";
  if (route === "/operacoes") return "Ver operacoes";
  if (route === "/dividendos") return "Ver dividendos";
  if (route === "/planejamento-mensal/gastos") return "Ver movimentacoes";
  if (route === "/metas") return "Ver metas";
  if (route === "/planejamento-mensal/orcamento") return "Ver orcamento";
  if (route === "/configuracoes") return "Ver configuracoes";
  return "Ver dados";
}

function successResponse(message: string, action: AiPendingActionRecord, result: unknown, route?: string): AiChatStructuredResponse {
  const catalogEntry = getAiToolCatalogEntry(action.toolName);
  const resolvedRoute = route ?? getAiToolPrimaryRoute(action.toolName);
  const affectedEntities = inferAffectedEntities(action, result);
  const dynamicDomains = new Set(catalogEntry.affectedDomains);

  if (action.toolName === "createMonthlyExpense" || action.toolName === "markExpenseAsCompleted") {
    const expenseRecord =
      action.toolName === "markExpenseAsCompleted"
        ? ((result as { expense?: { allocationKind?: string } | null } | null)?.expense ?? null)
        : (result as { allocationKind?: string } | null);
    if (expenseRecord?.allocationKind === "investment_contribution") {
      dynamicDomains.add("dashboard");
      dynamicDomains.add("portfolio");
      dynamicDomains.add("operations");
    }
    if (expenseRecord?.allocationKind === "cash_box_contribution") {
      dynamicDomains.add("dashboard");
      dynamicDomains.add("portfolio");
      dynamicDomains.add("cashBoxes");
    }
  }

  return createStructuredResponse({
    responseType: "success",
    title: "Operacao concluida",
    message,
    sections: [
      { type: "alert", items: [{ title: "Sucesso", description: message, severity: "success" }] },
      {
        type: "metrics",
        metrics: (action.preview?.fields ?? []).map((field) => ({
          label: field.label,
          value: String(field.value ?? ""),
          format: "text",
          status: "neutral"
        }))
      },
      ...(resolvedRoute
        ? [{
            type: "actions" as const,
            actions: [{
              id: catalogEntry.uiActionId ?? "view-result",
              label: resolveSuccessRouteLabel(resolvedRoute),
              type: "navigate" as const,
              route: resolvedRoute
            }]
          }]
        : [])
    ],
    suggestions: successSuggestions(resolvedRoute),
    metadata: {
      generatedAt: new Date().toISOString(),
      affectedDomains: [...dynamicDomains],
      affectedEntities,
      mutationKey: catalogEntry.clientMutationKey
    },
    pendingAction: {
      ...(action.preview ?? {
        id: action.id ?? "",
        actionType: action.actionType,
        title: action.actionType,
        status: "executed",
        riskLevel: action.riskLevel,
        fields: [],
        missingFields: [],
        confirmLabel: "Confirmar operacao",
        cancelLabel: "Cancelar",
        editLabel: "Editar"
      }),
      status: "executed"
    }
  });
}

function formatMonthPeriodLabel(year: number, month: number, timeZone = DEFAULT_APP_TIME_ZONE) {
  return titleCaseDescription(
    new Intl.DateTimeFormat("pt-BR", {
      month: "long",
      year: "numeric",
      timeZone
    }).format(new Date(Date.UTC(year, month - 1, 1, 12, 0, 0, 0)))
  );
}

function hasPlanningData(overview: Awaited<ReturnType<typeof getMonthlyPlanningOverview>>) {
  return overview.plan.incomeInCents > 0 || overview.expenses.length > 0 || overview.incomeEntries.length > 0;
}

function buildPlanningEmptyResponse(title: string, message: string) {
  return createStructuredResponse({
    responseType: "summary",
    title,
    message
  });
}

async function buildSpentSummaryResponse(message: string, timeZone = DEFAULT_APP_TIME_ZONE) {
  const period = parseTargetMonth(message, timeZone);
  const overview = await getMonthlyPlanningOverview(period.year, period.month);
  logAssistantDiagnostic("assistant-planning-read", {
    kind: "spent",
    period: `${period.year}-${pad(period.month)}`,
    timezone: timeZone,
    hasData: hasPlanningData(overview),
    expenseCount: overview.expenses.length
  });

  if (!hasPlanningData(overview)) {
    return buildPlanningEmptyResponse(
      `Gastos de ${formatMonthPeriodLabel(period.year, period.month, timeZone)}`,
      "Ainda nao encontrei dados financeiros suficientes nesse periodo para calcular seus gastos com seguranca."
    );
  }

  const title = `Gastos de ${formatMonthPeriodLabel(period.year, period.month, timeZone)}`;
  const topCategories = overview.categories
    .filter((category) => category.completedInCents > 0)
    .sort((left, right) => right.completedInCents - left.completedInCents)
    .slice(0, 3);

  return createStructuredResponse({
    responseType: "summary",
    title,
    message: `Voce ja gastou ${formatCurrencyFromCents(overview.summary.completedConsumptionInCents)} no periodo consultado.`,
    sections: [
      {
        type: "metrics",
        title: "Resumo",
        metrics: [
          { label: "Gasto realizado", value: formatCurrencyFromCents(overview.summary.completedConsumptionInCents), format: "currency" },
          { label: "Previstos restantes", value: formatCurrencyFromCents(overview.summary.plannedConsumptionInCents), format: "currency" },
          { label: "Restante atual", value: formatCurrencyFromCents(overview.summary.remainingIncomeInCents), format: "currency" }
        ]
      },
      ...(topCategories.length > 0
        ? [{
            type: "list" as const,
            title: "Categorias com mais gasto",
            items: topCategories.map((category) => ({
              title: category.name,
              description: formatCurrencyFromCents(category.completedInCents),
              severity: "info" as const
            }))
          }]
        : [])
    ],
    suggestions: ["Quanto tenho livre pra gastar ainda?", "Mostrar gastos previstos"]
  });
}

async function buildAvailableBudgetSummaryResponse(message: string, timeZone = DEFAULT_APP_TIME_ZONE) {
  const period = parseTargetMonth(message, timeZone);
  const overview = await getMonthlyPlanningOverview(period.year, period.month);
  logAssistantDiagnostic("assistant-planning-read", {
    kind: "available-budget",
    period: `${period.year}-${pad(period.month)}`,
    timezone: timeZone,
    hasData: hasPlanningData(overview),
    remainingIncomeAfterPlannedInCents: overview.summary.remainingIncomeAfterPlannedInCents
  });

  if (!hasPlanningData(overview)) {
    return buildPlanningEmptyResponse(
      `Disponivel em ${formatMonthPeriodLabel(period.year, period.month, timeZone)}`,
      "Ainda nao encontrei dados suficientes nesse periodo para calcular quanto esta livre para gastar."
    );
  }

  const title = `Disponivel em ${formatMonthPeriodLabel(period.year, period.month, timeZone)}`;
  const available = overview.summary.remainingIncomeAfterPlannedInCents;

  return createStructuredResponse({
    responseType: "summary",
    title,
    message:
      available >= 0
        ? `Voce ainda tem ${formatCurrencyFromCents(available)} livres apos considerar o que ja aconteceu e o que ainda esta previsto.`
        : `Seu planejamento esta ${formatCurrencyFromCents(Math.abs(available))} acima do saldo disponivel quando considero realizados e previstos.`,
    sections: [
      {
        type: "metrics",
        title: "Resumo",
        metrics: [
          { label: "Livre para gastar", value: formatCurrencyFromCents(available), format: "currency" },
          { label: "Pode gastar por dia", value: formatCurrencyFromCents(overview.summary.canSpendPerDayInCents), format: "currency" },
          { label: "Dias restantes", value: String(overview.summary.remainingDays), format: "number" }
        ]
      }
    ],
    suggestions: ["Quanto gastei esse mes?", "Mostrar maiores gastos"]
  });
}

async function buildIncomeSummaryResponse(message: string, timeZone = DEFAULT_APP_TIME_ZONE) {
  const period = parseTargetMonth(message, timeZone);
  const overview = await getMonthlyPlanningOverview(period.year, period.month);
  logAssistantDiagnostic("assistant-planning-read", {
    kind: "income",
    period: `${period.year}-${pad(period.month)}`,
    timezone: timeZone,
    hasData: hasPlanningData(overview),
    currentTotalIncomeInCents: overview.summary.currentTotalIncomeInCents
  });

  if (!hasPlanningData(overview)) {
    return buildPlanningEmptyResponse(
      `Receitas de ${formatMonthPeriodLabel(period.year, period.month, timeZone)}`,
      "Ainda nao encontrei dados financeiros suficientes nesse periodo para calcular suas receitas com seguranca."
    );
  }

  const totalIncome = overview.summary.currentTotalIncomeInCents;
  const dividendDetail = overview.plan.includeDividendsAsIncome
    ? `, incluindo ${formatCurrencyFromCents(overview.summary.dividendIncomeInCents)} de dividendos recebidos`
    : "";

  return createStructuredResponse({
    responseType: "summary",
    title: `Receitas de ${formatMonthPeriodLabel(period.year, period.month, timeZone)}`,
    message: `Neste periodo, sua renda total considerada pelo planejamento esta em ${formatCurrencyFromCents(totalIncome)}. Isso inclui ${formatCurrencyFromCents(overview.summary.baseIncomeInCents)} de renda base e ${formatCurrencyFromCents(overview.summary.completedExtraIncomeInCents)} de entradas extras recebidas${dividendDetail}.`,
    sections: [
      {
        type: "metrics",
        title: "Resumo",
        metrics: [
          { label: "Renda total", value: formatCurrencyFromCents(totalIncome), format: "currency" },
          { label: "Renda base", value: formatCurrencyFromCents(overview.summary.baseIncomeInCents), format: "currency" },
          { label: "Entradas extras recebidas", value: formatCurrencyFromCents(overview.summary.completedExtraIncomeInCents), format: "currency" },
          { label: "Entradas extras previstas", value: formatCurrencyFromCents(overview.summary.plannedExtraIncomeInCents), format: "currency" }
        ]
      }
    ],
    suggestions: ["Qual meu saldo?", "Quanto tenho livre pra gastar?"]
  });
}

async function buildBalanceSummaryResponse(message: string, timeZone = DEFAULT_APP_TIME_ZONE) {
  const period = parseTargetMonth(message, timeZone);
  const overview = await getMonthlyPlanningOverview(period.year, period.month);
  logAssistantDiagnostic("assistant-planning-read", {
    kind: "balance",
    period: `${period.year}-${pad(period.month)}`,
    timezone: timeZone,
    hasData: hasPlanningData(overview),
    remainingIncomeInCents: overview.summary.remainingIncomeInCents,
    remainingIncomeAfterPlannedInCents: overview.summary.remainingIncomeAfterPlannedInCents
  });

  if (!hasPlanningData(overview)) {
    return buildPlanningEmptyResponse(
      `Saldo de ${formatMonthPeriodLabel(period.year, period.month, timeZone)}`,
      "Ainda nao encontrei dados suficientes nesse periodo para calcular seu saldo com seguranca."
    );
  }

  return createStructuredResponse({
    responseType: "summary",
    title: `Saldo de ${formatMonthPeriodLabel(period.year, period.month, timeZone)}`,
    message: `Hoje seu saldo atual esta em ${formatCurrencyFromCents(overview.summary.remainingIncomeInCents)}. Considerando tambem os gastos e entradas previstos do periodo, o saldo apos previstos fica em ${formatCurrencyFromCents(overview.summary.remainingIncomeAfterPlannedInCents)}.`,
    sections: [
      {
        type: "metrics",
        title: "Resumo",
        metrics: [
          { label: "Saldo atual", value: formatCurrencyFromCents(overview.summary.remainingIncomeInCents), format: "currency" },
          { label: "Saldo apos previstos", value: formatCurrencyFromCents(overview.summary.remainingIncomeAfterPlannedInCents), format: "currency" },
          { label: "Livre para investir", value: formatCurrencyFromCents(overview.summary.availableToInvestInCents), format: "currency" }
        ]
      }
    ],
    suggestions: ["Quanto ganhei esse mes?", "Quanto tenho livre pra gastar?"]
  });
}

async function handlePlanningReadMessage(message: string, timeZone = DEFAULT_APP_TIME_ZONE) {
  const normalized = normalizeText(message);
  if (spendingReadPattern.test(normalized)) {
    return buildSpentSummaryResponse(message, timeZone);
  }

  if (availableBudgetReadPattern.test(normalized)) {
    return buildAvailableBudgetSummaryResponse(message, timeZone);
  }

  if (incomeReadPattern.test(normalized)) {
    return buildIncomeSummaryResponse(message, timeZone);
  }

  if (balanceReadPattern.test(normalized)) {
    return buildBalanceSummaryResponse(message, timeZone);
  }

  return null;
}

async function prepareContribution(sessionId: string, message: string) {
  const amountInCents = parseMoneyToCents(message);
  if (!amountInCents) return null;
  const timeZone = await resolveCurrentAssistantTimeZone();
  const now = nowFields(timeZone);
  const description = extractExplicitContributionDescription(message);
  const fields = {
    amountInCents,
    date: now.date,
    description
  };
  const action = await createPendingAction({
    sessionId,
    actionType: "create_contribution",
    toolName: "createContribution",
    extractedFields: fields,
    title: "Registrar aporte",
    previewFields: [
      { label: "Valor", value: formatCurrencyFromCents(amountInCents) },
      { label: "Data", value: formatDateBr(now.date) },
      ...(description ? [{ label: "Descricao", value: description }] : [])
    ]
  });
  return actionResponse(action, "Confirme o registro deste aporte.");
}

async function prepareExpense(sessionId: string, message: string) {
  const amountInCents = parseMoneyToCents(message);
  if (!amountInCents) return null;
  const description = extractExpenseDescription(message);
  const timeZone = await resolveCurrentAssistantTimeZone();
  const now = nowFields(timeZone);
  const category = await resolveBudgetCategory(now.year, now.month, message, description);
  const note = extractExpenseNote(message, description);
  const fields = {
    planId: category.plan.id,
    categoryId: category.categoryId,
    description,
    amountInCents,
    date: now.date,
    time: now.time,
    paymentMethod: null,
    expenseType: /assinatura|recorrent/i.test(message) ? "recurring" : "single",
    recurring: /assinatura|recorrent/i.test(message),
    status: "completed",
    ...(note ? { note } : {})
  };
  const customMissing = [...category.missing, ...(await expenseCustomMissingFields(fields, timeZone))];
  const action = await createPendingAction({
    sessionId,
    actionType: "create_monthly_expense",
    toolName: fields.recurring ? "createMonthlyExpense" : "createMonthlyExpense",
    extractedFields: fields,
    missingFields: customMissing,
    title: "Registrar gasto",
    previewFields: [
      ...(description ? [{ label: "Descricao", value: description }] : []),
      { label: "Valor", value: formatCurrencyFromCents(amountInCents) },
      { label: "Data", value: `${formatDateBr(now.date)} ${now.time}` },
      { label: "Setor", value: category.plan.categories.find((item) => item.id === category.categoryId)?.name ?? "Pendente" },
      ...(note ? [{ label: "Observacao", value: note }] : [])
    ]
  });
  const missingNames = new Set(action.missingFields.map((field) => field.name));
  const messageText = missingNames.has("categoryId")
    ? "Em qual setor deseja registrar este gasto?"
    : missingNames.has("investmentDestination")
      ? "Esse valor foi para um aporte em ativo ou para uma caixinha?"
      : missingNames.has("assetTicker")
        ? "Em qual ativo deseja registrar este aporte?"
        : missingNames.has("cashBoxId")
          ? "Em qual caixinha deseja registrar essa transferencia?"
          : missingNames.has("quantity")
            ? "Qual foi a quantidade comprada?"
            : missingNames.has("price")
              ? "Qual foi o preco unitario?"
    : missingNames.has("description")
      ? "Qual descricao deseja usar para este gasto?"
      : "Confirme o registro deste gasto.";
  return actionResponse(action, messageText);
}

function inferIncomeCategory(message: string) {
  const normalized = normalizeText(message);
  if (/(freelance|freela|servico|servico)/.test(normalized)) return "Freelance";
  if (/(comissao|comissao)/.test(normalized)) return "Comissao";
  if (/(bonus|bonus|premio|premio)/.test(normalized)) return "Bonus";
  if (/(hora extra|extra)/.test(normalized)) return "Hora extra";
  if (/(venda|vendido|vendi)/.test(normalized)) return "Venda";
  if (/(reembolso|ressarcimento)/.test(normalized)) return "Reembolso";
  if (/(cashback)/.test(normalized)) return "Cashback";
  if (/(presente|pix)/.test(normalized)) return "Presente";
  if (/(rendimento|rendimentos)/.test(normalized)) return "Rendimentos";
  if (/(salario extra|bico)/.test(normalized)) return "Salario extra";
  return "Outros";
}

function extractIncomeEntryDescription(message: string, category: string) {
  const explicit =
    message.match(/\b(?:de|por|referente a)\s+(.+?)(?:,|\s+hoje\b|\s+ontem\b|\s+amanh[aã]\b|$)/i)?.[1] ??
    message.match(/\b(?:entrada|recebi|receber)\s+(?:de\s+)?(.+?)(?:,|\s+hoje\b|\s+ontem\b|\s+amanh[aã]\b|$)/i)?.[1];
  const description = sanitizeExtractedDescription(explicit);
  if (description && !/^\d/.test(description)) return description;
  return category === "Outros" ? "Entrada extra" : category;
}

function isPlannedIncomeMessage(message: string, date: string, timeZone = DEFAULT_APP_TIME_ZONE) {
  const normalized = normalizeText(message);
  const today = nowFields(timeZone).date;
  return date > today || /(vou receber|receberei|irei receber|previsto|prevista|agendad|amanha|proximo|proxima)/.test(normalized);
}

async function prepareIncomeEntry(sessionId: string, message: string) {
  const amountInCents = parseMoneyToCents(message);
  if (!amountInCents) return null;

  const timeZone = await resolveCurrentAssistantTimeZone();
  const period = parseTargetMonth(message, timeZone);
  const plan = await getOrCreateMonthlyPlan(period.year, period.month);
  const now = nowFields(timeZone);
  const category = inferIncomeCategory(message);
  const description = extractIncomeEntryDescription(message, category);
  const date = parseDateInput(message, timeZone) ?? now.date;
  const time = now.time;
  const status = isPlannedIncomeMessage(message, date, timeZone) ? "planned" : "received";
  const recurring = /recorrent|todo mes|mensal/i.test(message);
  const fields = {
    planId: plan.id,
    description,
    amountInCents,
    category,
    date,
    time,
    status,
    incomeType: recurring ? "recurring" : "single",
    recurring,
    recurrenceFrequency: recurring ? "monthly" : null,
    recurrenceInterval: recurring ? 1 : null,
    recurrenceDayOfMonth: recurring ? Number(date.slice(8, 10)) : null,
    recurrenceStartDate: recurring ? date : null,
    recurrenceEndDate: null,
    receivedAt: status === "received" ? getLocalTimestampWithOffset(new Date(), timeZone) : null
  };

  const action = await createPendingAction({
    sessionId,
    actionType: "create_income_entry",
    toolName: "createIncomeEntry",
    extractedFields: fields,
    title: "Registrar entrada",
    previewFields: [
      { label: "Descricao", value: description },
      { label: "Valor", value: formatCurrencyFromCents(amountInCents) },
      { label: "Categoria", value: category },
      { label: "Data", value: `${formatDateBr(date)} ${time}` },
      { label: "Status", value: status === "received" ? "Recebida" : "Prevista" }
    ]
  });
  return actionResponse(action, "Confirme o registro desta entrada.");
}

async function prepareIncome(sessionId: string, message: string) {
  const incomeInCents = parseMoneyToCents(message);
  if (!incomeInCents) return null;
  const timeZone = await resolveCurrentAssistantTimeZone();
  const period = parseTargetMonth(message, timeZone);
  const fields = { ...period, incomeInCents };
  const action = await createPendingAction({
    sessionId,
    actionType: "update_monthly_income",
    toolName: "updateMonthlyIncome",
    extractedFields: fields,
    riskLevel: "medium",
    title: "Alterar renda mensal",
    previewFields: [
      { label: "Periodo", value: `${pad(period.month)}/${period.year}` },
      { label: "Renda", value: formatCurrencyFromCents(incomeInCents) }
    ]
  });
  return actionResponse(action, "Confirme a alteracao da renda mensal.");
}

async function prepareGoal(sessionId: string, message: string) {
  const targetInCents = parseMoneyToCents(message);
  if (!targetInCents) return null;
  const normalized = message.replace(/(?:r\$\s*)?\d[\d.,]*/i, "").replace(/^(crie|criar|cadastre|cadastrar)\s+(uma\s+)?meta\s+(de|para)?/i, "").trim();
  const title = sanitizeExtractedDescription(normalized.replace(/^para\s+/i, ""));
  const fields = { title, type: "wealth", targetInCents };
  const action = await createPendingAction({
    sessionId,
    actionType: "create_financial_goal",
    toolName: "createFinancialGoal",
    extractedFields: fields,
    title: "Criar meta financeira",
    previewFields: [
      ...(title ? [{ label: "Meta", value: title }] : []),
      { label: "Valor alvo", value: formatCurrencyFromCents(targetInCents) },
      { label: "Tipo", value: "Patrimonio" }
    ]
  });
  return actionResponse(action, action.status === "collecting" ? "Qual nome deseja usar para esta meta?" : "Confirme a criacao desta meta financeira.");
}

async function prepareSettingsUpdate(sessionId: string, message: string) {
  const extractedFields: ExtractedFields = {};
  const profileName = extractProfileName(message);
  const theme = parseThemePreference(message);
  const currency = parseCurrencyPreference(message);

  if (profileName) extractedFields.profileName = profileName;
  if (theme) extractedFields.theme = theme;
  if (currency) extractedFields.currency = currency;

  if (Object.keys(extractedFields).length === 0) {
    if (!settingsWriteIntentPattern.test(message)) return null;

    return createStructuredResponse({
      responseType: "form",
      title: "Qual configuracao deseja alterar?",
      message: "Posso atualizar nome, tema ou moeda com confirmacao. Diga, por exemplo: mude meu nome para Joao ou troque para tema claro.",
      pendingAction: null,
      suggestions: ["Mudar meu nome", "Trocar para tema claro", "Usar moeda BRL"]
    });
  }

  const action = await createPendingAction({
    sessionId,
    actionType: "update_settings_profile",
    toolName: "updateSettingsProfile",
    extractedFields,
    title: "Atualizar configuracoes",
    previewFields: buildSettingsPreviewFields(extractedFields)
  });
  return actionResponse(action, "Confirme a atualizacao dessas configuracoes.");
}

async function prepareMarkExpenseCompleted(sessionId: string, message: string) {
  const normalized = normalizeText(message);
  if (!/(marque|paga|pago|paguei)/.test(normalized)) return null;
  const timeZone = await resolveCurrentAssistantTimeZone();
  const completedAt = parseCompletedAtInput(message, timeZone);
  const rankedCandidates = await rankExpenseCompletionCandidates(message, await listAllMonthlyExpenses(), timeZone);
  const resolved = pickResolvedCandidate(rankedCandidates);

  if (!resolved && rankedCandidates.length === 0) {
    return createStructuredResponse({
      responseType: "form",
      title: "Escolha o gasto",
      message: "Nao encontrei um gasto pendente correspondente.",
      pendingAction: null
    });
  }

  if (!resolved) {
    const action = await createPendingAction({
      sessionId,
      actionType: "mark_expense_completed",
      toolName: "markExpenseAsCompleted",
      extractedFields: {
        expenseId: null,
        candidateExpenseIds: rankedCandidates.map((candidate) => candidate.expense.id).filter(Boolean),
        candidateExpenses: rankedCandidates.map(buildPendingExpenseCandidate),
        completedAt
      },
      missingFields: [buildExpenseSelectionMissingField(rankedCandidates)],
      riskLevel: "medium",
      title: "Escolher gasto para marcar como pago",
      previewFields: completedAt ? [{ label: "Pago em", value: formatDateBr(String(completedAt).slice(0, 10)) }] : []
    });
    return actionResponse(action, "Encontrei mais de um gasto. Qual deles voce pagou?");
  }

  const expense = resolved.expense;
  const action = await createPendingAction({
    sessionId,
    actionType: "mark_expense_completed",
    toolName: "markExpenseAsCompleted",
    extractedFields: {
      expenseId: expense.id,
      description: expense.description,
      amountInCents: expense.amountInCents,
      expenseDate: expense.date,
      categoryName: resolved.categoryName,
      completedAt
    },
    riskLevel: "medium",
    title: "Marcar gasto como pago",
    previewFields: buildExpenseCompletionPreviewFields(expense, completedAt, resolved.categoryName)
  });
  return actionResponse(action, "Confirme para marcar este gasto como pago.");
}

async function prepareMarkIncomeEntryReceived(sessionId: string, message: string) {
  const normalized = normalizeText(message);
  if (!/(marque|recebi|recebida|recebido|entrada)/.test(normalized)) return null;
  const timeZone = await resolveCurrentAssistantTimeZone();
  const receivedAt = parseCompletedAtInput(message, timeZone);
  const rankedCandidates = rankIncomeEntryCandidates(message, await listAllMonthlyIncomeEntries(), timeZone);
  const resolved = pickResolvedCandidate(rankedCandidates);

  if (!resolved && rankedCandidates.length === 0) {
    return createStructuredResponse({
      responseType: "form",
      title: "Escolha a entrada",
      message: "Nao encontrei uma entrada prevista correspondente.",
      pendingAction: null
    });
  }

  if (!resolved) {
    const action = await createPendingAction({
      sessionId,
      actionType: "mark_income_entry_received",
      toolName: "markIncomeEntryAsReceived",
      extractedFields: {
        incomeEntryId: null,
        candidateIncomeEntryIds: rankedCandidates.map((candidate) => candidate.entry.id).filter(Boolean),
        candidateIncomeEntries: rankedCandidates.map(buildPendingIncomeCandidate),
        receivedAt
      },
      missingFields: [buildIncomeEntrySelectionMissingField(rankedCandidates)],
      riskLevel: "low",
      title: "Escolher entrada prevista",
      previewFields: receivedAt ? [{ label: "Recebido em", value: formatDateBr(String(receivedAt).slice(0, 10)) }] : []
    });
    return actionResponse(action, "Encontrei mais de uma entrada prevista. Qual delas voce recebeu?");
  }

  const entry = resolved.entry;
  const action = await createPendingAction({
    sessionId,
    actionType: "mark_income_entry_received",
    toolName: "markIncomeEntryAsReceived",
    extractedFields: {
      incomeEntryId: entry.id,
      description: entry.description,
      category: entry.category,
      amountInCents: entry.amountInCents,
      incomeDate: entry.date,
      receivedAt
    },
    riskLevel: "low",
    title: "Marcar entrada como recebida",
    previewFields: buildIncomeEntryReceiptPreviewFields(entry, receivedAt)
  });
  return actionResponse(action, "Confirme para marcar esta entrada como recebida.");
}

function expenseCollectingMessage(missingFields: MissingField[]) {
  const missingNames = new Set(missingFields.map((field) => field.name));
  if (missingNames.has("categoryId")) return "Em qual setor deseja registrar este gasto?";
  if (missingNames.has("investmentDestination")) return "Esse valor foi para um aporte em ativo ou para uma caixinha?";
  if (missingNames.has("assetTicker")) return "Em qual ativo deseja registrar este aporte?";
  if (missingNames.has("cashBoxId")) return "Em qual caixinha deseja registrar essa transferencia?";
  if (missingNames.has("quantity")) return "Qual foi a quantidade comprada?";
  if (missingNames.has("price")) return "Qual foi o preco unitario?";
  if (missingNames.has("description")) return "Qual descricao deseja usar para este gasto?";
  return "Confirme o registro deste gasto.";
}

async function refreshExpenseCollectingAction(
  action: AiPendingActionRecord,
  extractedFields: ExtractedFields,
  categoryName?: string,
  timeZone = DEFAULT_APP_TIME_ZONE
) {
  const customMissing = await expenseCustomMissingFields(extractedFields, timeZone);
  const missingFields = getMissingRequiredFields(action.toolName, extractedFields, customMissing);
  if (missingFields.length === 0) validateToolFieldsForPreview(action.toolName, extractedFields);
  const status = missingFields.length ? "collecting" : "awaiting_confirmation";
  const updated = await updateAiPendingAction(action.id ?? "", { extractedFields, missingFields, status });
  if (!updated) return null;
  const currentPeriod = nowFields(timeZone);
  const plan = await getOrCreateMonthlyPlan(currentPeriod.year, currentPeriod.month);
  const resolvedCategoryName = categoryName ?? plan.categories.find((item) => item.id === extractedFields.categoryId)?.name ?? "Pendente";
  const preview = buildPreview(updated, [
    ...(isPresent(extractedFields.description) ? [{ label: "Descricao", value: String(extractedFields.description) }] : []),
    { label: "Valor", value: formatCurrencyFromCents(Number(extractedFields.amountInCents)) },
    { label: "Data", value: `${formatDateBr(String(extractedFields.date))} ${String(extractedFields.time ?? "")}` },
    { label: "Setor", value: resolvedCategoryName },
    ...(typeof extractedFields.investmentDestination === "string"
      ? [{ label: "Destino", value: extractedFields.investmentDestination === "asset" ? "Aporte em ativo" : "Caixinha" }]
      : []),
    ...(typeof extractedFields.assetTicker === "string" ? [{ label: "Ativo", value: extractedFields.assetTicker }] : []),
    ...(typeof extractedFields.cashBoxId === "string" ? [{ label: "Caixinha", value: extractedFields.cashBoxId }] : []),
    ...(isPresent(extractedFields.quantity) ? [{ label: "Quantidade", value: String(extractedFields.quantity) }] : []),
    ...(isPresent(extractedFields.price) ? [{ label: "Preco", value: formatCurrencyFromCents(Math.round(Number(extractedFields.price) * 100)) }] : []),
    ...(isPresent(extractedFields.note) ? [{ label: "Observacao", value: String(extractedFields.note) }] : [])
  ], "Registrar gasto");
  const withPreview = await updateAiPendingAction(action.id ?? "", { preview });
  return { action: withPreview ?? { ...updated, preview }, missingFields, status };
}

async function prepareInvestmentOperation(sessionId: string, message: string, operationType: "COMPRA" | "VENDA" | "BONIFICACAO" | "DESDOBRAMENTO" | "GRUPAMENTO") {
  const timeZone = await resolveCurrentAssistantTimeZone();
  const now = nowFields(timeZone);
  const date = parseDateInput(message, timeZone) ?? now.date;
  const ticker = extractTicker(message);
  const quantity = parseQuantity(message);
  const price = operationType === "BONIFICACAO" || operationType === "DESDOBRAMENTO" || operationType === "GRUPAMENTO" ? 0 : parseInvestmentPrice(message);
  const feesInCents = parseFeesToCents(message);
  const toolName: AiToolName =
    operationType === "COMPRA"
      ? "createInvestmentPurchase"
      : operationType === "VENDA"
        ? "createInvestmentSale"
        : operationType === "DESDOBRAMENTO"
          ? "registerSplit"
          : operationType === "GRUPAMENTO"
            ? "registerReverseSplit"
            : "registerBonus";

  const extractedFields: ExtractedFields = {
    assetTicker: ticker,
    type: operationType,
    quantity,
    price,
    fees: feesInCents ? feesInCents / 100 : 0,
    date,
    notes: sanitizeExtractedDescription(message.match(/\b(?:obs|observa[cç][aã]o|nota)\s*:?\s*(.+)$/i)?.[1] ?? null)
  };

  const customMissing: MissingField[] = [];
  if (!ticker) customMissing.push(await assetMissingField());
  const title = operationType === "COMPRA" ? "Registrar compra" : operationType === "VENDA" ? "Registrar venda" : `Registrar ${operationTypeLabel(operationType).toLowerCase()}`;
  const total = quantity && price ? quantity * price + Number(extractedFields.fees ?? 0) : null;
  const previewFields = [
    ...(ticker ? [{ label: "Ativo", value: ticker }] : []),
    ...(quantity ? [{ label: "Quantidade", value: String(quantity) }] : []),
    ...(operationType !== "BONIFICACAO" && price ? [{ label: "Preco", value: formatCurrencyFromCents(Math.round(price * 100)) }] : []),
    ...(Number(extractedFields.fees) > 0 ? [{ label: "Taxas", value: formatCurrencyFromCents(Math.round(Number(extractedFields.fees) * 100)) }] : []),
    ...(total ? [{ label: "Total", value: formatCurrencyFromCents(Math.round(total * 100)) }] : []),
    { label: "Data", value: formatDateBr(date) },
    { label: "Evento", value: operationTypeLabel(operationType) }
  ];

  const action = await createPendingAction({
    sessionId,
    actionType: operationType === "COMPRA" ? "create_investment_purchase" : operationType === "VENDA" ? "create_investment_sale" : `register_${operationType.toLowerCase()}`,
    toolName,
    extractedFields,
    missingFields: customMissing,
    title,
    previewFields
  });
  const missingNames = new Set(action.missingFields.map((field) => field.name));
  const messageText = missingNames.has("assetTicker")
    ? "Qual ativo deseja usar?"
    : missingNames.has("quantity")
      ? "Qual foi a quantidade?"
      : missingNames.has("price")
        ? "Qual foi o preco unitario?"
        : `Confirme ${operationType === "COMPRA" ? "esta compra" : operationType === "VENDA" ? "esta venda" : "este evento"}.`;
  return actionResponse(action, messageText);
}

async function prepareDividendIncome(sessionId: string, message: string, type: "dividendo" | "jcp") {
  const timeZone = await resolveCurrentAssistantTimeZone();
  const now = nowFields(timeZone);
  const explicitPaymentDate = parseDateInput(message, timeZone);
  const paymentDate = explicitPaymentDate ?? now.date;
  const ticker = extractTicker(message);
  const amountInCents = parseMoneyToCents(message);
  const matchingDividend = await findMatchingExpectedDividend({
    assetTicker: ticker,
    amountInCents,
    paymentDate: explicitPaymentDate,
    referenceMonth: paymentDate.slice(0, 7),
    type
  });
  const extractedFields: ExtractedFields = {
    ...(matchingDividend?.id ? { dividendId: matchingDividend.id } : {}),
    assetTicker: ticker,
    amountInCents,
    paymentDate,
    receivedAt: paymentDate,
    type,
    notes: sanitizeExtractedDescription(message.match(/\b(?:obs|observa[cç][aã]o|nota)\s*:?\s*(.+)$/i)?.[1] ?? null)
  };
  const customMissing: MissingField[] = [];
  if (!ticker) customMissing.push(await assetMissingField());
  const title = matchingDividend ? "Marcar dividendo como recebido" : type === "jcp" ? "Registrar JCP" : "Registrar dividendo";
  const toolName: AiToolName = matchingDividend ? "markDividendReceived" : type === "jcp" ? "registerJCP" : "registerDividend";
  const action = await createPendingAction({
    sessionId,
    actionType: matchingDividend ? "mark_dividend_received" : type === "jcp" ? "register_jcp" : "register_dividend",
    toolName,
    extractedFields,
    missingFields: customMissing,
    title,
    previewFields: [
      ...(ticker ? [{ label: "Ativo", value: ticker }] : []),
      ...(amountInCents ? [{ label: "Valor", value: formatCurrencyFromCents(amountInCents) }] : []),
      { label: "Data", value: formatDateBr(paymentDate) },
      { label: "Tipo", value: type === "jcp" ? "JCP" : "Dividendo" },
      ...(matchingDividend ? [{ label: "Origem", value: "Previsto existente" }] : [])
    ]
  });
  const missingNames = new Set(action.missingFields.map((field) => field.name));
  const messageText = missingNames.has("assetTicker")
    ? "De qual ativo foi esse recebimento?"
    : missingNames.has("amountInCents")
      ? "Qual foi o valor recebido?"
      : "Confirme este recebimento.";
  return actionResponse(action, messageText);
}

function unsupportedInvestmentAction(message: string) {
  return createStructuredResponse({
    responseType: "error",
    title: "Operacao ainda indisponivel",
    message,
    pendingAction: null,
    sections: [{ type: "alert", items: [{ title: "Nao executei nada", description: message, severity: "warning" }] }],
    suggestions: ["Registrar compra", "Registrar venda", "Registrar dividendo"]
  });
}

function parseDateInput(message: string, timeZone = DEFAULT_APP_TIME_ZONE) {
  const normalized = normalizeText(message);
  const current = nowFields(timeZone);
  if (/\b(hoje|agora)\b/.test(normalized)) return current.date;
  if (/\bontem\b/.test(normalized)) {
    return shiftDateKey(current.date, -1);
  }
  const iso = message.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (iso) return iso[1];
  const br = message.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  if (!br) return null;
  const year = br[3] ? Number(br[3].length === 2 ? `20${br[3]}` : br[3]) : current.year;
  return `${year}-${pad(Number(br[2]))}-${pad(Number(br[1]))}`;
}

function parseCompletedAtInput(message: string, timeZone = DEFAULT_APP_TIME_ZONE) {
  const normalized = normalizeText(message);
  if (!/\b(agora|hoje|ontem)\b/.test(normalized) && !parseDateInput(message, timeZone)) return undefined;
  if (/\bagora\b/.test(normalized)) return getLocalTimestampWithOffset(new Date(), timeZone);

  const paymentDate = parseDateInput(message, timeZone);
  if (!paymentDate) return undefined;

  const current = nowFields(timeZone);
  return getLocalTimestampWithOffset(parseLocalExpenseDate(paymentDate, current.time, timeZone), timeZone);
}

function parseLooseNumber(message: string) {
  const match = message.match(/(\d+(?:[.,]\d+)?)/);
  return match ? parseBrazilianNumber(match[1]) : null;
}

function investmentToolTitle(toolName: AiToolName) {
  const titles: Partial<Record<AiToolName, string>> = {
    createInvestmentPurchase: "Registrar compra",
    createInvestmentSale: "Registrar venda",
    registerBonus: "Registrar bonificacao",
    registerSplit: "Registrar desdobramento",
    registerReverseSplit: "Registrar grupamento",
    registerDividend: "Registrar dividendo",
    registerJCP: "Registrar JCP"
  };
  return titles[toolName] ?? "Registrar investimento";
}

function investmentPreviewFields(toolName: AiToolName, fields: ExtractedFields) {
  const quantity = Number(fields.quantity);
  const price = Number(fields.price);
  const fees = Number(fields.fees ?? 0);
  const amountInCents = Number(fields.amountInCents);
  const total = Number.isFinite(quantity) && Number.isFinite(price) && price > 0 ? quantity * price + fees : null;
  return [
    ...(isPresent(fields.assetTicker) ? [{ label: "Ativo", value: String(fields.assetTicker) }] : []),
    ...(isPresent(fields.quantity) ? [{ label: "Quantidade", value: String(fields.quantity) }] : []),
    ...(price > 0 ? [{ label: "Preco", value: formatCurrencyFromCents(Math.round(price * 100)) }] : []),
    ...(fees > 0 ? [{ label: "Taxas", value: formatCurrencyFromCents(Math.round(fees * 100)) }] : []),
    ...(total ? [{ label: "Total", value: formatCurrencyFromCents(Math.round(total * 100)) }] : []),
    ...(Number.isFinite(amountInCents) && amountInCents > 0 ? [{ label: "Valor", value: formatCurrencyFromCents(amountInCents) }] : []),
    ...(isPresent(fields.date) ? [{ label: "Data", value: formatDateBr(String(fields.date)) }] : []),
    ...(isPresent(fields.paymentDate) ? [{ label: "Data", value: formatDateBr(String(fields.paymentDate)) }] : []),
    ...(toolName === "registerDividend" ? [{ label: "Tipo", value: "Dividendo" }] : []),
    ...(toolName === "registerJCP" ? [{ label: "Tipo", value: "JCP" }] : [])
  ];
}

function messageForMissingField(field?: MissingField) {
  if (!field) return "Confirme a operacao.";
  if (field.name === "assetTicker") return "Qual ativo deseja usar?";
  if (field.name === "quantity") return "Qual foi a quantidade?";
  if (field.name === "price") return "Qual foi o preco unitario?";
  if (field.name === "amountInCents") return "Qual foi o valor recebido?";
  if (field.name === "paymentDate" || field.name === "date") return "Qual foi a data?";
  return `Informe ${field.label.toLowerCase()} para continuar.`;
}

function isInvestmentTool(toolName: AiToolName) {
  return [
    "createInvestmentPurchase",
    "createInvestmentSale",
    "registerBonus",
    "registerSplit",
    "registerReverseSplit",
    "registerDividend",
    "registerJCP",
    "markDividendReceived"
  ].includes(toolName);
}

async function resolveTickerFromMessage(message: string) {
  const ticker = extractTicker(message);
  if (ticker) return ticker;
  const normalized = normalizeText(message).trim();
  const assets = await listAssets();
  const selected = assets.find((asset) => normalizeText(asset.ticker) === normalized || normalizeText(asset.name) === normalized || normalized.includes(normalizeText(asset.ticker)));
  return selected?.ticker ?? null;
}

async function resolveCashBoxFromMessage(message: string) {
  const normalized = normalizeText(message).trim();
  const cashBoxes = await listCashBoxes();
  const selected = cashBoxes.find(
    (cashBox) =>
      normalizeText(cashBox.name) === normalized ||
      normalized.includes(normalizeText(cashBox.name)) ||
      normalizeText(cashBox.type).includes(normalized)
  );
  return selected?.id ?? null;
}

async function updateInvestmentCollectingAction(action: AiPendingActionRecord, message: string) {
  const field = action.missingFields[0];
  if (!field) return actionResponse(action, "Confirme a operacao.");
  const timeZone = await resolveCurrentAssistantTimeZone();
  const extractedFields: ExtractedFields = { ...(action.extractedFields as Record<string, unknown>) };

  if (field.name === "assetTicker") {
    const ticker = await resolveTickerFromMessage(message);
    if (!ticker) return actionResponse(action, "Nao encontrei esse ativo. Informe o ticker, por exemplo VGIR11.");
    extractedFields.assetTicker = ticker;
  } else if (field.name === "quantity") {
    const quantity = parseQuantity(message) ?? parseLooseNumber(message);
    if (!quantity || quantity <= 0) return actionResponse(action, "Informe uma quantidade maior que zero.");
    extractedFields.quantity = quantity;
  } else if (field.name === "price") {
    const price = parseInvestmentPrice(message) ?? parseLooseNumber(message);
    if (!price || price <= 0) return actionResponse(action, "Informe um preco unitario maior que zero.");
    extractedFields.price = price;
  } else if (field.name === "amountInCents") {
    const amountInCents = parseMoneyToCents(message);
    if (!amountInCents) return actionResponse(action, "Informe um valor recebido maior que zero.");
    extractedFields.amountInCents = amountInCents;
  } else if (field.name === "date" || field.name === "paymentDate") {
    const date = parseDateInput(message, timeZone);
    if (!date) return actionResponse(action, "Informe uma data valida, por exemplo hoje ou 28/07/2026.");
    extractedFields[field.name] = date;
  }

  const missingFields = getMissingRequiredFields(action.toolName, extractedFields);
  if (missingFields.length === 0) validateToolFieldsForPreview(action.toolName, extractedFields);
  const status = missingFields.length ? "collecting" : "awaiting_confirmation";
  const updated = await updateAiPendingAction(action.id ?? "", { extractedFields, missingFields, status });
  if (!updated) return createErrorResponse("Nao consegui atualizar a acao pendente.");
  const preview = buildPreview(updated, investmentPreviewFields(action.toolName, extractedFields), investmentToolTitle(action.toolName));
  const withPreview = await updateAiPendingAction(action.id ?? "", { preview });
  return actionResponse(withPreview ?? { ...updated, preview }, status === "collecting" ? messageForMissingField(missingFields[0]) : "Confirme esta operacao.");
}

async function executeTool(action: AiPendingActionRecord, messageId?: string) {
  if (!action.id) throw new Error("Pending action without id");
  if (new Date(action.expiresAt).getTime() <= Date.now()) {
    await updateAiPendingAction(action.id, { status: "expired" });
    return createErrorResponse("Esta acao pendente expirou. Envie o pedido novamente.");
  }

  const existing = await findExecutedAiPendingActionByIdempotencyKey(action.idempotencyKey);
  if (existing?.executionResult) {
    return successResponse("Esta operacao ja tinha sido executada. Nao criei duplicidade.", existing, existing.executionResult);
  }

  await updateAiPendingAction(action.id, { status: "confirmed" });
  await appendAiActionAudit({
    sessionId: action.sessionId,
    messageId,
    pendingActionId: action.id,
    actionType: action.actionType,
    toolName: action.toolName,
    sanitizedInput: action.extractedFields,
    status: "confirmed",
    confirmedAt: new Date()
  });

  let result: unknown;
  let route = "";
  const fields = action.extractedFields;

  if (action.toolName === "createContribution") {
    const parsed = contributionSchema.parse({
      date: String(fields.date),
      value: Number(fields.amountInCents) / 100,
      description: typeof fields.description === "string" ? fields.description : undefined
    });
    result = await registerContribution({ date: String(parsed.date), amount: parsed.value, notes: parsed.description });
    route = "/investimentos/aportes";
  } else if (action.toolName === "createMonthlyExpense") {
    const parsed = monthlyExpenseSchema.parse(buildMonthlyExpenseToolPayload(fields, action.idempotencyKey));
    result = await addMonthlyExpense(String(parsed.planId), parsed);
    route = "/planejamento-mensal/gastos";
  } else if (action.toolName === "createIncomeEntry") {
    const parsed = monthlyIncomeEntrySchema.parse(buildMonthlyIncomeEntryToolPayload(fields, action.idempotencyKey));
    result = await addMonthlyIncomeEntry(String(parsed.planId), parsed);
    route = "/planejamento-mensal/gastos";
  } else if (action.toolName === "updateMonthlyIncome") {
    const plan = await getOrCreateMonthlyPlan(Number(fields.year), Number(fields.month));
    const parsed = monthlyPlanSchema.parse({ ...plan, incomeInCents: Number(fields.incomeInCents) });
    result = await saveMonthlyPlan(parsed);
    route = "/planejamento-mensal/orcamento";
  } else if (action.toolName === "createFinancialGoal") {
    const parsed = goalSchema.parse({
      title: String(fields.title),
      type: "wealth",
      target: Number(fields.targetInCents) / 100,
      active: true,
      completed: false
    });
    result = await registerGoal({ title: parsed.title, type: parsed.type, target: parsed.targetValue ?? 0, category: parsed.description });
    route = "/metas";
  } else if (action.toolName === "markExpenseAsCompleted") {
    result = await completeMonthlyExpense(String(fields.expenseId), { completedAt: fields.completedAt ? String(fields.completedAt) : undefined });
    route = "/planejamento-mensal/gastos";
  } else if (action.toolName === "markIncomeEntryAsReceived") {
    result = await completeMonthlyIncomeEntry(String(fields.incomeEntryId), { receivedAt: fields.receivedAt ? String(fields.receivedAt) : undefined });
    route = "/planejamento-mensal/gastos";
  } else if (
    action.toolName === "createInvestmentPurchase" ||
    action.toolName === "createInvestmentSale" ||
    action.toolName === "registerBonus" ||
    action.toolName === "registerSplit" ||
    action.toolName === "registerReverseSplit"
  ) {
    const type =
      action.toolName === "createInvestmentPurchase"
        ? "COMPRA"
        : action.toolName === "createInvestmentSale"
          ? "VENDA"
          : action.toolName === "registerBonus"
            ? "BONIFICACAO"
            : action.toolName === "registerSplit"
              ? "DESDOBRAMENTO"
              : "GRUPAMENTO";
    const parsed = operationSchema.parse({
      assetTicker: String(fields.assetTicker),
      type,
      quantity: Number(fields.quantity),
      price: Number(fields.price ?? 0),
      fees: Number(fields.fees ?? 0),
      totalValue: Number(fields.quantity) * Number(fields.price ?? 0),
      date: String(fields.date),
      notes: typeof fields.notes === "string" ? fields.notes : undefined
    });
    result = await createOperation({ ...parsed, totalValue: parsed.quantity * parsed.price });
    route = "/operacoes";
  } else if (action.toolName === "registerDividend" || action.toolName === "registerJCP") {
    const parsed = dividendSchema.parse({
      assetTicker: String(fields.assetTicker),
      type: action.toolName === "registerJCP" ? "jcp" : "dividendo",
      totalValue: Number(fields.amountInCents) / 100,
      amountPerShare: isPresent(fields.amountPerShare) ? Number(fields.amountPerShare) : undefined,
      quantityEligible: isPresent(fields.quantityEligible) ? Number(fields.quantityEligible) : undefined,
      paymentDate: String(fields.paymentDate),
      receivedAt: fields.receivedAt ? String(fields.receivedAt) : String(fields.paymentDate),
      status: "received",
      source: "manual",
      notes: typeof fields.notes === "string" ? fields.notes : undefined
    });
    result = await registerReceivedDividend({
      assetTicker: String(parsed.assetTicker),
      type: parsed.type,
      totalValue: parsed.totalValue,
      paymentDate: String(parsed.paymentDate),
      amountPerShare: parsed.amountPerShare,
      quantityEligible: parsed.quantityEligible,
      notes: parsed.notes,
      source: parsed.source
    });
    route = "/dividendos";
  } else if (action.toolName === "markDividendReceived") {
    result = await markDividendReceived(String(fields.dividendId), {
      totalValue: isPresent(fields.amountInCents) ? Number(fields.amountInCents) / 100 : undefined,
      paymentDate: fields.paymentDate ? String(fields.paymentDate) : undefined,
      receivedAt: fields.receivedAt ? String(fields.receivedAt) : fields.paymentDate ? String(fields.paymentDate) : undefined,
      notes: typeof fields.notes === "string" ? fields.notes : undefined
    });
    route = "/dividendos";
  } else if (action.toolName === "updateSettingsProfile") {
    const parsed = settingsUpdateSchema.parse(fields);
    result = await updateSettings(parsed);
    route = "/configuracoes";
  } else {
    throw new Error(`Ferramenta nao autorizada: ${action.toolName}`);
  }

  const executed = await updateAiPendingAction(action.id, { status: "executed", executionResult: result });
  await appendAiActionAudit({
    sessionId: action.sessionId,
    messageId,
    pendingActionId: action.id,
    actionType: action.actionType,
    toolName: action.toolName,
    sanitizedInput: action.extractedFields,
    resultSnapshot: result,
    status: "executed",
    executedAt: new Date()
  });

  return successResponse(getAiToolCatalogEntry(action.toolName).successMessage, executed ?? action, result, route);
}

async function discardPendingAction(
  action: AiPendingActionRecord,
  status: "cancelled" | "failed",
  reason: string,
  messageId?: string
) {
  if (!action.id) return;

  await updateAiPendingAction(action.id, { status });
  await appendAiActionAudit({
    sessionId: action.sessionId,
    messageId,
    pendingActionId: action.id,
    actionType: action.actionType,
    toolName: action.toolName,
    sanitizedInput: action.extractedFields,
    status,
    errorCode: reason
  });
  logAssistantDiagnostic("pending-action-discarded", {
    pendingActionId: action.id,
    toolName: action.toolName,
    status,
    reason
  });
}

function extractPendingExpenseIds(action: AiPendingActionRecord) {
  const storedCandidates = Array.isArray(action.extractedFields.candidateExpenses)
    ? action.extractedFields.candidateExpenses
        .filter((candidate): candidate is PendingExpenseCandidate => typeof candidate === "object" && candidate !== null && typeof (candidate as PendingExpenseCandidate).id === "string")
        .map((candidate) => candidate.id)
    : [];

  if (storedCandidates.length > 0) return storedCandidates;

  return Array.isArray(action.extractedFields.candidateExpenseIds)
    ? action.extractedFields.candidateExpenseIds.filter((value): value is string => typeof value === "string" && value.length > 0)
    : [];
}

function extractPendingIncomeIds(action: AiPendingActionRecord) {
  const storedCandidates = Array.isArray(action.extractedFields.candidateIncomeEntries)
    ? action.extractedFields.candidateIncomeEntries
        .filter((candidate): candidate is PendingIncomeCandidate => typeof candidate === "object" && candidate !== null && typeof (candidate as PendingIncomeCandidate).id === "string")
        .map((candidate) => candidate.id)
    : [];

  if (storedCandidates.length > 0) return storedCandidates;

  return Array.isArray(action.extractedFields.candidateIncomeEntryIds)
    ? action.extractedFields.candidateIncomeEntryIds.filter((value): value is string => typeof value === "string" && value.length > 0)
    : [];
}

async function loadPendingExpenseCandidates(action: AiPendingActionRecord) {
  const orderedIds = extractPendingExpenseIds(action);
  if (orderedIds.length === 0) return [];

  const liveExpenses = (await listAllMonthlyExpenses()).filter(
    (expense) => expense.id && orderedIds.includes(expense.id) && expense.status !== "completed" && !expense.recurrenceCancelled
  );
  const categoryNames = await buildExpenseCategoryNameMap(liveExpenses);
  const byId = new Map<string, RankedExpenseCandidate>(
    liveExpenses.map((expense): [string, RankedExpenseCandidate] => [
      expense.id ?? "",
      {
        expense,
        score: 0,
        samePeriod: false,
        directMatch: false,
        matchedTokens: 0,
        categoryName: categoryNames.get(expense.id ?? "") ?? ""
      }
    ])
  );

  return orderedIds.map((id) => byId.get(id)).filter((candidate): candidate is RankedExpenseCandidate => candidate !== undefined);
}

async function loadPendingIncomeCandidates(action: AiPendingActionRecord) {
  const orderedIds = extractPendingIncomeIds(action);
  if (orderedIds.length === 0) return [];

  const liveEntries = (await listAllMonthlyIncomeEntries()).filter(
    (entry) => entry.id && orderedIds.includes(entry.id) && entry.status === "planned" && !entry.recurrenceCancelled
  );
  const byId = new Map<string, RankedIncomeEntryCandidate>(
    liveEntries.map((entry): [string, RankedIncomeEntryCandidate] => [
      entry.id ?? "",
      {
        entry,
        score: 0,
        samePeriod: false,
        directMatch: false,
        matchedTokens: 0
      }
    ])
  );

  return orderedIds.map((id) => byId.get(id)).filter((candidate): candidate is RankedIncomeEntryCandidate => candidate !== undefined);
}

function isExplicitIntentSwitchDuringCollection(message: string) {
  const normalized = normalizeText(message.trim());
  if (!normalized) return false;
  if (shortSelectionReplyPattern.test(normalized)) return false;
  if (explicitReadIntentPattern.test(normalized)) return true;
  if (spendingReadPattern.test(normalized) || availableBudgetReadPattern.test(normalized)) return true;
  return explicitWriteSwitchPattern.test(normalized);
}

function shouldAttemptDeterministicRead(message: string, conversationState?: AssistantConversationState | null) {
  const normalized = normalizeText(message.trim());
  if (!normalized) return false;
  if (followUpReadIntentPattern.test(normalized)) return Boolean(conversationState);
  if (/^se eu\b/.test(normalized)) return true;
  if (summaryReadIntentPattern.test(normalized)) return true;
  if (explicitReadIntentPattern.test(normalized)) return true;
  if (spendingReadPattern.test(normalized) || availableBudgetReadPattern.test(normalized) || incomeReadPattern.test(normalized) || balanceReadPattern.test(normalized)) {
    return true;
  }
  return paymentStatusReadPattern.test(normalized);
}

async function updateCollectingAction(action: AiPendingActionRecord, message: string) {
  if (!action.id) return createErrorResponse("Acao pendente invalida.");
  const timeZone = await resolveCurrentAssistantTimeZone();

  if (isInvestmentTool(action.toolName)) {
    return updateInvestmentCollectingAction(action, message);
  }

  if (action.toolName === "markExpenseAsCompleted" && action.missingFields.some((field) => field.name === "expenseId")) {
    const orderedCandidates = await loadPendingExpenseCandidates(action);
    logAssistantDiagnostic("pending-action-consume-expense", {
      pendingActionId: action.id,
      candidateIds: extractPendingExpenseIds(action),
      candidateCount: orderedCandidates.length
    });
    if (orderedCandidates.length === 0) {
      await discardPendingAction(action, "failed", "expense_candidates_missing");
      return createErrorResponse("Nao encontrei mais esse gasto pendente. Envie o pedido novamente.");
    }

    const selectionIndex = parseSelectionIndex(message, orderedCandidates.length);
    const completedAt =
      parseCompletedAtInput(message, timeZone) ?? (typeof action.extractedFields.completedAt === "string" ? action.extractedFields.completedAt : undefined);
    const selectedByIndex = selectionIndex !== null ? orderedCandidates[selectionIndex] : null;
    if (selectedByIndex) {
      return finalizeExpenseCompletionSelection(action, selectedByIndex, completedAt);
    }

    const allCandidates = await rankExpenseCompletionCandidates(
      message,
      orderedCandidates.map((candidate) => candidate.expense),
      timeZone
    );
    if (allCandidates.length === 0) {
      await discardPendingAction(action, "failed", "expense_candidate_unresolved");
      return createErrorResponse("Nao consegui mais identificar esse gasto pendente. Envie o pedido novamente.");
    }

    const resolved = pickResolvedCandidate(allCandidates);
    if (resolved) {
      return finalizeExpenseCompletionSelection(action, resolved, completedAt);
    }

    return updateExpenseSelectionAction(action, allCandidates, completedAt, "Ainda encontrei mais de um gasto compatível. Qual deles voce pagou?");
  }

  if (action.toolName === "markIncomeEntryAsReceived" && action.missingFields.some((field) => field.name === "incomeEntryId")) {
    const orderedCandidates = await loadPendingIncomeCandidates(action);
    logAssistantDiagnostic("pending-action-consume-income", {
      pendingActionId: action.id,
      candidateIds: extractPendingIncomeIds(action),
      candidateCount: orderedCandidates.length
    });
    if (orderedCandidates.length === 0) {
      await discardPendingAction(action, "failed", "income_candidates_missing");
      return createErrorResponse("Nao encontrei mais essa entrada prevista. Envie o pedido novamente.");
    }

    const selectionIndex = parseSelectionIndex(message, orderedCandidates.length);
    const receivedAt =
      parseCompletedAtInput(message, timeZone) ?? (typeof action.extractedFields.receivedAt === "string" ? action.extractedFields.receivedAt : undefined);
    const selectedByIndex = selectionIndex !== null ? orderedCandidates[selectionIndex] : null;
    if (selectedByIndex) {
      return finalizeIncomeEntrySelection(action, selectedByIndex, receivedAt);
    }

    const allCandidates = rankIncomeEntryCandidates(
      message,
      orderedCandidates.map((candidate) => candidate.entry),
      timeZone
    );
    if (allCandidates.length === 0) {
      await discardPendingAction(action, "failed", "income_candidate_unresolved");
      return createErrorResponse("Nao consegui mais identificar essa entrada pendente. Envie o pedido novamente.");
    }

    const resolved = pickResolvedCandidate(allCandidates);
    if (resolved) {
      return finalizeIncomeEntrySelection(action, resolved, receivedAt);
    }

    return updateIncomeEntrySelectionAction(action, allCandidates, receivedAt, "Ainda encontrei mais de uma entrada prevista compatível. Qual delas voce recebeu?");
  }

  if (action.toolName === "createMonthlyExpense" && action.missingFields.some((field) => field.name === "categoryId")) {
    const planId = String(action.extractedFields.planId ?? "");
    const currentPeriod = nowFields(timeZone);
    const plan = await getOrCreateMonthlyPlan(currentPeriod.year, currentPeriod.month);
    const normalized = normalizeText(message);
    const selected = plan.categories.find((category) => normalizeText(category.name) === normalized || normalized.includes(normalizeText(category.name)));
    if (!selected) return actionResponse(action, "Nao encontrei esse setor. Escolha uma das opcoes exibidas.");
    const extractedFields: ExtractedFields = { ...(action.extractedFields as Record<string, unknown>), planId: planId || plan.id, categoryId: selected.id };
    const refreshed = await refreshExpenseCollectingAction(action, extractedFields, selected.name, timeZone);
    if (!refreshed) return createErrorResponse("Nao consegui atualizar a acao pendente.");
    return actionResponse(refreshed.action, expenseCollectingMessage(refreshed.missingFields));
  }

  if (action.toolName === "createMonthlyExpense" && action.missingFields.some((field) => field.name === "description")) {
    const description = sanitizeExtractedDescription(message);
    if (!description) return actionResponse(action, "Informe uma descricao curta e clara para este gasto.");
    const extractedFields: ExtractedFields = { ...(action.extractedFields as Record<string, unknown>), description };
    const refreshed = await refreshExpenseCollectingAction(action, extractedFields, undefined, timeZone);
    if (!refreshed) return createErrorResponse("Nao consegui atualizar a acao pendente.");
    return actionResponse(refreshed.action, expenseCollectingMessage(refreshed.missingFields));
  }

  if (
    action.toolName === "createMonthlyExpense" &&
    action.missingFields.some((field) => ["investmentDestination", "assetTicker", "cashBoxId", "quantity", "price"].includes(field.name))
  ) {
    const extractedFields: ExtractedFields = { ...(action.extractedFields as Record<string, unknown>) };
    const normalized = normalizeText(message);

    if (action.missingFields.some((field) => field.name === "investmentDestination")) {
      if (/(caixinha|reserva|cash)/.test(normalized)) extractedFields.investmentDestination = "cashbox";
      else if (/(ativo|acao|acao|fii|etf|ticker|compra|carteira)/.test(normalized)) extractedFields.investmentDestination = "asset";
      else return actionResponse(action, "Responda com ativo ou caixinha para eu seguir com o destino correto.");
    }

    if (action.missingFields.some((field) => field.name === "assetTicker") && extractedFields.investmentDestination === "asset") {
      const ticker = await resolveTickerFromMessage(message);
      if (!ticker) return actionResponse(action, "Nao encontrei esse ativo. Informe o ticker, por exemplo VGIR11.");
      extractedFields.assetTicker = ticker;
    }

    if (action.missingFields.some((field) => field.name === "cashBoxId") && extractedFields.investmentDestination === "cashbox") {
      const cashBoxId = await resolveCashBoxFromMessage(message);
      if (!cashBoxId) return actionResponse(action, "Nao encontrei essa caixinha. Informe o nome exato da reserva.");
      extractedFields.cashBoxId = cashBoxId;
    }

    if (action.missingFields.some((field) => field.name === "quantity") && extractedFields.investmentDestination === "asset") {
      const quantity = parseQuantity(message) ?? parseLooseNumber(message);
      if (!quantity || quantity <= 0) return actionResponse(action, "Informe uma quantidade maior que zero.");
      extractedFields.quantity = quantity;
    }

    if (action.missingFields.some((field) => field.name === "price") && extractedFields.investmentDestination === "asset") {
      const price = parseInvestmentPrice(message) ?? parseLooseNumber(message);
      if (!price || price <= 0) return actionResponse(action, "Informe um preco unitario maior que zero.");
      extractedFields.price = price;
    }

    const refreshed = await refreshExpenseCollectingAction(action, extractedFields, undefined, timeZone);
    if (!refreshed) return createErrorResponse("Nao consegui atualizar a acao pendente.");
    return actionResponse(refreshed.action, expenseCollectingMessage(refreshed.missingFields));
  }

  if (action.toolName === "createFinancialGoal" && action.missingFields.some((field) => field.name === "title")) {
    const title = sanitizeExtractedDescription(message);
    if (!title) return actionResponse(action, "Informe um nome curto para esta meta.");
    const extractedFields: ExtractedFields = { ...(action.extractedFields as Record<string, unknown>), title };
    const missingFields = getMissingRequiredFields(action.toolName, extractedFields);
    if (missingFields.length === 0) validateToolFieldsForPreview(action.toolName, extractedFields);
    const status = missingFields.length ? "collecting" : "awaiting_confirmation";
    const updated = await updateAiPendingAction(action.id, { extractedFields, missingFields, status });
    if (!updated) return createErrorResponse("Nao consegui atualizar a acao pendente.");
    const preview = buildPreview(updated, [
      { label: "Meta", value: title },
      { label: "Valor alvo", value: formatCurrencyFromCents(Number(extractedFields.targetInCents)) },
      { label: "Tipo", value: "Patrimonio" }
    ], "Criar meta financeira");
    const withPreview = await updateAiPendingAction(action.id, { preview });
    return actionResponse(withPreview ?? { ...updated, preview }, "Confirme a criacao desta meta financeira.");
  }

  return actionResponse(action, "Ainda preciso de mais informacoes para continuar.");
}

function isCryptoReadMessage(message: string) {
  const normalized = normalizeText(message);
  const priceQuestion = /(quanto|preco|preço|cotacao|cotação|valor|vale|esta|est[aá]|posição|posicao|tenho|carteira)/.test(normalized);
  if (!priceQuestion) return false;

  const hasCryptoSignal = Boolean(findKnownCryptoByQuery(message)) || /\b(cripto|criptomoeda|bitcoin|btc|ethereum|eth|solana|sol)\b/.test(normalized);
  const hasUnknownCryptoSymbol = /\b[A-Z]{2,10}\b/.test(message) && !/\b[A-Z]{4}\d{1,2}F?\b/.test(message);
  return hasCryptoSignal || hasUnknownCryptoSymbol;
}

function isCryptoPortfolioQuestion(message: string) {
  const normalized = normalizeText(message);
  return /(quanto\s+(?:tenho|meus|minha)|carteira\s+de\s+cripto|criptos?\s+(?:valem|vale)|posicao|posição)/.test(normalized);
}

function cryptoAssetMatchesQuestion(asset: Awaited<ReturnType<typeof getPortfolio>>["assets"][number], message: string) {
  const normalized = normalizeText(message);
  return [asset.ticker, asset.name, asset.coingeckoId]
    .filter(Boolean)
    .some((value) => normalized.includes(normalizeText(String(value))));
}

function extractCryptoQuoteQuery(message: string) {
  const known = findKnownCryptoByQuery(message);
  if (known) return known.coingeckoId;

  const explicitSymbol = message.match(/\b([A-Z]{2,10})\b/);
  if (explicitSymbol && !/^[A-Z]{4}\d{1,2}F?$/.test(explicitSymbol[1])) return explicitSymbol[1];

  return message;
}

function buildCryptoQuoteSections(quote: Extract<Awaited<ReturnType<typeof getCryptoMarketQuoteByQuery>>, { status: "resolved" }>["quote"]) {
  return [
    {
      type: "metrics" as const,
      title: "Cotacao",
      metrics: [
        { label: "Preco", value: formatMarketCurrency(quote.price, quote.currency), status: quote.stale ? "warning" as const : "neutral" as const },
        { label: "24h", value: formatSignedPercent(quote.change24h), status: (quote.change24h ?? 0) >= 0 ? "positive" as const : "warning" as const },
        { label: "Atualizado", value: new Date(quote.lastUpdatedAt).toLocaleString("pt-BR"), status: quote.stale ? "warning" as const : "neutral" as const }
      ]
    }
  ];
}

async function buildSingleCryptoReadResponse(message: string) {
  const lookup = await getCryptoMarketQuoteByQuery(extractCryptoQuoteQuery(message));

  if (lookup.status === "not_found") {
    return createStructuredResponse({
      responseType: "error",
      title: "Criptomoeda nao encontrada",
      message: lookup.message,
      suggestions: ["Pergunte: quanto esta o bitcoin?", "Pergunte: preco do ethereum"]
    });
  }

  if (lookup.status === "ambiguous") {
    return createStructuredResponse({
      responseType: "summary",
      title: "Escolha a criptomoeda",
      message: lookup.message,
      sections: [
        {
          type: "list",
          title: "Possibilidades",
          items: lookup.results.slice(0, 5).map((result) => ({
            title: `${result.name} (${result.symbol})`,
            description: result.coingeckoId,
            severity: "info"
          }))
        }
      ],
      suggestions: lookup.results.slice(0, 3).map((result) => `quanto esta ${result.coingeckoId}?`)
    });
  }

  if (lookup.status === "unavailable") {
    return createStructuredResponse({
      responseType: "error",
      title: "Cotacao indisponivel",
      message: `Nao consegui obter uma cotacao real de ${lookup.asset.name} agora. ${lookup.message}`,
      metadata: { provider: "coingecko" }
    });
  }

  const { quote } = lookup;
  const portfolio = await getPortfolio();
  const position = portfolio.assets.find((asset) => cryptoAssetMatchesQuestion(asset, message));
  const quantity = position?.quantity ?? 0;
  const currentValue = quantity > 0 ? quantity * quote.price : null;
  const wantsPosition = isCryptoPortfolioQuestion(message);
  const stalePrefix = quote.stale ? "Ultima cotacao disponivel" : "Cotacao atual";
  const messageText = wantsPosition && position?.hasPosition
    ? `${stalePrefix}: ${quote.name} esta em ${formatMarketCurrency(quote.price, quote.currency)}. Voce possui ${formatQuantity(quantity)} ${quote.symbol}, avaliados em ${formatMarketCurrency(currentValue ?? 0, quote.currency)}.`
    : `${stalePrefix}: ${quote.name} esta em ${formatMarketCurrency(quote.price, quote.currency)}.`;

  return createStructuredResponse({
    responseType: "summary",
    title: `${quote.symbol} ${quote.name}`,
    message: messageText,
    sections: [
      ...buildCryptoQuoteSections(quote),
      ...(wantsPosition
        ? [
            {
              type: "metrics" as const,
              title: "Sua posicao",
              metrics: position?.hasPosition
                ? [
                    { label: "Quantidade", value: formatQuantity(quantity), status: "neutral" as const },
                    { label: "Valor atual", value: formatMarketCurrency(currentValue ?? 0, quote.currency), status: "neutral" as const },
                    { label: "Preco medio", value: formatMarketCurrency(position.averagePrice ?? 0, quote.currency), status: "neutral" as const }
                  ]
                : [{ label: "Posicao", value: "Voce ainda nao possui essa cripto cadastrada na carteira.", status: "warning" as const }]
            }
          ]
        : [])
    ],
    suggestions: ["quanto tenho em bitcoin?", "quanto minha carteira de cripto vale hoje?"],
    metadata: { provider: "coingecko", model: "deterministic", affectedDomains: ["market", "portfolio"] }
  });
}

async function buildCryptoPortfolioReadResponse() {
  const portfolio = await getPortfolio();
  const cryptoPositions = portfolio.assets.filter((asset) => asset.categoryId === "CRIPTO" && (asset.hasPosition || asset.quantity > 0));
  const totalCurrentValue = cryptoPositions.reduce((total, asset) => total + (typeof asset.currentValue === "number" ? asset.currentValue : 0), 0);
  const totalInvested = cryptoPositions.reduce((total, asset) => total + (asset.investedValue ?? 0), 0);
  const profit = totalCurrentValue - totalInvested;

  return createStructuredResponse({
    responseType: "summary",
    title: "Carteira de cripto",
    message:
      cryptoPositions.length > 0
        ? `Sua carteira de cripto vale ${formatMarketCurrency(totalCurrentValue)} hoje, considerando as cotações reais disponíveis.`
        : "Voce ainda nao possui posicoes de cripto cadastradas na carteira.",
    sections: [
      {
        type: "metrics",
        title: "Resumo",
        metrics: [
          { label: "Valor atual", value: formatMarketCurrency(totalCurrentValue), status: totalCurrentValue > 0 ? "neutral" : "warning" },
          { label: "Valor investido", value: formatMarketCurrency(totalInvested), status: "neutral" },
          { label: "Lucro/prejuizo", value: formatMarketCurrency(profit), status: profit >= 0 ? "positive" : "warning" }
        ]
      },
      ...(cryptoPositions.length > 0
        ? [
            {
              type: "list" as const,
              title: "Posicoes",
              items: cryptoPositions.slice(0, 8).map((asset) => ({
                title: `${asset.ticker} - ${formatQuantity(asset.quantity)}`,
                description: `${formatMarketCurrency(asset.currentValue ?? 0)} · preco atual ${asset.currentPrice ? formatMarketCurrency(asset.currentPrice) : "indisponivel"}`,
                severity: asset.priceStatus === "stale" ? "warning" as const : "info" as const
              }))
            }
          ]
        : [])
    ],
    suggestions: ["quanto esta o bitcoin?", "quanto esta o ethereum?", "quanto esta o solana?"],
    metadata: { provider: "market-service", model: "deterministic", affectedDomains: ["portfolio", "market"] }
  });
}

async function handleCryptoReadMessage(message: string) {
  if (!isCryptoReadMessage(message)) return null;
  if (/(carteira\s+de\s+cripto|criptos?\s+(?:valem|vale)|quanto\s+tenho\s+de\s+cripto)/.test(normalizeText(message))) {
    return buildCryptoPortfolioReadResponse();
  }

  return buildSingleCryptoReadResponse(message);
}

export async function handleOperationalChatMessage(input: ToolInput): Promise<PreparedAction | NoAction> {
  const activeAction = await findActiveAiPendingAction(input.sessionId);
  const normalized = normalizeText(input.message);

  if (!activeAction && shortGreetingPattern.test(normalized)) {
    return {
      handled: true,
      response: createStructuredResponse({
        responseType: "text",
        title: "Assistente Financeiro",
        message: "Oi! Posso consultar seu planejamento, resumir gastos e receitas ou preparar uma acao financeira para voce confirmar.",
        suggestions: ["Consultar saldo", "Quanto gastei esse mes?", "Registrar um gasto"]
      }),
      sessionContext: null
    };
  }

  if (!activeAction && confirmationPattern.test(input.message)) {
    return { handled: true, response: createErrorResponse("Nao ha uma acao pendente ativa para confirmar. Envie o pedido novamente."), sessionContext: null };
  }

  if (activeAction && cancelPattern.test(input.message)) {
    if (activeAction.id) await updateAiPendingAction(activeAction.id, { status: "cancelled" });
    await appendAiActionAudit({
      sessionId: input.sessionId,
      messageId: input.messageId,
      pendingActionId: activeAction.id ?? "",
      actionType: activeAction.actionType,
      toolName: activeAction.toolName,
      sanitizedInput: activeAction.extractedFields,
      status: "cancelled"
    });
    return { handled: true, response: createStructuredResponse({ responseType: "text", message: "Operacao cancelada com seguranca." }), sessionContext: null };
  }

  if (activeAction && confirmationPattern.test(input.message) && activeAction.status === "awaiting_confirmation") {
    return { handled: true, response: await executeTool(activeAction, input.messageId), sessionContext: null };
  }

  if (activeAction && confirmationPattern.test(input.message)) {
    return { handled: true, response: actionResponse(activeAction, "Ainda faltam campos obrigatorios antes da confirmacao."), sessionContext: null };
  }

  if (activeAction?.status === "collecting") {
    if (isExplicitIntentSwitchDuringCollection(input.message)) {
      await discardPendingAction(activeAction, "cancelled", "replaced_by_new_intent", input.messageId);
      logAssistantDiagnostic("pending-action-bypassed", {
        pendingActionId: activeAction.id ?? null,
        toolName: activeAction.toolName
      });
    } else {
      return { handled: true, response: await updateCollectingAction(activeAction, input.message), sessionContext: null };
    }
  }

  const timeZone = await resolveCurrentAssistantTimeZone();
  if (shouldAttemptDeterministicRead(input.message, input.conversationState ?? null)) {
    const orchestratedRead = await orchestrateAssistantRead({
      message: input.message,
      timeZone,
      conversationState: input.conversationState ?? null
    });
    if (orchestratedRead) {
      logAssistantDiagnostic("assistant-read-plan", {
        queryKind: orchestratedRead.plan.queryKind,
        topic: orchestratedRead.plan.topic,
        toolCount: orchestratedRead.capabilityNames.length,
        tools: orchestratedRead.capabilityNames,
        period: orchestratedRead.plan.period?.label ?? null,
        entityType: orchestratedRead.plan.marketEntityType ?? orchestratedRead.plan.assetClass ?? orchestratedRead.plan.categoryId ?? null
      });
      return {
        handled: true,
        response: orchestratedRead.response,
        sessionContext: orchestratedRead.conversationState
      };
    }
  }
  const planningReadResponse = await handlePlanningReadMessage(input.message, timeZone);
  if (planningReadResponse) {
    return { handled: true, response: planningReadResponse, sessionContext: null };
  }

  const cryptoReadResponse = await handleCryptoReadMessage(input.message);
  if (cryptoReadResponse) {
    return { handled: true, response: cryptoReadResponse, sessionContext: null };
  }

  if (explicitReadIntentPattern.test(normalized)) return { handled: false };
  if (!writeIntentPattern.test(input.message) && !settingsWriteIntentPattern.test(input.message)) return { handled: false };

  if (activeAction && activeAction.status === "awaiting_confirmation") {
    return {
      handled: true,
      response: actionResponse(
        activeAction,
        "Ja existe uma operacao aguardando confirmacao. Confirme ou cancele essa acao antes de criar outra."
      ),
      sessionContext: null
    };
  }

  let response: AiChatStructuredResponse | null = null;

  if (/(transferir|transferencia|mover).*(carteira|ativo)|(?:preco|preco medio|preço medio|quantidade).*(manual|editar|alterar|atualizar)|(?:editar|alterar|atualizar).*(preco medio|preço medio|quantidade)/.test(normalized)) {
    response = unsupportedInvestmentAction("Essa alteracao ainda nao possui servico seguro no sistema. Para manter os calculos consistentes, use compras, vendas, bonificacoes, desdobramentos ou grupamentos.");
  } else if (/(comprei|compre|compra|comprar)/.test(normalized)) response = await prepareInvestmentOperation(input.sessionId, input.message, "COMPRA");
  else if (/(vendi|venda|vender)/.test(normalized)) response = await prepareInvestmentOperation(input.sessionId, input.message, "VENDA");
  else if (/(bonifica|bonificacao|bonificacao)/.test(normalized)) response = await prepareInvestmentOperation(input.sessionId, input.message, "BONIFICACAO");
  else if (/(desdobramento|split)/.test(normalized)) response = await prepareInvestmentOperation(input.sessionId, input.message, "DESDOBRAMENTO");
  else if (/(grupamento|reverse split)/.test(normalized)) response = await prepareInvestmentOperation(input.sessionId, input.message, "GRUPAMENTO");
  else if (/(jcp|juros sobre capital)/.test(normalized)) response = await prepareDividendIncome(input.sessionId, input.message, "jcp");
  else if (/(rendimento).*(registr|cadast|receb|lanc|lanç|adic)|(?:registr|cadast|receb|lanc|lanç|adic).*(rendimento)/.test(normalized)) response = await prepareDividendIncome(input.sessionId, input.message, "dividendo");
  else if (/(dividendo).*(registr|cadast|receb|lanc|lanç|adic)|(?:registr|cadast|receb|lanc|lanç|adic).*(dividendo)|\brecebi\b.*\b(?:da|de|do)\s+[A-Z]{4}\d{1,2}\b/i.test(input.message)) response = await prepareDividendIncome(input.sessionId, input.message, "dividendo");
  else if (/(aporte|contribuicao|contribuicao|depositei|deposito)/.test(normalized)) response = await prepareContribution(input.sessionId, input.message);
  else if (/(marque|paga|pago|paguei)/.test(normalized)) response = await prepareMarkExpenseCompleted(input.sessionId, input.message);
  else if (/(recebi aquela|recebi aquele|marque.*entrada|entrada.*recebid|recebida)/.test(normalized)) response = await prepareMarkIncomeEntryReceived(input.sessionId, input.message);
  else if (/(recebi|vou receber|receber|entrada|freelance|comissao|bonus|cashback|reembolso|presente|hora extra|renda extra)/.test(normalized)) response = await prepareIncomeEntry(input.sessionId, input.message);
  else if (/(renda mensal|minha renda|salario|salario base)/.test(normalized)) response = await prepareIncome(input.sessionId, input.message);
  else if (/(tema|moeda|configur|perfil|nome)/.test(normalized)) response = await prepareSettingsUpdate(input.sessionId, input.message);
  else if (/(meta|objetivo)/.test(normalized)) response = await prepareGoal(input.sessionId, input.message);
  else if (/(gastei|gasto|despesa|assinatura|gasolina|spotify|mercado|uber)/.test(normalized)) response = await prepareExpense(input.sessionId, input.message);

  return response ? { handled: true, response, sessionContext: null } : { handled: false };
}
