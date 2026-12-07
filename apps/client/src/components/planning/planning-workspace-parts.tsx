import type { PlanningView } from "./PlanningWorkspace";
import { AlertTriangle,Bell,CalendarDays,CheckCircle2,Loader2,MoreHorizontal } from "lucide-react";
import { Link } from "react-router-dom";
import { MoneyValue } from "../ui/ValueDisplay";
import type {
MonthlyBudgetType,
MonthlyExpenseInvestmentDestination,
MonthlyExpenseRecord,
MonthlyExpenseStatus,
MonthlyFinancialGoalRecord,
MonthlyIncomeEntryRecord,
MonthlyIncomeEntryStatus,
MonthlyPlanCategoryRecord,
MonthlyPlanningOverview,MonthlyRecurrenceFrequency
} from "../../types/management";
import { formatCents,formatPercentage } from "../../utils/formatters";
import {
canMarkExpenseAsPaid,
formatCompletedAt,type ExpenseDueState,
type ExpenseStatusFilter
} from "./planning-expense-utils";

export type CategoryForm = {
  id?: string;
  name: string;
  icon: string;
  color: string;
  budgetType: MonthlyBudgetType;
  percentage: string;
  fixedAmount: string;
};

export type ExpenseForm = {
  description: string;
  amount: string;
  categoryId: string;
  date: string;
  time: string;
  note: string;
  paymentMethod: string;
  expenseType: "single" | "recurring";
  recurring: boolean;
  recurrenceFrequency: MonthlyRecurrenceFrequency;
  recurrenceInterval: number;
  recurrenceDayOfMonth: number;
  recurrenceStartDate: string;
  recurrenceEndDate: string;
  editScope: "single" | "series";
  status: MonthlyExpenseStatus;
  useCurrentMoment: boolean;
  investmentDestination: MonthlyExpenseInvestmentDestination | "";
  assetId: string;
  assetSearch: string;
  quantity: string;
  price: string;
  fees: string;
  cashBoxId: string;
  idempotencyKey: string;
};

export type GoalForm = {
  id?: string;
  name: string;
  target: string;
  saved: string;
  monthlyContribution: string;
  linkedSource: MonthlyFinancialGoalRecord["linkedSource"];
  linkedSourceId: string;
  active: boolean;
};

export type ExpenseCompletionForm = {
  useCurrentMoment: boolean;
  completedDate: string;
  completedTime: string;
};

export type IncomeEntryForm = {
  description: string;
  amount: string;
  category: string;
  date: string;
  time: string;
  note: string;
  incomeType: "single" | "recurring";
  recurring: boolean;
  recurrenceFrequency: MonthlyRecurrenceFrequency;
  recurrenceInterval: number;
  recurrenceDayOfMonth: number;
  recurrenceStartDate: string;
  recurrenceEndDate: string;
  editScope: "single" | "series";
  status: MonthlyIncomeEntryStatus;
  useCurrentMoment: boolean;
  idempotencyKey: string;
};

export type IncomeEntryCompletionForm = {
  useCurrentMoment: boolean;
  receivedDate: string;
  receivedTime: string;
};

export type CalendarEvent = MonthlyPlanningOverview["calendarDays"][number]["events"][number];

export const categoryIcons = [
  { value: "home", label: "ðŸ  Moradia" },
  { value: "utensils", label: "ðŸ½ï¸ Alimentacao" },
  { value: "car", label: "ðŸš— Transporte" },
  { value: "smile", label: "ðŸŽ® Lazer" },
  { value: "trending-up", label: "ðŸ“ˆ Investimentos" },
  { value: "heart", label: "â¤ï¸ Saude" },
  { value: "repeat", label: "ðŸ” Assinaturas" },
  { value: "book-open", label: "ðŸ“š Educacao" },
  { value: "tag", label: "ðŸ·ï¸ Outros" }
];

export const categoryColors = ["#22c55e", "#38bdf8", "#a78bfa", "#f59e0b", "#fb7185", "#14b8a6", "#3b82f6", "#8b9491"];

