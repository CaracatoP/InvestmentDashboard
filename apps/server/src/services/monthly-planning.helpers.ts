import type {
ContributionRecord,
DividendRecord,MonthlyExpenseIntegrationRecord,
MonthlyExpenseRecord,MonthlyExpenseStatus,MonthlyFinancialGoalRecord,
MonthlyIncomeEntryRecord,
MonthlyIncomeEntryStatus,
MonthlyPlanCategoryRecord,
MonthlyPlanRecord
} from "../types/investment";
import { badRequest } from "../utils/http-error";
import { DEFAULT_APP_TIME_ZONE,formatTimeZoneTimestamp,parseTimeZoneLocalDateTime } from "../utils/timezone";

export type MonthlyPlanCategoryInput = Omit<MonthlyPlanCategoryRecord, "id"> & { id?: string };
export type MonthlyFinancialGoalInput = Omit<MonthlyFinancialGoalRecord, "id"> & { id?: string };
export type MonthlyPlanInput = Omit<MonthlyPlanRecord, "categories" | "goals"> & { categories: MonthlyPlanCategoryInput[]; goals?: MonthlyFinancialGoalInput[] };
export type MonthlyPlanPatchInput = Partial<Omit<MonthlyPlanRecord, "categories" | "goals">> & { categories?: MonthlyPlanCategoryInput[]; goals?: MonthlyFinancialGoalInput[] };
export type MonthlyExpenseInput = Omit<MonthlyExpenseRecord, "id" | "status" | "expenseType" | "recurring"> &
  Partial<Pick<MonthlyExpenseRecord, "status" | "expenseType" | "recurring">>;
export type MonthlyExpenseCreateInput = Omit<MonthlyExpenseInput, "planId">;
export type MonthlyExpensePatchInput = Partial<MonthlyExpenseInput>;
export type MonthlyExpenseCompletionInput = Pick<MonthlyExpenseRecord, "completedAt">;
export type MonthlyIncomeEntryInput = Omit<MonthlyIncomeEntryRecord, "id" | "status" | "incomeType" | "recurring"> &
  Partial<Pick<MonthlyIncomeEntryRecord, "status" | "incomeType" | "recurring">>;
export type MonthlyIncomeEntryCreateInput = Omit<MonthlyIncomeEntryInput, "planId">;
export type MonthlyIncomeEntryPatchInput = Partial<MonthlyIncomeEntryInput>;
export type MonthlyIncomeEntryCompletionInput = Pick<MonthlyIncomeEntryRecord, "receivedAt">;
export type NormalizeExpenseOptions = { allowFutureCompletion?: boolean; defaultCompletedAt?: string | null };
export type NormalizeIncomeEntryOptions = { allowFutureReceived?: boolean; defaultReceivedAt?: string | null };
export type ExpenseIntegrationInput = NonNullable<MonthlyExpenseRecord["integration"]>;

export interface MonthlyExpenseCompletionResult {
  expense: MonthlyExpenseRecord;
  overview: MonthlyPlanningOverview;
  summary: {
    completedExpensesInCents: number;
    plannedExpensesInCents: number;
    balanceInCents: number;
  };
  alreadyCompleted: boolean;
  message: string;
}

export interface MonthlyIncomeEntryCompletionResult {
  incomeEntry: MonthlyIncomeEntryRecord;
  overview: MonthlyPlanningOverview;
  summary: {
    receivedExtraIncomeInCents: number;
    plannedExtraIncomeInCents: number;
    currentBalanceInCents: number;
    projectedBalanceInCents: number;
  };
  alreadyReceived: boolean;
  message: string;
}

export interface MonthlyCategorySummary extends MonthlyPlanCategoryRecord {
  limitInCents: number;
  completedInCents: number;
  plannedInCents: number;
  remainingInCents: number;
  remainingAfterPlannedInCents: number;
  usedPercent: number;
  state: "ok" | "attention" | "near-limit" | "over-limit";
  stateLabel: string;
  plannedPercentOfIncome: number | null;
}

export type BudgetDistributionStatus = "within-limit" | "fully-distributed" | "over-limit" | "income-required";

