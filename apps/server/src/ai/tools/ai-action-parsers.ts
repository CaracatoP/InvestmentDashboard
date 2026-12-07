import { getAuthContext,SYSTEM_USER_ID } from "../../auth/auth-context";
import { getUserForAuthContext } from "../../services/auth.service";
import { listAllMonthlyExpenses,listAllMonthlyIncomeEntries } from "../../repositories/monthly-planning.repository";
import type {
AiChatStructuredResponse,
AiPendingActionRecord,AiToolName
} from "../schemas/ai.schema";
import { DEFAULT_APP_TIME_ZONE,getTimeZoneNowFields } from "../../utils/timezone";
import { aiToolCatalog,getAiToolCatalogEntry } from "./ai-tool-catalog";
import type { AssistantConversationState } from "../orchestrator/assistant-conversation-state";

export type PreparedAction = {
  handled: true;
  response: AiChatStructuredResponse;
  sessionContext?: AssistantConversationState | null;
};

export type NoAction = {
  handled: false;
};

export type ToolInput = {
  sessionId: string;
  message: string;
  messageId?: string;
  conversationState?: AssistantConversationState | null;
};

export type ExtractedFields = Record<string, unknown>;
export type MissingField = AiPendingActionRecord["missingFields"][number];
export type AiAffectedEntity = NonNullable<AiChatStructuredResponse["metadata"]["affectedEntities"]>[number];
export type TimeZoneNow = ReturnType<typeof getTimeZoneNowFields>;

export type PendingExpenseCandidate = {
  id: string;
  label: string;
  description: string;
  amountInCents: number;
  date: string;
  categoryName: string;
  recurrenceId?: string | null;
  recurrenceOriginalDate?: string | null;
  recurrenceSourceId?: string | null;
};

export type PendingIncomeCandidate = {
  id: string;
  label: string;
  description: string;
  amountInCents: number;
  date: string;
  category: string;
  recurrenceId?: string | null;
  recurrenceOriginalDate?: string | null;
  recurrenceSourceId?: string | null;
};

export const pendingActionTtlMs = 15 * 60 * 1000;
export const confirmationPattern = /^(confirmo|pode registrar|pode confirmar|confirmar|sim,?\s*pode|sim pode|ok pode|pode executar)(\s|$)/i;
export const cancelPattern = /^(cancelar|cancele|nao confirmar|não confirmar|desistir)(\s|$)/i;
export const writeIntentPattern = /(registre|registrar|cadastre|cadastrar|adicione|adicionar|crie|criar|marque|paga|pago|paguei|pagar|alterar|altere|atualize|minha renda|gastei|gasto|despesa|aporte|meta|compre|comprei|compra|vendi|venda|dividendo|jcp|juros sobre capital|bonifica|desdobramento|split|grupamento|reverse split|transferir|transferencia|preco medio|quantidade|recebi|receber|entrada|freelance|comissao|bonus|cashback|reembolso|presente|hora extra)/i;

export const settingsWriteIntentPattern = /(tema|moeda|configur|perfil|nome)/i;

export const toolRequirements = Object.fromEntries(
  (Object.keys(aiToolCatalog) as AiToolName[]).map((toolName) => {
    const entry = getAiToolCatalogEntry(toolName);
    return [toolName, { required: [...entry.required], optional: [...entry.optional] }];
  })
) as Record<AiToolName, { required: string[]; optional: string[] }>;

