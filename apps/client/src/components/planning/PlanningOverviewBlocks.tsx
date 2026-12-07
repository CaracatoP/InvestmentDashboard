import { BarChart3, CalendarDays, Plus, Target, TrendingUp, WalletCards } from "lucide-react";
import { Link } from "react-router-dom";
import { ProgressBar } from "../ui/ProgressBar";
import { MoneyValue } from "../ui/ValueDisplay";
import type { MonthlyPlanningOverview } from "../../types/management";
import { formatCents, formatPercentage } from "../../utils/formatters";

type PlanningAlert = MonthlyPlanningOverview["alerts"][number];

interface PlanningOverviewBlockProps {
  overview: MonthlyPlanningOverview;
  hasConfiguredIncome: boolean;
}

interface PlanningSmartSummaryProps {
  alerts: PlanningAlert[];
  insights: string[];
  hasConfiguredIncome: boolean;
}

interface PlanningQuickActionsProps {
  onAddExpense: () => void;
  onAddIncomeEntry: () => void;
}

function unavailable(hasConfiguredIncome: boolean, value: string) {
  return hasConfiguredIncome ? value : "Nao disponivel";
}

function clampProgress(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.min(Math.max(value, 0), 100);
}

function PanelRow({ label, value, tone = "text-ink" }: { label: string; value: string; tone?: string }) {
  return (
    <p className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-elevated px-3 py-2 text-sm text-muted">
      <span>{label}</span>
      <span className={`font-medium ${tone}`}>
        <MoneyValue value={value} />
      </span>
    </p>
  );
}

export function MissingIncomeState() {
  return (
    <section className="mb-4 rounded-lg border border-amber/30 bg-amber/10 p-4 shadow-soft">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-amber">Renda mensal ainda nao configurada</h2>
          <p className="mt-1 text-sm text-muted">
            Configure sua renda mensal para calcular saldo, percentual utilizado e valor disponivel para investir.
          </p>
        </div>
        <Link to="/planejamento-mensal/orcamento" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-accent px-4 text-sm font-medium text-accent-ink transition hover:bg-accent/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
          <WalletCards size={16} />
          Configurar renda
        </Link>
      </div>
    </section>
  );
}