export interface BudgetDistributionSummary {
  distributedPercentage: number | null;
  availablePercentage: number | null;
  excessPercentage: number;
  distributedAmountInCents: number;
  availableAmountInCents: number;
  excessAmountInCents: number;
  hasConfiguredIncome: boolean;
  hasFixedBudgetWithoutIncome: boolean;
  status: BudgetDistributionStatus;
  statusLabel: string;
}

export interface MonthlyPlanningOverview {
  plan: MonthlyPlanRecord;
  categories: MonthlyCategorySummary[];
  expenses: MonthlyExpenseRecord[];
  incomeEntries: MonthlyIncomeEntryRecord[];
  summary: {
    incomeInCents: number;
    baseIncomeInCents: number;
    completedExtraIncomeInCents: number;
    plannedExtraIncomeInCents: number;
    dividendIncomeInCents: number;
    currentTotalIncomeInCents: number;
    projectedTotalIncomeInCents: number;
    totalPlannedInCents: number;
    completedInCents: number;
    plannedExpensesInCents: number;
    remainingIncomeInCents: number;
    remainingIncomeAfterPlannedInCents: number;
    remainingBudgetInCents: number;
    remainingBudgetAfterPlannedInCents: number;
    usedIncomePercent: number;
    allocatedPercentage: number | null;
    unallocatedPercentage: number | null;
    percentageOverage: number;
    allocationStatus: BudgetDistributionStatus;
    allocationStatusLabel: string;
    allocationRequiresIncome: boolean;
    allocatedAmountInCents: number;
    unallocatedAmountInCents: number;
    allocationOverageAmountInCents: number;
    totalIncomeWithDividendsInCents: number;
    availableToInvestInCents: number;
    monthlyContributionGoalInCents: number;
    contributedThisMonthInCents: number;
    contributionGoalPercent: number;
    contributionGoalRemainingInCents: number;
    completedConsumptionInCents: number;
    completedInvestmentsInCents: number;
    plannedConsumptionInCents: number;
    plannedInvestmentsInCents: number;
    canSpendPerDayInCents: number;
    remainingDays: number;
  };
  warnings: string[];
  alerts: Array<{ id: string; type: "success" | "warning" | "danger" | "info"; message: string }>;
  insights: string[];
  comparisons: Array<{ label: string; currentInCents: number; previousInCents: number; variationPercent: number; valueType?: "money" | "percent" }>;
  paymentMethodStats: Array<{ paymentMethod: string; amountInCents: number; count: number }>;
  incomeCategoryStats: Array<{ category: string; amountInCents: number; plannedInCents: number; receivedCount: number; plannedCount: number }>;
  calendarDays: Array<{ date: string; events: Array<{ id: string; type: string; label: string; amountInCents: number; status?: string }> }>;
  categoryEvolution: Array<{
    categoryId: string;
    monthly: Array<{ month: string; amountInCents: number }>;
    annual: Array<{ year: string; amountInCents: number }>;
  }>;
  investmentSummary: {
    totalWealthInCents: number;
    profitabilityPercent: number;
    monthlyDividendYieldPercent: number;
    contributionsThisMonthInCents: number;
    assetContributionsThisMonthInCents: number;
    cashBoxContributionsThisMonthInCents: number;
    dividendsThisMonthInCents: number;
    plannedSimulationAmountInCents: number;
    simulatedContributionTotalInCents: number;
    simulatedContributionGoalPercent: number;
  };
}

export const defaultCategories: Array<Omit<MonthlyPlanCategoryRecord, "percentage" | "fixedAmountInCents" | "budgetType"> & { percentage: number }> = [
  { id: "moradia", name: "Moradia", icon: "home", color: "#38bdf8", percentage: 0 },
  { id: "alimentacao", name: "Alimentacao", icon: "utensils", color: "#22c55e", percentage: 0 },
  { id: "transporte", name: "Transporte", icon: "car", color: "#3b82f6", percentage: 0 },
  { id: "lazer", name: "Lazer", icon: "smile", color: "#f59e0b", percentage: 0 },
  { id: "investimentos", name: "Investimentos", icon: "trending-up", color: "#a78bfa", percentage: 0 },
  { id: "saude", name: "Saude", icon: "heart", color: "#fb7185", percentage: 0 },
  { id: "assinaturas", name: "Assinaturas", icon: "repeat", color: "#14b8a6", percentage: 0 },
  { id: "educacao", name: "Educacao", icon: "book-open", color: "#60a5fa", percentage: 0 },
  { id: "outros", name: "Outros", icon: "tag", color: "#8b9491", percentage: 0 }
];