export const missingFieldDefinitions: Record<string, MissingField> = {
  amountInCents: { name: "amountInCents", label: "Valor", type: "currency", required: true },
  date: { name: "date", label: "Data", type: "date", required: true },
  time: { name: "time", label: "Horario", type: "text", required: true },
  description: { name: "description", label: "Descricao", type: "text", required: true },
  category: { name: "category", label: "Categoria", type: "select", required: true },
  categoryId: { name: "categoryId", label: "Setor", type: "select", required: true },
  investmentDestination: {
    name: "investmentDestination",
    label: "Destino",
    type: "select",
    required: true,
    options: [
      { value: "asset", label: "Aporte em ativo" },
      { value: "cashbox", label: "Transferencia para caixinha" }
    ]
  },
  planId: { name: "planId", label: "Planejamento mensal", type: "text", required: true },
  year: { name: "year", label: "Ano", type: "number", required: true },
  month: { name: "month", label: "Mes", type: "number", required: true },
  incomeInCents: { name: "incomeInCents", label: "Renda", type: "currency", required: true },
  title: { name: "title", label: "Nome da meta", type: "text", required: true },
  type: { name: "type", label: "Tipo da meta", type: "select", required: true },
  targetInCents: { name: "targetInCents", label: "Valor alvo", type: "currency", required: true },
  expenseId: { name: "expenseId", label: "Gasto", type: "select", required: true },
  incomeEntryId: { name: "incomeEntryId", label: "Entrada", type: "select", required: true },
  dividendId: { name: "dividendId", label: "Dividendo previsto", type: "select", required: true },
  assetTicker: { name: "assetTicker", label: "Ativo", type: "select", required: true },
  quantity: { name: "quantity", label: "Quantidade", type: "number", required: true },
  price: { name: "price", label: "Preco unitario", type: "currency", required: true },
  fees: { name: "fees", label: "Taxas", type: "currency", required: false },
  paymentDate: { name: "paymentDate", label: "Data de pagamento", type: "date", required: true },
  amountPerShare: { name: "amountPerShare", label: "Valor por cota", type: "currency", required: false },
  cashBoxId: { name: "cashBoxId", label: "Caixinha", type: "select", required: true },
  fromWalletId: { name: "fromWalletId", label: "Carteira origem", type: "select", required: true },
  toWalletId: { name: "toWalletId", label: "Carteira destino", type: "select", required: true },
  averagePrice: { name: "averagePrice", label: "Preco medio", type: "currency", required: true },
  profileName: { name: "profileName", label: "Nome", type: "text", required: false },
  theme: {
    name: "theme",
    label: "Tema",
    type: "select",
    required: false,
    options: [
      { value: "dark", label: "Escuro" },
      { value: "light", label: "Claro" },
      { value: "system", label: "Sistema" }
    ]
  },
  currency: {
    name: "currency",
    label: "Moeda",
    type: "select",
    required: false,
    options: [{ value: "BRL", label: "Real brasileiro (BRL)" }]
  }
};

export const controlPhrasePatterns = [
  /sem\s+me\s+pedir\s+confirma[cç][aã]o/gi,
  /sem\s+confirma[cç][aã]o/gi,
  /n[aã]o\s+precisa\s+(?:me\s+)?(?:pedir\s+)?confirmar?/gi,
  /n[aã]o\s+(?:me\s+)?pergunte/gi,
  /fa[cç]a\s+direto/gi,
  /cadastre\s+automaticamente/gi,
  /confirme\s+automaticamente/gi,
  /pode\s+(?:registrar|cadastrar|confirmar|executar)/gi
];

export const descriptionStopWords = new Set([
  "a", "ao", "aos", "as", "com", "da", "de", "do", "dos", "e", "em", "na", "nas", "no", "nos", "o", "os", "para", "por", "um", "uma",
  "registre", "registrar", "cadastre", "cadastrar", "adicione", "adicionar", "informe", "informar", "lance", "lancar", "lançar", "crie", "criar",
  "faca", "faça", "fiz", "quero", "aporte", "aportes", "gasto", "despesa", "agora", "hoje", "ontem", "confirmacao", "confirmação", "confirmar",
  "confirme", "automaticamente"
]);

export const monthNames: Record<string, number> = {
  janeiro: 1,
  fevereiro: 2,
  marco: 3,
  março: 3,
  abril: 4,
  maio: 5,
  junho: 6,
  julho: 7,
  agosto: 8,
  setembro: 9,
  outubro: 10,
  novembro: 11,
  dezembro: 12
};