export const statusLabels: Record<MonthlyExpenseStatus, string> = {
  completed: "Pago",
  planned: "Previsto"
};

export const incomeStatusLabels: Record<MonthlyIncomeEntryStatus, string> = {
  received: "Recebido",
  planned: "Previsto",
  cancelled: "Cancelado"
};

export const incomeCategoryOptions = [
  "Salario extra",
  "Freelance",
  "Comissao",
  "Bonus",
  "Hora extra",
  "Venda",
  "Reembolso",
  "Cashback",
  "Presente",
  "Rendimentos",
  "Outros"
];

export const expenseStatusFilters: Array<{ value: ExpenseStatusFilter; label: string }> = [
  { value: "all", label: "Todos" },
  { value: "pending", label: "Pendentes" },
  { value: "paid", label: "Pagos" },
  { value: "future", label: "Futuros" }
];

export const recurrenceFrequencyLabels: Record<MonthlyRecurrenceFrequency, string> = {
  weekly: "Semanal",
  biweekly: "Quinzenal",
  monthly: "Mensal",
  annual: "Anual",
  custom: "Personalizado"
};

export const comparisonRangeOptions = [
  { value: 1, label: "Ultimo mes" },
  { value: 3, label: "Ultimos 3 meses" },
  { value: 6, label: "Ultimos 6 meses" },
  { value: 12, label: "Ultimo ano" }
];

export const paymentMethodLabels: Record<string, string> = {
  pix: "Pix",
  debito: "Debito",
  "dÃ©bito": "Debito",
  credito: "Credito",
  "crÃ©dito": "Credito",
  dinheiro: "Dinheiro",
  conta: "Conta bancaria",
  "conta bancaria": "Conta bancaria",
  "conta bancÃ¡ria": "Conta bancaria"
};

export const alertToneClass = {
  success: "border-accent/30 bg-accent/10 text-accent",
  warning: "border-amber/30 bg-amber/10 text-amber",
  danger: "border-rose/30 bg-rose/10 text-rose",
  info: "border-aqua/30 bg-aqua/10 text-aqua"
};

export const eventToneClass: Record<string, string> = {
  salary: "bg-accent/15 text-accent",
  income: "bg-accent/15 text-accent",
  "recurring-income": "bg-accent/15 text-accent",
  dividend: "bg-aqua/15 text-aqua",
  contribution: "bg-violet/15 text-violet",
  "investment-contribution": "bg-violet/15 text-violet",
  "cashbox-contribution": "bg-aqua/15 text-aqua",
  "recurring-expense": "bg-amber/15 text-amber",
  expense: "bg-rose/15 text-rose"
};

export const eventTypeLabels: Record<string, string> = {
  salary: "Salario",
  income: "Entrada",
  "recurring-income": "Entrada recorrente",
  dividend: "Dividendo",
  contribution: "Aporte",
  "investment-contribution": "Aporte em ativo",
  "cashbox-contribution": "Caixinha",
  "recurring-expense": "Recorrente",
  expense: "Gasto"
};

export const planningPageHeaders: Record<PlanningView, { title: string; description: string }> = {
  overview: {
    title: "Organizacao financeira do mes",
    description: "Uma visao limpa do mes, com resumo, alertas, insights e atalhos para as areas detalhadas."
  },
  budget: {
    title: "Orcamento mensal",
    description: "Configure renda, setores, porcentagens, valores fixos e copie o planejamento anterior."
  },
  expenses: {
    title: "Movimentacoes do mes",
    description: "Cadastre, filtre e acompanhe entradas, gastos realizados, previstos e recorrentes."
  },
  calendar: {
    title: "Calendario financeiro",
    description: "Veja salario, gastos, recorrencias, aportes e dividendos distribuidos no mes."
  },
  goals: {
    title: "Objetivos financeiros",
    description: "Crie metas, acompanhe progresso e vincule objetivos a investimentos ou caixinhas."
  },
  analytics: {
    title: "Analises do planejamento",
    description: "Compare meses, entenda formas de pagamento e abra dashboards detalhados por setor."
  }
};