export function PlanningPrimarySummary({ overview, hasConfiguredIncome }: PlanningOverviewBlockProps) {
  const { summary } = overview;
  const income = summary.currentTotalIncomeInCents ?? summary.totalIncomeWithDividendsInCents;
  const free = summary.remainingIncomeAfterPlannedInCents;
  const scale = Math.max(income, summary.completedInCents + summary.plannedExpensesInCents, 1);
  const parts = [
    { label: "Já gasto", cents: summary.completedInCents, color: "bg-amber" },
    { label: "Previsto", cents: summary.plannedExpensesInCents, color: "bg-violet" },
    { label: free < 0 ? "Faltando" : "Livre", cents: free, color: free < 0 ? "bg-rose" : "bg-accent" }
  ];

  return (
    <section aria-label="Fluxo do mês" className="mb-4 rounded-xl border border-line bg-panel p-5 shadow-soft sm:p-6">
      <p className="text-sm text-muted">Renda do mês</p>
      <p className="mt-1 text-3xl font-semibold tabular-nums tracking-tight text-ink sm:text-4xl">{formatCents(income)}</p>
      <p className="mt-1 text-sm text-muted">
        {formatCents(summary.baseIncomeInCents ?? summary.incomeInCents)} fixa e {formatCents(summary.completedExtraIncomeInCents ?? 0)} extra recebida
      </p>
      <div className="mt-5 flex h-3 gap-0.5 overflow-hidden rounded-full bg-elevated" aria-hidden="true">
        {parts.map((part) => (part.cents > 0 && hasConfiguredIncome ? <span key={part.label} className={part.color} style={{ width: `${(part.cents / scale) * 100}%` }} /> : null))}
      </div>
      <dl className="mt-4 grid gap-3 sm:grid-cols-3">
        {parts.map((part) => (
          <div key={part.label} className="flex items-baseline justify-between gap-3 sm:block">
            <dt className="flex items-center gap-2 text-sm text-muted"><span className={`h-2 w-2 rounded-full ${part.color}`} aria-hidden="true" />{part.label}</dt>
            <dd className="text-lg font-semibold tabular-nums text-ink sm:mt-1">{unavailable(hasConfiguredIncome, formatCents(Math.abs(part.cents)))}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function PlanningMonthlyProgress({ overview, hasConfiguredIncome }: PlanningOverviewBlockProps) {
  const progress = hasConfiguredIncome ? clampProgress(overview.summary.usedIncomePercent) : 0;

  return (
    <article className="rounded-xl border border-line bg-panel p-4 shadow-soft">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-ink">Progresso do mes</h2>
          <p className="mt-1 text-sm text-muted">
            {hasConfiguredIncome ? `${formatPercentage(overview.summary.usedIncomePercent)} da renda comprometida` : "Configure renda para ativar o progresso"}
          </p>
        </div>
        <CalendarDays size={18} className="text-accent" />
      </div>
      <div className="mt-4">
        <ProgressBar value={progress} tone={overview.summary.usedIncomePercent > 100 ? "amber" : "blue"} />
      </div>
      <div className="mt-4 grid gap-2">
        <PanelRow label="Restante do orcamento" value={unavailable(hasConfiguredIncome, formatCents(overview.summary.remainingBudgetAfterPlannedInCents))} />
        <PanelRow label="Pode gastar por dia" value={unavailable(hasConfiguredIncome, formatCents(overview.summary.canSpendPerDayInCents))} />
        <PanelRow label="Dias restantes" value={`${overview.summary.remainingDays}`} />
      </div>
    </article>
  );
}

export function ContributionGoalSummary({ overview, hasConfiguredIncome }: PlanningOverviewBlockProps) {
  const progress = clampProgress(overview.summary.contributionGoalPercent);

  return (
    <article className="rounded-xl border border-line bg-panel p-4 shadow-soft">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-ink">Meta de aporte</h2>
          <p className="mt-1 text-sm text-muted">{formatPercentage(overview.summary.contributionGoalPercent)} da meta atingida</p>
        </div>
        <Target size={18} className="text-violet" />
      </div>
      <div className="mt-4">
        <ProgressBar value={progress} tone={progress >= 100 ? "green" : "blue"} />
      </div>
      <div className="mt-4 grid gap-2">
        <PanelRow label="Meta" value={formatCents(overview.summary.monthlyContributionGoalInCents)} />
        <PanelRow label="Aportado" value={formatCents(overview.summary.contributedThisMonthInCents)} />
        <PanelRow label="Faltam" value={formatCents(overview.summary.contributionGoalRemainingInCents)} tone={overview.summary.contributionGoalRemainingInCents > 0 ? "text-amber" : "text-accent"} />
        <PanelRow label="Disponivel para investir" value={unavailable(hasConfiguredIncome, formatCents(overview.summary.availableToInvestInCents))} />
      </div>
      <Link to="/investimentos/aportes" className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-line bg-elevated px-3 text-sm text-muted transition hover:border-accent/50 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
        <Target size={16} />
        Ver aportes
      </Link>
    </article>
  );
}

export function PlanningSmartSummary({ alerts, insights, hasConfiguredIncome }: PlanningSmartSummaryProps) {
  const messages = [
    ...(hasConfiguredIncome ? alerts.map((alert) => alert.message) : []),
    ...(hasConfiguredIncome ? insights : [])
  ].slice(0, 3);

  return (
    <article className="mb-4 rounded-xl border border-line bg-panel p-4 shadow-soft">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-ink">Resumo inteligente</h2>
          <p className="mt-1 text-sm text-muted">Principais sinais do mes, sem repetir cards detalhados.</p>
        </div>
        <BarChart3 size={18} className="text-aqua" />
      </div>
      <div className="mt-4 grid gap-2">
        {messages.length > 0 ? messages.map((message) => (
          <p key={message} className="rounded-lg bg-elevated px-3 py-2 text-sm text-muted">{message}</p>
        )) : (
          <p className="rounded-lg bg-elevated px-3 py-3 text-sm text-muted">
            Lance gastos, configure renda e defina metas para gerar analises automaticas.
          </p>
        )}
      </div>
      <Link to="/planejamento-mensal/analises" className="mt-4 inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-line bg-elevated px-3 text-sm text-muted transition hover:border-accent/50 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
        <BarChart3 size={16} />
        Ver todas as analises
      </Link>
    </article>
  );
}

export function PlanningQuickActions({ onAddExpense, onAddIncomeEntry }: PlanningQuickActionsProps) {
  return (
    <div className="mb-4 flex flex-col gap-2 sm:flex-row">
      <button type="button" onClick={onAddExpense} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-accent px-4 text-sm font-medium text-accent-ink hover:bg-accent/90">
        <Plus size={16} />
        Adicionar gasto
      </button>
      <button type="button" onClick={onAddIncomeEntry} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line bg-panel px-4 text-sm font-medium text-ink hover:bg-elevated">
        <Plus size={16} />
        Nova entrada
      </button>
    </div>
  );
}

export function PlanningInvestmentSummary({ overview }: Pick<PlanningOverviewBlockProps, "overview">) {
  return (
    <article className="mb-4 rounded-xl border border-line bg-panel p-4 shadow-soft">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-ink">Investimentos</h2>
          <p className="mt-1 text-sm text-muted">Resumo integrado da carteira para este mes.</p>
        </div>
        <TrendingUp size={18} className="text-accent" />
      </div>
      <div className="mt-4 grid gap-2 md:grid-cols-2 xl:grid-cols-5">
        <PanelRow label="Patrimonio" value={formatCents(overview.investmentSummary.totalWealthInCents)} />
        <PanelRow label="Rentabilidade" value={formatPercentage(overview.investmentSummary.profitabilityPercent)} />
        <PanelRow label="Aportes no mes" value={formatCents(overview.investmentSummary.contributionsThisMonthInCents)} />
        <PanelRow label="Dividendos no mes" value={formatCents(overview.investmentSummary.dividendsThisMonthInCents)} />
        <PanelRow label="Dividend Yield mensal" value={formatPercentage(overview.investmentSummary.monthlyDividendYieldPercent)} />
      </div>
      <Link to="/investimentos" className="mt-4 inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-line bg-elevated px-3 text-sm text-muted transition hover:border-accent/50 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
        <TrendingUp size={16} />
        Ver investimentos
      </Link>
    </article>
  );
}

export function PlanningOverviewSkeleton() {
  return (
    <div className="grid gap-4">
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="h-28 animate-pulse rounded-xl border border-line bg-panel shadow-soft" />
        ))}
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="h-72 animate-pulse rounded-xl border border-line bg-panel shadow-soft" />
        <div className="h-72 animate-pulse rounded-xl border border-line bg-panel shadow-soft" />
      </div>
      <div className="h-40 animate-pulse rounded-xl border border-line bg-panel shadow-soft" />
    </div>
  );
}