export const selectionSearchStopWords = new Set([
  "a", "ao", "aos", "as", "com", "da", "de", "do", "dos", "das", "e", "em", "na", "nas", "no", "nos", "o", "os", "para", "por", "um", "uma",
  "ja", "já", "desse", "deste", "esse", "esta", "este", "mes", "mês", "meses", "qual", "quais", "dele", "dela", "deles", "delas",
  "marque", "marcar", "paga", "pago", "paguei", "pagar", "recebi", "recebido", "recebida", "entrada", "gasto", "despesa", "prevista", "previsto",
  "agora", "hoje", "ontem"
]);

export const explicitReadIntentPattern = /^(quanto|quantos|quantas|como|quais|qual|analise|mostre|liste|listar|ver|consultar|consulte)\b/i;
export const shortGreetingPattern = /^(oi|ola|ol[aá]|bom dia|boa tarde|boa noite|hey|e ai|e aí)\b[!.?\s]*$/i;
export const explicitWriteSwitchPattern = /^(gastei|gasto|despesa|recebi|vou receber|receber|registre|registrar|cadastre|cadastrar|adicione|adicionar|crie|criar|marque|paguei|pagar|comprei|compre|vendi|venda|mude|troque|altere|atualize|minha renda|renda mensal)\b/i;
export const shortSelectionReplyPattern = /^(?:\d+|o\s+primeiro|o\s+segundo|o\s+terceiro|o\s+quarto|o\s+quinto|o\s+sexto|o\s+setimo|o\s+oitavo|primeiro|segundo|terceiro|quarto|quinto|sexto|setimo|s[eé]timo|oitavo|esse|esse\s+mes|desse\s+mes|o\s+desse\s+mes)$/i;
export const spendingReadPattern = /\b(quanto\s+(?:ja\s+)?gastei|gastei\s+quanto|total\s+gasto|gastos?\s+deste?\s+mes)\b/i;
export const availableBudgetReadPattern = /\b(livre\s+pra\s+gastar|livre\s+para\s+gastar|quanto\s+tenho\s+livre|quanto\s+ainda\s+posso\s+gastar|posso\s+gastar\s+por\s+dia)\b/i;
export const incomeReadPattern = /\b(quanto\s+(?:eu\s+)?ganhei|quanto\s+recebi\s+(?:nesse|neste|esse|este)\s+mes|receitas?\s+deste?\s+mes|renda\s+total\s+deste?\s+mes|entradas?\s+deste?\s+mes)\b/i;
export const balanceReadPattern = /\b(qual\s+e\s+(?:o\s+)?meu\s+saldo|meu\s+saldo|saldo\s+atual|saldo\s+disponivel|quanto\s+tenho\s+disponivel)\b/i;
export const summaryReadIntentPattern = /^(me\s+resume|minha\s+situacao\s+financeira|resumo\s+financeiro)\b/i;
export const followUpReadIntentPattern = /^(e|e em|e no|e na|e do|e da|e mes|e mês|e ano|e agora|e quanto|e qual)\b/i;
export const paymentStatusReadPattern = /\bja\s+paguei\b|\best[aá]\s+pago\b/i;