export function pad(value: number) {
  return String(value).padStart(2, "0");
}

export function getLocalDateTimeFields(date = new Date()) {
  const offsetMinutes = -date.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const absoluteOffset = Math.abs(offsetMinutes);
  const offsetHours = Math.floor(absoluteOffset / 60);
  const offsetRemainder = absoluteOffset % 60;

  return {
    date: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    time: `${pad(date.getHours())}:${pad(date.getMinutes())}`,
    timestamp: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}${sign}${pad(offsetHours)}:${pad(offsetRemainder)}`
  };
}

export function parseLocalDateTime(date: string, time: string) {
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  return new Date(year, month - 1, day, hour, minute, 0, 0);
}

export function isFutureExpense(date: string, time: string) {
  return parseLocalDateTime(date, time).getTime() > Date.now();
}

export function formatLocalDate(date: string) {
  const [year, month, day] = date.split("-");
  return `${day}/${month}/${year}`;
}

export function formatMonthLabel(year: number, month: number) {
  const label = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" }).format(new Date(year, month - 1, 1));
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function shiftMonth(year: number, month: number, delta: number) {
  const date = new Date(year, month - 1 + delta, 1);
  return { year: date.getFullYear(), month: date.getMonth() + 1 };
}

export function daysInMonth(year: number, month: number) {
  return new Date(year, month, 0).getDate();
}

export function formatMoneyInput(valueInCents: number) {
  return (valueInCents / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatOptionalMoneyInput(valueInCents?: number | null) {
  return valueInCents && valueInCents > 0 ? formatMoneyInput(valueInCents) : "";
}

export function createExpenseIdempotencyKey() {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `expense-${Date.now()}`;
}

export function createIncomeEntryIdempotencyKey() {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `income-${Date.now()}`;
}

export function normalizeCategoryName(value?: string) {
  return value
    ?.trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") ?? "";
}

export function isInvestmentCategory(category?: Pick<MonthlyPlanCategoryRecord, "id" | "name"> | null) {
  if (!category) return false;
  return category.id === "investimentos" || normalizeCategoryName(category.name) === "investimentos";
}

export function formatNumberInput(value?: number | null, decimals = 2) {
  if (!Number.isFinite(value)) return "";
  return Number(value).toFixed(decimals);
}

export function iconLabel(icon: string) {
  return categoryIcons.find((item) => item.value === icon)?.label.split(" ")[0] ?? "ðŸ·ï¸";
}

export function slugify(value: string) {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

export function categoryFormFromRecord(category?: MonthlyPlanCategoryRecord): CategoryForm {
  return {
    id: category?.id,
    name: category?.name ?? "",
    icon: category?.icon ?? "tag",
    color: category?.color ?? "#22c55e",
    budgetType: category?.budgetType ?? "percentage",
    percentage: category?.percentage ? String(category.percentage) : "",
    fixedAmount: formatOptionalMoneyInput(category?.fixedAmountInCents)
  };
}

export function expenseFormFromRecord(expense?: MonthlyExpenseRecord, categoryId = ""): ExpenseForm {
  const now = getLocalDateTimeFields();
  const dayOfMonth = expense?.recurrenceDayOfMonth ?? Number((expense?.date ?? now.date).slice(8, 10));
  const integration = expense?.integration;
  return {
    description: expense?.description ?? "",
    amount: expense ? formatMoneyInput(expense.amountInCents ?? 0) : "",
    categoryId: expense?.categoryId ?? categoryId,
    date: expense?.date ?? now.date,
    time: expense?.time ?? now.time,
    note: expense?.note ?? "",
    paymentMethod: expense?.paymentMethod ?? "",
    expenseType: expense?.expenseType ?? "single",
    recurring: expense?.recurring ?? false,
    recurrenceFrequency: expense?.recurrenceFrequency ?? "monthly",
    recurrenceInterval: expense?.recurrenceInterval ?? 1,
    recurrenceDayOfMonth: dayOfMonth,
    recurrenceStartDate: expense?.recurrenceStartDate ?? expense?.date ?? now.date,
    recurrenceEndDate: expense?.recurrenceEndDate ?? "",
    editScope: "single",
    status: expense?.status ?? "completed",
    useCurrentMoment: !expense,
    investmentDestination: integration?.destination ?? "",
    assetId: integration?.assetId ?? "",
    assetSearch: integration?.assetTicker ?? "",
    quantity: formatNumberInput(integration?.quantity, 8),
    price: formatNumberInput(integration?.price, 2),
    fees: expense ? formatNumberInput(integration?.fees ?? 0, 2) : "",
    cashBoxId: integration?.cashBoxId ?? "",
    idempotencyKey: integration?.idempotencyKey ?? createExpenseIdempotencyKey()
  };
}

export function incomeEntryFormFromRecord(entry?: MonthlyIncomeEntryRecord): IncomeEntryForm {
  const now = getLocalDateTimeFields();
  const dayOfMonth = entry?.recurrenceDayOfMonth ?? Number((entry?.date ?? now.date).slice(8, 10));
  return {
    description: entry?.description ?? "",
    amount: entry ? formatMoneyInput(entry.amountInCents ?? 0) : "",
    category: entry?.category ?? incomeCategoryOptions[0],
    date: entry?.date ?? now.date,
    time: entry?.time ?? now.time,
    note: entry?.note ?? "",
    incomeType: entry?.incomeType ?? "single",
    recurring: entry?.recurring ?? false,
    recurrenceFrequency: entry?.recurrenceFrequency ?? "monthly",
    recurrenceInterval: entry?.recurrenceInterval ?? 1,
    recurrenceDayOfMonth: dayOfMonth,
    recurrenceStartDate: entry?.recurrenceStartDate ?? entry?.date ?? now.date,
    recurrenceEndDate: entry?.recurrenceEndDate ?? "",
    editScope: "single",
    status: entry?.status ?? "received",
    useCurrentMoment: !entry,
    idempotencyKey: entry?.idempotencyKey ?? createIncomeEntryIdempotencyKey()
  };
}

export function goalFormFromRecord(goal?: MonthlyFinancialGoalRecord): GoalForm {
  return {
    id: goal?.id,
    name: goal?.name ?? "",
    target: formatOptionalMoneyInput(goal?.targetInCents),
    saved: formatOptionalMoneyInput(goal?.savedInCents),
    monthlyContribution: formatOptionalMoneyInput(goal?.monthlyContributionInCents),
    linkedSource: goal?.linkedSource ?? "manual",
    linkedSourceId: goal?.linkedSourceId ?? "",
    active: goal?.active ?? true
  };
}

export function expenseCompletionFormFromRecord() {
  const now = getLocalDateTimeFields();
  return {
    useCurrentMoment: true,
    completedDate: now.date,
    completedTime: now.time
  };
}

export function incomeEntryCompletionFormFromRecord() {
  const now = getLocalDateTimeFields();
  return {
    useCurrentMoment: true,
    receivedDate: now.date,
    receivedTime: now.time
  };
}

export function stateTone(state: string) {
  if (state === "over-limit") return "text-rose";
  if (state === "near-limit") return "text-amber";
  if (state === "attention") return "text-aqua";
  return "text-accent";
}

export function allocationTone(status: MonthlyPlanningOverview["summary"]["allocationStatus"]) {
  if (status === "over-limit") return "text-rose";
  if (status === "income-required") return "text-amber";
  if (status === "fully-distributed") return "text-accent";
  return "text-aqua";
}

export function formatOptionalPercentage(value: number | null) {
  return value === null ? "Nao disponivel" : formatPercentage(value);
}

export function formatIncomePercentage(value: number | null) {
  return value === null ? "Cadastre renda" : formatPercentage(value);
}

export function budgetDistributionBalanceText(summary: MonthlyPlanningOverview["summary"]) {
  if (summary.allocationRequiresIncome) return "Ainda disponivel: Nao disponivel";
  if (summary.percentageOverage > 0) return `Excesso: ${formatPercentage(summary.percentageOverage)}`;
  return `Ainda disponivel: ${formatOptionalPercentage(summary.unallocatedPercentage)}`;
}

export function budgetDistributionAmountText(summary: MonthlyPlanningOverview["summary"]) {
  if (summary.allocationRequiresIncome) return "Cadastre a renda mensal para calcular os percentuais dos setores fixos.";
  if (summary.percentageOverage > 0) return `Excesso em valor: ${formatCents(summary.allocationOverageAmountInCents)}`;
  return `Valor ainda disponivel: ${formatCents(summary.unallocatedAmountInCents)}`;
}

export function centsToChartValue(valueInCents: number) {
  return Math.round(valueInCents) / 100;
}

export function formatComparisonValue(value: number, valueType?: "money" | "percent") {
  return valueType === "percent" ? formatPercentage(value) : formatCents(value);
}

export function variationTone(value: number) {
  if (value < 0) return "text-accent";
  if (value > 0) return "text-rose";
  return "text-muted";
}

export function normalizePaymentMethodLabel(paymentMethod?: string | null) {
  const value = paymentMethod?.trim();
  if (!value) return "Nao informado";
  return paymentMethodLabels[value.toLowerCase()] ?? value;
}

export function expenseStatusToneClass(state: ExpenseDueState["key"]) {
  if (state === "paid") return "border-accent/30 bg-accent/10 text-accent";
  if (state === "overdue") return "border-rose/30 bg-rose/10 text-rose";
  if (state === "today") return "border-amber/30 bg-amber/10 text-amber";
  if (state === "soon") return "border-aqua/30 bg-aqua/10 text-aqua";
  return "border-line bg-elevated text-muted";
}

export function expenseStatusLabel(expense: MonthlyExpenseRecord, dueState: ExpenseDueState) {
  return expense.status === "completed" ? "Pago" : dueState.label;
}

export function expenseStatusIcon(state: ExpenseDueState["key"]) {
  if (state === "paid") return <CheckCircle2 size={14} strokeWidth={2.25} />;
  if (state === "overdue") return <AlertTriangle size={14} strokeWidth={2.25} />;
  if (state === "today") return <Bell size={14} strokeWidth={2.25} />;
  return <CalendarDays size={14} strokeWidth={2.25} />;
}

export type ExpenseStatusBadgeProps = {
  expense: MonthlyExpenseRecord;
  dueState: ExpenseDueState;
};

export function ExpenseStatusBadge({ expense, dueState }: ExpenseStatusBadgeProps) {
  const statusLabel = expenseStatusLabel(expense, dueState);

  return (
    <span className={`inline-grid h-9 w-[12.5rem] max-w-full grid-cols-[0.875rem_minmax(0,1fr)] items-center gap-2 rounded-full border px-3 text-xs font-medium leading-none ${expenseStatusToneClass(dueState.key)}`}>
      <span className="flex h-3.5 w-3.5 items-center justify-center">
        {expenseStatusIcon(dueState.key)}
      </span>
      <span className="truncate text-left">{statusLabel}</span>
    </span>
  );
}

export function expenseMetaLabel(expense: MonthlyExpenseRecord, categoryName: string) {
  const items = [categoryName];
  if (expense.paymentMethod) items.push(normalizePaymentMethodLabel(expense.paymentMethod));
  items.push(expense.recurring ? `Recorrente ${recurrenceFrequencyLabels[expense.recurrenceFrequency ?? "monthly"].toLowerCase()}` : "Unico");
  return items.join(" / ");
}

export function expenseIntegrationLabel(expense: MonthlyExpenseRecord) {
  if (expense.allocationKind === "investment_contribution") {
    const assetTicker = expense.integration?.assetTicker?.trim();
    return assetTicker ? `Compra vinculada em ${assetTicker}` : "Compra vinculada";
  }

  if (expense.allocationKind === "cash_box_contribution") {
    return "Movimentacao vinculada em caixinha";
  }

  return "";
}

export function expenseIntegrationRoute(expense: MonthlyExpenseRecord) {
  if (!expense.integration?.linkedEntityId) return "";
  if (expense.allocationKind === "investment_contribution") return "/operacoes";
  if (expense.allocationKind === "cash_box_contribution") return "/caixinhas";
  return "";
}

export type ExpenseListItemProps = {
  expense: MonthlyExpenseRecord;
  categoryName: string;
  dueState: ExpenseDueState;
  isCompleting: boolean;
  onComplete: (expense: MonthlyExpenseRecord) => void;
  onEdit: (expense: MonthlyExpenseRecord) => void;
  onDelete: (expense: MonthlyExpenseRecord) => void;
  onDeleteSeries: (expense: MonthlyExpenseRecord) => void;
};

export function ExpenseListItem({
  expense,
  categoryName,
  dueState,
  isCompleting,
  onComplete,
  onEdit,
  onDelete,
  onDeleteSeries
}: ExpenseListItemProps) {
  const integrationLabel = expenseIntegrationLabel(expense);
  const integrationRoute = expenseIntegrationRoute(expense);

  return (
    <article className="rounded-xl border border-line bg-elevated/60 p-3 shadow-soft sm:p-4">
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-[minmax(0,2.45fr)_minmax(10rem,0.9fr)_minmax(12.5rem,1fr)_minmax(8.5rem,0.75fr)_minmax(12rem,1fr)]">
        <div className="min-w-0 md:col-span-2 xl:col-span-1">
          <div className="flex items-start justify-between gap-3 md:block">
            <div className="min-w-0">
              <p title={expense.description} className="truncate text-base font-semibold text-ink">{expense.description}</p>
              <p className="mt-1 text-sm text-muted">{expenseMetaLabel(expense, categoryName)}</p>
            </div>
            <div className="text-right md:hidden">
              <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted">Valor</p>
              <div className="mt-1 font-semibold text-ink">
                <MoneyValue value={formatCents(expense.amountInCents)} size="card" />
              </div>
            </div>
          </div>
          {expense.note ? <p title={expense.note} className="mt-2 truncate text-sm text-muted">{expense.note}</p> : null}
          {integrationLabel ? (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
              <span className="rounded-full border border-line bg-panel px-2.5 py-1">{integrationLabel}</span>
              {integrationRoute ? <Link to={integrationRoute} className="text-accent transition hover:text-accent/80">Abrir destino</Link> : null}
            </div>
          ) : null}
        </div>

        <div className="grid gap-1 text-sm">
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted xl:hidden">Vencimento</p>
          <p className="font-medium text-ink">{formatLocalDate(expense.date)}</p>
          <p className="text-xs text-muted">as {expense.time}</p>
        </div>

        <div className="grid gap-2 text-sm xl:justify-items-center">
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted xl:hidden">Status</p>
          <ExpenseStatusBadge expense={expense} dueState={dueState} />
          {expense.status === "completed" && expense.completedAt ? <p className="text-xs text-muted xl:w-[12.5rem] xl:text-center">{formatCompletedAt(expense.completedAt)}</p> : null}
        </div>

        <div className="hidden gap-1 text-sm md:grid xl:text-right">
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted xl:hidden">Valor</p>
          <div className="font-semibold text-ink">
            <MoneyValue value={formatCents(expense.amountInCents)} size="table" />
          </div>
        </div>

        <div className="flex flex-col gap-2 xl:items-end">
          <p className="hidden text-[11px] font-medium uppercase tracking-[0.14em] text-muted md:block xl:hidden">Acoes</p>
          {canMarkExpenseAsPaid(expense) ? (
            <button
              type="button"
              onClick={() => onComplete(expense)}
              disabled={isCompleting}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-accent px-3 text-sm font-medium text-accent-ink transition hover:bg-accent/90 disabled:cursor-not-allowed disabled:opacity-60 xl:min-w-[11rem]"
            >
              {isCompleting ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
              Marcar como pago
            </button>
          ) : (
            <div className="inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-accent/30 bg-accent/10 px-3 text-sm font-medium text-accent xl:min-w-[11rem]">
              Pago
            </div>
          )}
          <details className="relative w-full xl:w-auto">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-center rounded-lg border border-line bg-panel px-3 text-sm text-muted transition hover:border-accent/40 hover:text-ink">
              <MoreHorizontal size={16} />
              <span className="sr-only">Mais acoes</span>
            </summary>
            <div className="absolute right-0 top-[calc(100%+0.5rem)] z-10 flex w-48 flex-col rounded-lg border border-line bg-panel p-2 shadow-soft">
              <button type="button" onClick={() => onEdit(expense)} className="rounded-lg px-3 py-2 text-left text-sm text-muted transition hover:bg-elevated hover:text-ink">Editar</button>
              <button type="button" onClick={() => onDelete(expense)} className="rounded-lg px-3 py-2 text-left text-sm text-muted transition hover:bg-elevated hover:text-rose">Excluir</button>
              {expense.recurring ? <button type="button" onClick={() => onDeleteSeries(expense)} className="rounded-lg px-3 py-2 text-left text-sm text-muted transition hover:bg-elevated hover:text-rose">Excluir serie</button> : null}
            </div>
          </details>
        </div>
      </div>
    </article>
  );
}

export function canMarkIncomeEntryAsReceived(entry: MonthlyIncomeEntryRecord) {
  return entry.status === "planned" && Boolean(entry.id);
}

export function incomeEntryStatusToneClass(status: MonthlyIncomeEntryStatus) {
  if (status === "received") return "border-accent/30 bg-accent/10 text-accent";
  if (status === "cancelled") return "border-rose/30 bg-rose/10 text-rose";
  return "border-aqua/30 bg-aqua/10 text-aqua";
}

export function incomeEntryStatusIcon(status: MonthlyIncomeEntryStatus) {
  if (status === "received") return <CheckCircle2 size={14} strokeWidth={2.25} />;
  if (status === "cancelled") return <AlertTriangle size={14} strokeWidth={2.25} />;
  return <CalendarDays size={14} strokeWidth={2.25} />;
}

export function incomeEntryMetaLabel(entry: MonthlyIncomeEntryRecord) {
  const items = [entry.category || "Entrada"];
  items.push(entry.recurring ? `Recorrente ${recurrenceFrequencyLabels[entry.recurrenceFrequency ?? "monthly"].toLowerCase()}` : "Unica");
  return items.join(" / ");
}

export type IncomeEntryListItemProps = {
  entry: MonthlyIncomeEntryRecord;
  isReceiving: boolean;
  onReceive: (entry: MonthlyIncomeEntryRecord) => void;
  onEdit: (entry: MonthlyIncomeEntryRecord) => void;
  onDelete: (entry: MonthlyIncomeEntryRecord) => void;
  onDeleteSeries: (entry: MonthlyIncomeEntryRecord) => void;
};

export function IncomeEntryListItem({
  entry,
  isReceiving,
  onReceive,
  onEdit,
  onDelete,
  onDeleteSeries
}: IncomeEntryListItemProps) {
  return (
    <article className="rounded-xl border border-line bg-elevated/60 p-3 shadow-soft sm:p-4">
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-[minmax(0,2.45fr)_minmax(10rem,0.9fr)_minmax(12.5rem,1fr)_minmax(8.5rem,0.75fr)_minmax(12rem,1fr)]">
        <div className="min-w-0 md:col-span-2 xl:col-span-1">
          <div className="flex items-start justify-between gap-3 md:block">
            <div className="min-w-0">
              <p title={entry.description} className="truncate text-base font-semibold text-ink">{entry.description}</p>
              <p className="mt-1 text-sm text-muted">{incomeEntryMetaLabel(entry)}</p>
            </div>
            <div className="text-right md:hidden">
              <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted">Valor</p>
              <div className="mt-1 font-semibold text-accent">
                <MoneyValue value={formatCents(entry.amountInCents)} size="card" />
              </div>
            </div>
          </div>
          {entry.note ? <p title={entry.note} className="mt-2 truncate text-sm text-muted">{entry.note}</p> : null}
        </div>

        <div className="grid gap-1 text-sm">
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted xl:hidden">Data</p>
          <p className="font-medium text-ink">{formatLocalDate(entry.date)}</p>
          <p className="text-xs text-muted">as {entry.time}</p>
        </div>

        <div className="grid gap-2 text-sm xl:justify-items-center">
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted xl:hidden">Status</p>
          <span className={`inline-grid h-9 w-[12.5rem] max-w-full grid-cols-[0.875rem_minmax(0,1fr)] items-center gap-2 rounded-full border px-3 text-xs font-medium leading-none ${incomeEntryStatusToneClass(entry.status)}`}>
            <span className="flex h-3.5 w-3.5 items-center justify-center">{incomeEntryStatusIcon(entry.status)}</span>
            <span className="truncate text-left">{incomeStatusLabels[entry.status]}</span>
          </span>
          {entry.status === "received" && entry.receivedAt ? <p className="text-xs text-muted xl:w-[12.5rem] xl:text-center">Recebido em {formatCompletedAt(entry.receivedAt).replace("Pago em ", "")}</p> : null}
        </div>

        <div className="hidden gap-1 text-sm md:grid xl:text-right">
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted xl:hidden">Valor</p>
          <div className="font-semibold text-accent">
            <MoneyValue value={formatCents(entry.amountInCents)} size="table" />
          </div>
        </div>

        <div className="flex flex-col gap-2 xl:items-end">
          <p className="hidden text-[11px] font-medium uppercase tracking-[0.14em] text-muted md:block xl:hidden">Acoes</p>
          {canMarkIncomeEntryAsReceived(entry) ? (
            <button
              type="button"
              onClick={() => onReceive(entry)}
              disabled={isReceiving}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-accent px-3 text-sm font-medium text-accent-ink transition hover:bg-accent/90 disabled:cursor-not-allowed disabled:opacity-60 xl:min-w-[11rem]"
            >
              {isReceiving ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
              Marcar recebida
            </button>
          ) : (
            <div className="inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-accent/30 bg-accent/10 px-3 text-sm font-medium text-accent xl:min-w-[11rem]">
              {incomeStatusLabels[entry.status]}
            </div>
          )}
          <details className="relative w-full xl:w-auto">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-center rounded-lg border border-line bg-panel px-3 text-sm text-muted transition hover:border-accent/40 hover:text-ink">
              <MoreHorizontal size={16} />
              <span className="sr-only">Mais acoes</span>
            </summary>
            <div className="absolute right-0 top-[calc(100%+0.5rem)] z-10 flex w-48 flex-col rounded-lg border border-line bg-panel p-2 shadow-soft">
              <button type="button" onClick={() => onEdit(entry)} className="rounded-lg px-3 py-2 text-left text-sm text-muted transition hover:bg-elevated hover:text-ink">Editar</button>
              <button type="button" onClick={() => onDelete(entry)} className="rounded-lg px-3 py-2 text-left text-sm text-muted transition hover:bg-elevated hover:text-rose">Excluir</button>
              {entry.recurring ? <button type="button" onClick={() => onDeleteSeries(entry)} className="rounded-lg px-3 py-2 text-left text-sm text-muted transition hover:bg-elevated hover:text-rose">Excluir serie</button> : null}
            </div>
          </details>
        </div>
      </div>
    </article>
  );
}