export const paymentMethodLabels: Record<string, string> = {
  pix: "Pix",
  debito: "Debito",
  "débito": "Debito",
  credito: "Credito",
  "crédito": "Credito",
  dinheiro: "Dinheiro",
  conta: "Conta bancaria",
  "conta bancaria": "Conta bancaria",
  "conta bancária": "Conta bancaria"
};

export const monthlyExpenseCompletionLocks = new Map<string, Promise<MonthlyExpenseCompletionResult>>();
export const monthlyIncomeEntryCompletionLocks = new Map<string, Promise<MonthlyIncomeEntryCompletionResult>>();
export const monthlyIncomeEntryMutationLocks = new Map<string, Promise<MonthlyIncomeEntryRecord>>();
export const integratedExpenseMutationLocks = new Map<string, Promise<MonthlyExpenseRecord>>();

export function getLocalTimestampWithOffset(date = new Date(), timeZone = DEFAULT_APP_TIME_ZONE) {
  return formatTimeZoneTimestamp(date, timeZone);
}

export function parseLocalExpenseDate(date: string, time: string, timeZone = DEFAULT_APP_TIME_ZONE) {
  return parseTimeZoneLocalDateTime(date, time, timeZone);
}

export function pad(value: number) {
  return String(value).padStart(2, "0");
}