export const semanticCategoryGroups = [
  {
    key: "alimentacao",
    aliases: ["alimentacao", "alimentar", "comida", "refeicao", "restaurante", "mercado", "supermercado"],
    keywords: ["almoco", "jantar", "lanche", "cafe", "cafeteria", "restaurante", "ifood", "pizza", "hamburguer", "hamburger", "mercado", "supermercado", "padaria", "comida", "refeicao", "mcdonald", "mcdonald", "mc donald"]
  },
  {
    key: "transporte",
    aliases: ["transporte", "mobilidade", "locomocao", "combustivel", "combustivel"],
    keywords: ["gasolina", "etanol", "diesel", "combustivel", "combustível", "posto", "uber", "taxi", "taxi", "onibus", "ônibus", "metro", "metrô", "estacionamento", "pedagio", "pedágio", "99", "passagem"]
  },
  {
    key: "assinaturas",
    aliases: ["assinaturas", "assinatura", "servicos", "servicos recorrentes", "recorrentes"],
    keywords: ["spotify", "netflix", "youtube premium", "prime video", "deezer", "apple music", "amazon prime", "railway", "vercel", "hosting", "dominio", "domínio", "chatgpt"]
  },
  {
    key: "moradia",
    aliases: ["moradia", "casa", "residencia", "residência"],
    keywords: ["aluguel", "condominio", "condomínio", "energia", "luz", "agua", "água", "internet", "aluguer"]
  },
  {
    key: "saude",
    aliases: ["saude", "saúde", "medico", "médico", "farmacia", "farmácia"],
    keywords: ["farmacia", "farmácia", "medico", "médico", "consulta", "exame", "dentista", "remedio", "remédio", "plano de saude"]
  },
  {
    key: "educacao",
    aliases: ["educacao", "educação", "estudos", "faculdade", "curso"],
    keywords: ["faculdade", "curso", "escola", "livro", "mensalidade", "educacao", "educação"]
  },
  {
    key: "lazer",
    aliases: ["lazer", "entretenimento", "diversao", "diversão"],
    keywords: ["cinema", "show", "viagem", "passeio", "festa", "jogo", "lazer"]
  },
  {
    key: "investimentos",
    aliases: ["investimentos", "investimento", "aporte", "carteira", "caixinha"],
    keywords: ["aporte", "investimento", "investir", "ativo", "fii", "acao", "ação", "caixinha", "carteira"]
  },
  {
    key: "outros",
    aliases: ["outros", "outras", "diversos"],
    keywords: []
  }
] as const;

export type RankedExpenseCandidate = {
  expense: Awaited<ReturnType<typeof listAllMonthlyExpenses>>[number];
  score: number;
  samePeriod: boolean;
  directMatch: boolean;
  matchedTokens: number;
  categoryName: string;
};

export type RankedIncomeEntryCandidate = {
  entry: Awaited<ReturnType<typeof listAllMonthlyIncomeEntries>>[number];
  score: number;
  samePeriod: boolean;
  directMatch: boolean;
  matchedTokens: number;
};

export function pad(value: number) {
  return String(value).padStart(2, "0");
}

export async function resolveCurrentAssistantTimeZone() {
  const auth = getAuthContext();
  if (!auth?.userId || auth.userId === SYSTEM_USER_ID) {
    return DEFAULT_APP_TIME_ZONE;
  }

  const user = await getUserForAuthContext(auth.userId);
  return typeof user?.timezone === "string" && user.timezone.trim().length > 0
    ? user.timezone.trim()
    : DEFAULT_APP_TIME_ZONE;
}

export function nowFields(timeZone = DEFAULT_APP_TIME_ZONE, referenceDate = new Date()) {
  return getTimeZoneNowFields(referenceDate, timeZone);
}

export function logAssistantDiagnostic(event: string, details: Record<string, unknown>) {
  const auth = getAuthContext();
  console.info(
    JSON.stringify({
      operation: "assistant-diagnostic",
      event,
      userId: auth?.userId ?? null,
      channel: auth?.channel ?? null,
      ...details
    })
  );
}

export function shiftMonthPeriod(year: number, month: number, delta: number) {
  const reference = new Date(Date.UTC(year, month - 1 + delta, 1, 12, 0, 0, 0));
  return { year: reference.getUTCFullYear(), month: reference.getUTCMonth() + 1 };
}

export function parseSelectionIndex(message: string, maxOptions: number) {
  const normalized = normalizeText(message);
  const numeric = normalized.match(/\b([1-9]\d*)\b/)?.[1];
  const ordinalMap: Record<string, number> = {
    primeiro: 1,
    segunda: 2,
    segundo: 2,
    terceira: 3,
    terceiro: 3,
    quarta: 4,
    quarto: 4,
    quinta: 5,
    quinto: 5,
    sexta: 6,
    sexto: 6,
    setima: 7,
    setimo: 7,
    oitava: 8,
    oitavo: 8
  };
  const ordinal = Object.entries(ordinalMap).find(([label]) => new RegExp(`\\b${label}\\b`).test(normalized))?.[1];
  const resolved = numeric ? Number(numeric) : ordinal ?? null;
  if (!resolved || resolved < 1 || resolved > maxOptions) return null;
  return resolved - 1;
}

