import { useEffect, useState } from "react";
import { dividendRecordsApi, type ExpectedDividends } from "../../services/api";
import { formatCurrency } from "../../utils/formatters";
import { MoneyValue } from "../ui/ValueDisplay";

const perShare = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 4 });

export function ExpectedDividendsCard() {
  const [data, setData] = useState<ExpectedDividends | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    dividendRecordsApi
      .expected()
      .then((result) => active && setData(result))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, []);

  const [year, month] = data?.month.split("-") ?? [];
  const monthName = data ? new Date(Number(year), Number(month) - 1).toLocaleDateString("pt-BR", { month: "long" }) : "";

  return (
    <section className="mt-6 rounded-lg border border-line bg-panel p-4 shadow-soft">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-ink">Dividendos esperados{data ? ` em ${monthName} de ${year}` : ""}</h2>
          <p className="text-sm text-muted">Só os ativos que costumam distribuir nesse mês, pela data ex. Estimativa bruta; o pagamento pode cair depois.</p>
        </div>
        {data ? (
          <p className="text-2xl font-semibold text-accent">
            <MoneyValue value={formatCurrency(data.total)} />
          </p>
        ) : null}
      </div>

      {failed ? <p className="mt-3 text-sm text-rose">Não foi possível calcular agora. Recarregue a página para tentar de novo.</p> : null}
      {!data && !failed ? <p className="mt-3 text-sm text-muted">Calculando...</p> : null}
      {data && data.items.length === 0 ? <p className="mt-3 text-sm text-muted">Nenhum dos seus ativos costuma distribuir nesse mês.</p> : null}

      {data && data.items.length > 0 ? (
        <ul className="mt-3 divide-y divide-line">
          {data.items.map((item) => (
            <li key={item.ticker} className="flex items-center justify-between gap-3 py-3 text-sm">
              <div className="min-w-0">
                <p className="font-medium text-ink">{item.ticker}</p>
                <p className="text-muted">
                  {item.quantity.toLocaleString("pt-BR")} × {perShare(item.amountPerShare)}, data ex por volta de {String(item.day).padStart(2, "0")}/{month} ({item.monthly ? "mensal" : "baseado no ano anterior"})
                </p>
              </div>
              <p className="shrink-0 font-medium text-ink">
                <MoneyValue value={formatCurrency(item.total)} size="table" />
              </p>
            </li>
          ))}
        </ul>
      ) : null}

      {data && data.failed.length > 0 ? <p className="mt-3 text-sm text-rose">Sem resposta para: {data.failed.join(", ")}.</p> : null}
    </section>
  );
}