export function dateKey(date: string | Date) {
  if (typeof date === "string") return date.slice(0, 10);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function monthKey(year: number, month: number) {
  return `${year}-${pad(month)}`;
}

export function monthKeyFromDate(date: string | Date) {
  return dateKey(date).slice(0, 7);
}

export function isDateInMonth(date: string | Date, year: number, month: number) {
  return monthKeyFromDate(date) === monthKey(year, month);
}

export function daysInMonth(year: number, month: number) {
  return new Date(year, month, 0).getDate();
}

export function clampDay(year: number, month: number, day: number) {
  return Math.min(Math.max(day, 1), daysInMonth(year, month));
}

export function buildDate(year: number, month: number, day: number) {
  return `${year}-${pad(month)}-${pad(clampDay(year, month, day))}`;
}

export function shiftMonth(year: number, month: number, delta: number) {
  const date = new Date(year, month - 1 + delta, 1);
  return { year: date.getFullYear(), month: date.getMonth() + 1 };
}

export function monthDistance(fromDate: string, year: number, month: number) {
  const [fromYear, fromMonth] = fromDate.split("-").map(Number);
  return (year - fromYear) * 12 + (month - fromMonth);
}

export function normalizePaymentMethod(paymentMethod?: string | null) {
  const value = paymentMethod?.trim();
  if (!value) return "Nao informado";
  const key = value.toLowerCase();
  return paymentMethodLabels[key] ?? value;
}

export function trimNullable(value?: string | null) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export function normalizeText(value: string) {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function isInvestmentCategoryRecord(category?: Pick<MonthlyPlanCategoryRecord, "id" | "name"> | null) {
  if (!category) return false;
  return category.id === "investimentos" || normalizeText(category.name) === "investimentos";
}

export function toMoneyValue(amountInCents: number) {
  return Math.round(amountInCents) / 100;
}

export function expenseReferenceDate(expense: Pick<MonthlyExpenseRecord, "date" | "completedAt">) {
  return trimNullable(expense.completedAt)?.slice(0, 10) ?? expense.date;
}

export function clearLinkedEntityFromIntegration(integration?: MonthlyExpenseIntegrationRecord | null): MonthlyExpenseIntegrationRecord | null {
  if (!integration) return null;

  return {
    ...integration,
    linkedEntityType: null,
    linkedEntityId: null
  };
}

export function isIntegratedInvestmentExpense(expense?: MonthlyExpenseRecord | null) {
  return expense?.allocationKind === "investment_contribution" || expense?.allocationKind === "cash_box_contribution";
}

export function isFutureExpense(date: string, time: string, now = new Date()) {
  return parseLocalExpenseDate(date, time).getTime() > now.getTime();
}

export function normalizeTimestampWithOffset(timestamp: string) {
  const value = new Date(timestamp);
  if (Number.isNaN(value.getTime())) throw badRequest("Invalid completedAt timestamp");
  return getLocalTimestampWithOffset(value);
}

export function occurrenceTimestamp(date: string, time: string) {
  return getLocalTimestampWithOffset(parseLocalExpenseDate(date, time));
}

export function resolveCompletedAt(
  date: string,
  time: string,
  status: MonthlyExpenseStatus,
  requestedCompletedAt: string | null | undefined,
  existing?: MonthlyExpenseRecord | null,
  options: NormalizeExpenseOptions = {}
) {
  if (status !== "completed") return null;
  if (requestedCompletedAt) return normalizeTimestampWithOffset(requestedCompletedAt);
  if (existing?.status === "completed") return existing.completedAt ?? null;
  return options.defaultCompletedAt ?? occurrenceTimestamp(date, time);
}

export function determineExpenseStatus(
  date: string,
  time: string,
  requestedStatus?: MonthlyExpenseStatus,
  now = new Date(),
  options: { allowFutureCompletion?: boolean; completedAt?: string | null; wasCompleted?: boolean } = {}
): MonthlyExpenseStatus {
  if (requestedStatus === "completed" && (options.allowFutureCompletion || options.wasCompleted || Boolean(options.completedAt))) return "completed";
  if (isFutureExpense(date, time, now)) return "planned";
  return requestedStatus ?? "completed";
}

export function isFutureIncomeEntry(date: string, time: string, now = new Date()) {
  return parseLocalExpenseDate(date, time).getTime() > now.getTime();
}

export function resolveReceivedAt(
  date: string,
  time: string,
  status: MonthlyIncomeEntryStatus,
  requestedReceivedAt: string | null | undefined,
  existing?: MonthlyIncomeEntryRecord | null,
  options: NormalizeIncomeEntryOptions = {}
) {
  if (status !== "received") return null;
  if (requestedReceivedAt) return normalizeTimestampWithOffset(requestedReceivedAt);
  if (existing?.status === "received") return existing.receivedAt ?? null;
  return options.defaultReceivedAt ?? occurrenceTimestamp(date, time);
}

export function determineIncomeEntryStatus(
  date: string,
  time: string,
  requestedStatus?: MonthlyIncomeEntryStatus,
  now = new Date(),
  options: { allowFutureReceived?: boolean; receivedAt?: string | null; wasReceived?: boolean } = {}
): MonthlyIncomeEntryStatus {
  if (requestedStatus === "cancelled") return "cancelled";
  if (requestedStatus === "received" && (options.allowFutureReceived || options.wasReceived || Boolean(options.receivedAt))) return "received";
  if (isFutureIncomeEntry(date, time, now)) return "planned";
  return requestedStatus ?? "received";
}

export function calculateCategoryLimit(category: Pick<MonthlyPlanCategoryRecord, "budgetType" | "percentage" | "fixedAmountInCents">, incomeInCents: number) {
  if (category.budgetType === "percentage") {
    return Math.round(incomeInCents * (category.percentage / 100));
  }

  return category.fixedAmountInCents ?? 0;
}

export function roundPercentage(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function getBudgetDistributionStatus(distributedPercentage: number | null): Pick<BudgetDistributionSummary, "status" | "statusLabel"> {
  if (distributedPercentage === null) return { status: "income-required", statusLabel: "Renda nao configurada" };
  if (distributedPercentage > 100) return { status: "over-limit", statusLabel: "Acima do limite" };
  if (distributedPercentage === 100) return { status: "fully-distributed", statusLabel: "Totalmente distribuido" };
  return { status: "within-limit", statusLabel: "Dentro do limite" };
}

export function calculateBudgetDistribution(input: {
  incomeInCents: number;
  sectors: Array<Pick<MonthlyPlanCategoryRecord, "budgetType" | "percentage" | "fixedAmountInCents">>;
}): BudgetDistributionSummary {
  const incomeInCents = Math.max(Math.round(input.incomeInCents), 0);
  const hasConfiguredIncome = incomeInCents > 0;
  const hasFixedBudget = input.sectors.some((sector) => sector.budgetType === "fixed" && (sector.fixedAmountInCents ?? 0) > 0);
  const hasFixedBudgetWithoutIncome = hasFixedBudget && !hasConfiguredIncome;
  const directPercentage = sum(input.sectors.filter((sector) => sector.budgetType === "percentage").map((sector) => sector.percentage ?? 0));
  const fixedAmountInCents = sum(input.sectors.filter((sector) => sector.budgetType === "fixed").map((sector) => sector.fixedAmountInCents ?? 0));
  const percentageAmountInCents = sum(input.sectors.filter((sector) => sector.budgetType === "percentage").map((sector) => calculateCategoryLimit(sector, incomeInCents)));
  const distributedAmountInCents = percentageAmountInCents + fixedAmountInCents;

  if (hasFixedBudgetWithoutIncome) {
    return {
      distributedPercentage: null,
      availablePercentage: null,
      excessPercentage: 0,
      distributedAmountInCents,
      availableAmountInCents: 0,
      excessAmountInCents: 0,
      hasConfiguredIncome,
      hasFixedBudgetWithoutIncome,
      ...getBudgetDistributionStatus(null)
    };
  }

  const fixedEquivalentPercentage = hasConfiguredIncome ? (fixedAmountInCents / incomeInCents) * 100 : 0;
  const distributedPercentage = roundPercentage(directPercentage + fixedEquivalentPercentage);
  const availablePercentage = roundPercentage(Math.max(100 - distributedPercentage, 0));
  const excessPercentage = roundPercentage(Math.max(distributedPercentage - 100, 0));
  const availableAmountInCents = hasConfiguredIncome ? Math.max(incomeInCents - distributedAmountInCents, 0) : 0;
  const excessAmountInCents = hasConfiguredIncome ? Math.max(distributedAmountInCents - incomeInCents, 0) : 0;

  return {
    distributedPercentage,
    availablePercentage,
    excessPercentage,
    distributedAmountInCents,
    availableAmountInCents,
    excessAmountInCents,
    hasConfiguredIncome,
    hasFixedBudgetWithoutIncome,
    ...getBudgetDistributionStatus(distributedPercentage)
  };
}

export function sum(values: number[]) {
  return values.reduce((total, value) => total + value, 0);
}

export function percentage(part: number, total: number) {
  return total > 0 ? (part / total) * 100 : 0;
}

export function getCategoryState(usedPercent: number): MonthlyCategorySummary["state"] {
  if (usedPercent > 100) return "over-limit";
  if (usedPercent >= 90) return "near-limit";
  if (usedPercent >= 75) return "attention";
  return "ok";
}

export function getCategoryStateLabel(state: MonthlyCategorySummary["state"]) {
  if (state === "over-limit") return "Limite ultrapassado";
  if (state === "near-limit") return "Proximo do limite";
  if (state === "attention") return "Atencao ao consumo";
  return "Dentro do planejado";
}

export function toCents(value: number) {
  return Math.round(value * 100);
}

export function contributionAmount(contribution: ContributionRecord) {
  return contribution.value;
}

export function dividendAmount(dividend: DividendRecord) {
  return dividend.netAmount ?? dividend.totalValue;
}

export function isReceivedDividend(dividend: DividendRecord) {
  return (dividend.status ?? "received") === "received";
}

export function isCompletedAssetContributionExpense(expense: MonthlyExpenseRecord, year: number, month: number) {
  return expense.status === "completed" && expense.allocationKind === "investment_contribution" && isDateInMonth(expenseReferenceDate(expense), year, month);
}

export function isCompletedCashBoxContributionExpense(expense: MonthlyExpenseRecord, year: number, month: number) {
  return expense.status === "completed" && expense.allocationKind === "cash_box_contribution" && isDateInMonth(expenseReferenceDate(expense), year, month);
}