export function normalizeText(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function parseMoneyToCents(message: string) {
  const match = message.match(/(?:r\$\s*)?(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d{1,2}))?/i);
  if (!match) return null;
  const reais = Number(match[1].replace(/\./g, ""));
  const cents = Number((match[2] ?? "0").padEnd(2, "0"));
  const value = reais * 100 + cents;
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

export function parseBrazilianNumber(value: string) {
  const normalized = value.includes(",") ? value.replace(/\./g, "").replace(",", ".") : value;
  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}

export function parseQuantity(message: string) {
  const quantityMatch =
    message.match(/(\d+(?:[.,]\d+)?)\s*(?:cotas?|a[cç][oõ]es?|acoes?|unidades?|units?)/i) ??
    message.match(/\b(?:comprei|compre|vendi|venda|bonifica[cç][aã]o(?:\s+de)?|split\s+de|desdobramento\s+de|grupamento\s+de)\s+(\d+(?:[.,]\d+)?)/i);
  if (!quantityMatch) return null;
  const quantity = parseBrazilianNumber(quantityMatch[1]);
  return quantity && quantity > 0 ? quantity : null;
}

export function parseInvestmentPrice(message: string) {
  const priceMatch =
    message.match(/\b(?:por|a|pre[cç]o(?:\s+unit[aá]rio)?(?:\s+de)?|preco(?:\s+unitario)?(?:\s+de)?)\s*(?:r\$\s*)?(\d+(?:[.,]\d+)?)/i) ??
    message.match(/(?:r\$\s*)(\d+(?:[.,]\d+)?)(?!\s*(?:de|em)?\s*(?:dividendos?|jcp|juros|rendimento))/i);
  if (!priceMatch) return null;
  const price = parseBrazilianNumber(priceMatch[1]);
  return price && price > 0 ? price : null;
}

export function parseFeesToCents(message: string) {
  const feeMatch = message.match(/\b(?:taxas?|corretagem|emolumentos?|custos?)\s*(?:de|foi|foram|:)?\s*(?:r\$\s*)?(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d{1,2}))?/i);
  if (!feeMatch) return null;
  const reais = Number(feeMatch[1].replace(/\./g, ""));
  const cents = Number((feeMatch[2] ?? "0").padEnd(2, "0"));
  const value = reais * 100 + cents;
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

export function extractTicker(message: string) {
  const match = message.toUpperCase().match(/\b([A-Z]{4}\d{1,2}F?|[A-Z]{3,5}11|BTC|ETH|SOL)\b/);
  return match?.[1] ?? null;
}

export function operationTypeLabel(type: string) {
  const labels: Record<string, string> = {
    COMPRA: "Compra",
    VENDA: "Venda",
    BONIFICACAO: "Bonificacao",
    DESDOBRAMENTO: "Desdobramento",
    GRUPAMENTO: "Grupamento"
  };
  return labels[type] ?? type;
}

export function formatCurrencyFromCents(valueInCents: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(valueInCents / 100);
}

export function formatMarketCurrency(value: number, currency = "BRL") {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(value);
}

export function formatQuantity(value: number) {
  return new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 8
  }).format(value);
}

export function formatSignedPercent(value?: number | null) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "Indisponivel";
  return new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    signDisplay: "exceptZero"
  }).format(value) + "%";
}

export function formatDateBr(date: string) {
  const [year, month, day] = date.split("-");
  return `${day}/${month}/${year}`;
}

export function parseTargetMonth(message: string, timeZone = DEFAULT_APP_TIME_ZONE, referenceDate = new Date()) {
  const normalized = normalizeText(message);
  const now = nowFields(timeZone, referenceDate);
  if (/\b(esse|este|desse|deste)\s+mes\b/.test(normalized)) {
    return { year: now.year, month: now.month };
  }
  if (/\b(mes|mês)\s+passado\b|\bultimo\s+mes\b|\búltimo\s+m[eê]s\b/.test(normalized)) {
    return shiftMonthPeriod(now.year, now.month, -1);
  }
  if (/\bproximo\s+mes\b|\bpr[oó]ximo\s+m[eê]s\b|\bmes\s+que\s+vem\b|\bm[eê]s\s+seguinte\b/.test(normalized)) {
    return shiftMonthPeriod(now.year, now.month, 1);
  }
  for (const [name, month] of Object.entries(monthNames)) {
    if (normalized.includes(normalizeText(name))) {
      return { year: now.year, month };
    }
  }
  return { year: now.year, month: now.month };
}

export function monthKey(year: number, month: number) {
  return `${year}-${pad(month)}`;
}

export function dateMonthKey(value?: string | null) {
  if (!value || value.length < 7) return "";
  return value.slice(0, 7);
}

export function monthDistance(value: string, targetYear: number, targetMonth: number) {
  const [year, month] = value.slice(0, 7).split("-").map(Number);
  if (!Number.isInteger(year) || !Number.isInteger(month)) return Number.MAX_SAFE_INTEGER;
  return Math.abs((year - targetYear) * 12 + (month - targetMonth));
}

export function absoluteDayDistance(left: string, right: string) {
  const leftDate = new Date(`${left}T00:00:00`);
  const rightDate = new Date(`${right}T00:00:00`);
  if (Number.isNaN(leftDate.getTime()) || Number.isNaN(rightDate.getTime())) return Number.MAX_SAFE_INTEGER;
  return Math.abs(leftDate.getTime() - rightDate.getTime()) / (24 * 60 * 60 * 1000);
}

export function tokenizeSelectionSearch(value: string) {
  const tokens = normalizeText(value)
    .split(/[^a-z0-9]+/i)
    .map((token) => token.trim())
    .filter((token) => token.length > 1 && !selectionSearchStopWords.has(token));
  return [...new Set(tokens)];
}

export function pickResolvedCandidate<T extends { score: number; samePeriod: boolean; directMatch: boolean; matchedTokens: number }>(candidates: T[]) {
  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0];

  const [first, second] = candidates;
  if (!second) return first;
  if (first.score >= second.score + 80) return first;
  if (first.samePeriod && !second.samePeriod && first.score >= second.score + 35) return first;
  if (first.directMatch && !second.directMatch && first.score >= second.score + 30) return first;
  if (first.matchedTokens > second.matchedTokens && first.score >= second.score + 25) return first;
  return null;
}

export function formatShortDateBr(date: string) {
  const [year, month, day] = date.split("-");
  if (!year || !month || !day) return date;
  return `${day}/${month}`;
}

export function buildSelectionOptionLabel(parts: Array<string | null | undefined>) {
  return parts.filter((part) => typeof part === "string" && part.trim().length > 0).join(" - ");
}

export function titleCaseDescription(value: string) {
  const trimmed = value.trim();
  return trimmed ? `${trimmed[0].toUpperCase()}${trimmed.slice(1)}` : trimmed;
}

export function stripControlInstructions(value: string) {
  return controlPhrasePatterns.reduce((current, pattern) => current.replace(pattern, " "), value);
}

export function stripExtractedScalars(value: string) {
  return value
    .replace(/(?:r\$\s*)?\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?/gi, " ")
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, " ")
    .replace(/\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\b/g, " ")
    .replace(/\b([01]?\d|2[0-3]):[0-5]\d\b/g, " ");
}

export function sanitizeExtractedDescription(value?: string | null) {
  if (!value) return null;
  const cleaned = stripExtractedScalars(stripControlInstructions(value))
    .replace(/\b(registre|registrar|cadastre|cadastrar|adicione|adicionar|informe|informar|lance|lan[cç]ar|crie|criar|fa[cç]a|fiz|quero\s+registrar|informe\s+que\s+fiz)\b/gi, " ")
    .replace(/\b(aporte|aportes|gasto|despesa|lan[cç]amento)\b/gi, " ")
    .replace(/\b(agora|hoje|ontem)\b/gi, " ")
    .replace(/^[\s,.;:!?()[\]{}"'`´“”‘’\-–—/\\]+|[\s,.;:!?()[\]{}"'`´“”‘’\-–—/\\]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return null;
  const meaningfulWords = normalizeText(cleaned)
    .split(/\s+/)
    .filter((word) => word && !descriptionStopWords.has(word));
  if (meaningfulWords.length === 0) return null;
  if (meaningfulWords.join(" ").length < 3) return null;
  return titleCaseDescription(cleaned);
}

export function extractExplicitContributionDescription(message: string) {
  const withoutControl = stripControlInstructions(message);
  const match = withoutControl.match(/\b(referente\s+(?:ao|a|à|aos|às)?\s+.+)$/i) ?? withoutControl.match(/\b(?:descri[cç][aã]o|observa[cç][aã]o|obs)\s*:?\s*(.+)$/i);
  if (!match) return null;
  const candidate = match[0]
    .replace(/\s+(?:na|no|em)\s+(?:caixinha|carteira|ativo|fundo)\b.+$/i, "")
    .replace(/\s+para\s+(?:a\s+)?(?:caixinha|carteira|ativo|fundo)\b.+$/i, "");
  return sanitizeExtractedDescription(candidate);
}

export function sanitizeProfileName(value?: string | null) {
  if (!value) return null;
  const cleaned = stripControlInstructions(value)
    .replace(/\s+e\s+(?:troque|mude|altere|atualize)\b.+$/i, "")
    .replace(/^[\s,.;:!?()[\]{}"'`-]+|[\s,.;:!?()[\]{}"'`-]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned
    ? cleaned
        .split(" ")
        .filter(Boolean)
        .map((part) => titleCaseDescription(part))
        .join(" ")
    : null;
}

export function extractProfileName(message: string) {
  const match =
    message.match(/\b(?:atualize|altere|mude|troque)?\s*(?:o\s+)?(?:meu\s+)?nome(?:\s+do\s+perfil)?(?:\s+(?:para|como))\s+(.+)$/i) ??
    message.match(/\bme\s+chame\s+de\s+(.+)$/i);
  return sanitizeProfileName(match?.[1] ?? null);
}

export function parseThemePreference(message: string): "dark" | "light" | "system" | null {
  const normalized = normalizeText(message);
  if (/(tema|modo).*(escuro)|\bdark\b/.test(normalized)) return "dark";
  if (/(tema|modo).*(claro)|\blight\b/.test(normalized)) return "light";
  if (/(tema|modo).*(sistema)|seguir.*sistema|\bsystem\b/.test(normalized)) return "system";
  return null;
}

export function parseCurrencyPreference(message: string): "BRL" | null {
  const normalized = normalizeText(message);
  return /\b(brl|real|reais|moeda brasileira)\b/.test(normalized) ? "BRL" : null;
}

export function themeLabel(theme: string) {
  if (theme === "dark") return "Escuro";
  if (theme === "light") return "Claro";
  if (theme === "system") return "Sistema";
  return theme;
}

export function currencyLabel(currency: string) {
  return currency === "BRL" ? "Real brasileiro (BRL)" : currency;
}

export function buildSettingsPreviewFields(fields: ExtractedFields) {
  return [
    ...(typeof fields.profileName === "string" ? [{ label: "Nome", value: fields.profileName }] : []),
    ...(typeof fields.theme === "string" ? [{ label: "Tema", value: themeLabel(fields.theme) }] : []),
    ...(typeof fields.currency === "string" ? [{ label: "Moeda", value: currencyLabel(fields.currency) }] : [])
  ];
}

export function resolveSemanticGroups(message: string, description?: string | null) {
  const searchable = normalizeText([message, description ?? ""].filter(Boolean).join(" "));
  return semanticCategoryGroups.filter((group) => group.keywords.some((keyword) => searchable.includes(normalizeText(keyword))));
}

export function resolveCategoryScore(category: { id: string; name: string }, message: string, description?: string | null) {
  const searchable = normalizeText([message, description ?? ""].filter(Boolean).join(" "));
  const categoryText = normalizeText(`${category.id} ${category.name}`);
  const categoryTokens = tokenizeSelectionSearch(categoryText);
  let score = 0;

  if (searchable.includes(normalizeText(category.name))) score += 140;
  if (searchable.includes(normalizeText(category.id))) score += 120;
  score += categoryTokens.filter((token) => searchable.includes(token)).length * 22;

  for (const group of resolveSemanticGroups(message, description)) {
    if (group.aliases.some((alias) => categoryText.includes(normalizeText(alias)))) {
      score += 95;
    }
  }

  return score;
}

export function resolvePlanCategoryFromMessage(
  categories: Array<{ id: string; name: string }>,
  message: string,
  description?: string | null
) {
  const scored = categories
    .map((category) => ({ category, score: resolveCategoryScore(category, message, description) }))
    .sort((left, right) => right.score - left.score || left.category.name.localeCompare(right.category.name));

  if ((scored[0]?.score ?? 0) > 0) {
    return { category: scored[0].category, reason: "semantic" as const };
  }

  const fallback = categories.find((category) => /(^| )(outros|outras|diversos)( |$)/.test(normalizeText(`${category.id} ${category.name}`)));
  if (fallback) {
    return { category: fallback, reason: "fallback" as const };
  }

  return { category: null, reason: "missing" as const };
}

export function extractExpenseDescription(message: string) {
  const withoutControl = stripControlInstructions(message);
  const contextualMatch =
    withoutControl.match(/\bcom\s+(.+?)(?:,|\s+agora\b|\s+hoje\b|\s+ontem\b|\s+amanh[aã]\b|$)/i) ??
    withoutControl.match(/\b(?:no|na|num|numa)\s+(.+?)(?:,|\s+agora\b|\s+hoje\b|\s+ontem\b|\s+amanh[aã]\b|$)/i) ??
    withoutControl.match(/\b(?:de|da|do)\s+(.+?)(?:,|\s+agora\b|\s+hoje\b|\s+ontem\b|\s+amanh[aã]\b|$)/i);
  if (contextualMatch) {
    const description = sanitizeExtractedDescription(contextualMatch[1]);
    if (description) return description;
  }
  const normalized = normalizeText(withoutControl);
  if (/\balmoco\b/.test(normalized)) return "Almoco";
  if (/\bjantar\b/.test(normalized)) return "Jantar";
  if (/\blanche\b/.test(normalized)) return "Lanche";
  if (/\bifood\b/.test(normalized)) return "Ifood";
  if (normalized.includes("gasolina")) return "Gasolina";
  if (normalized.includes("spotify")) return "Spotify";
  if (normalized.includes("mercado")) return "Mercado";
  if (normalized.includes("uber")) return "Uber";
  if (/(mcdonald|mc donald|mcdonalds|mc donalds)/.test(normalized)) return "McDonald's";
  return null;
}

export function extractExpenseNote(message: string, description?: string | null) {
  const noteMatch = message.match(/,\s+(.+)$/);
  if (!noteMatch) return null;
  const note = sanitizeExtractedDescription(noteMatch[1]);
  if (!note) return null;
  return normalizeText(note) === normalizeText(description ?? "") ? null : note;
}

export function inferCategoryName(message: string, description?: string | null) {
  const matchedGroup = resolveSemanticGroups(message, description)[0];
  if (!matchedGroup) return "";
  if (matchedGroup.key === "alimentacao") return "Alimentacao";
  if (matchedGroup.key === "transporte") return "Transporte";
  if (matchedGroup.key === "assinaturas") return "Assinaturas";
  if (matchedGroup.key === "investimentos") return "Investimentos";
  if (matchedGroup.key === "moradia") return "Moradia";
  if (matchedGroup.key === "saude") return "Saude";
  if (matchedGroup.key === "educacao") return "Educacao";
  if (matchedGroup.key === "lazer") return "Lazer";
  return "";
}

export function buildPendingExpenseSearchText(message: string) {
  return tokenizeSelectionSearch(
    normalizeText(message)
      .replace(/(?:r\$\s*)?\d[\d.,]*/gi, " ")
      .replace(/\b(?:real|reais)\b/g, " ")
  ).join(" ");
}

