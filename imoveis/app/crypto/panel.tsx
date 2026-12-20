"use client";
import { useEffect, useState, FormEvent } from "react";
import {
  LayoutDashboard,
  Wallet,
  Coins,
  ArrowLeftRight,
  CalendarDays,
  ChartNoAxesCombined,
  BookOpen,
  ChartPie,
  RefreshCw,
  Plus,
  ShieldCheck,
  Eye,
  EyeOff,
  ArrowUpRight,
} from "lucide-react";
import WalletRegistry from "./wallet-registry";
import { walletNames } from "@/lib/crypto-address";
import { coins, portfolio, Row, formatQuantity } from "@/lib/portfolio";
import { decimal, units } from "@/lib/crypto-ledger";
const tabs = [
  "Visão geral",
  "Carteiras",
  "Ativos",
  "Movimentações",
  "Aportes DCA",
  "Cotações",
  "Relatórios",
  "Manual da família",
];
const icons = [
  LayoutDashboard,
  Wallet,
  Coins,
  ArrowLeftRight,
  CalendarDays,
  ChartNoAxesCombined,
  ChartPie,
  BookOpen,
];
const types = { buy: "Compra", sell: "Venda", transfer: "Transferência" };
const money = (n: number, currency = "BRL") =>
  n.toLocaleString("pt-BR", {
    style: "currency",
    currency,
    maximumFractionDigits: n && n < 1 ? 5 : 2,
  });
const dt = (s: string) => s.split("-").reverse().join("/");
type Quote = {
  brl: number;
  usd: number;
  brl_24h_change: number;
  last_updated_at: number;
};
type Data = { rows: Row[]; version: string; error?: string };
function Art() {
  return (
    <svg className="art" viewBox="0 0 410 210" aria-hidden="true">
      <defs>
        <linearGradient id="rim">
          <stop stopColor="#c58619" />
          <stop offset=".3" stopColor="#ffe697" />
          <stop offset=".7" stopColor="#d49824" />
          <stop offset="1" stopColor="#ffe59b" />
        </linearGradient>
        <linearGradient id="face" x2="1" y2="1">
          <stop stopColor="#ffedab" />
          <stop offset="1" stopColor="#e9a92c" />
        </linearGradient>
      </defs>
      {Array.from({ length: 23 }, (_, i) => (
        <path
          key={i}
          d={`M0 ${210 + i * 5} Q120 ${35 + i * 9} 215 ${124 + i * 4} T430 ${-10 + i * 7}`}
          fill="none"
          stroke="#97dbab"
          opacity=".26"
        />
      ))}
      {[
        [285, 150, 6],
        [180, 165, 3],
      ].map(([x, y, n]) => (
        <g key={x}>
          {Array.from({ length: n }, (_, i) => (
            <g key={i} transform={`translate(${x} ${y - i * 10})`}>
              <path
                d="M-53 0v9a53 18 0 0 0 106 0V0"
                fill="url(#rim)"
                stroke="#996b21"
              />
              <ellipse rx="53" ry="18" fill="url(#face)" stroke="#fff0ab" />
              <ellipse rx="43" ry="13" fill="none" stroke="#be882a" />
            </g>
          ))}
        </g>
      ))}
      <g transform="translate(200 92) rotate(-16)">
        <circle cx="7" r="58" fill="url(#rim)" />
        <circle r="58" fill="url(#face)" stroke="#fff1b4" strokeWidth="3" />
        <circle
          r="49"
          fill="none"
          stroke="#c78b20"
          strokeWidth="3"
          strokeDasharray="2 3"
        />
        <text
          textAnchor="middle"
          y="25"
          fontSize="70"
          fontWeight="bold"
          fill="#94610f"
        >
          ₿
        </text>
      </g>
    </svg>
  );
}
export default function Panel() {
  const [tab, setTab] = useState(0),
    [data, setData] = useState<Data>(),
    [err, error] = useState(""),
    [busy, setBusy] = useState(false),
    [kind, setKind] = useState("buy"),
    [hidden, hide] = useState(false);
  const [prices, setPrices] = useState<Record<string, Quote>>({}),
    [status, setStatus] = useState("Atualizando…");
  async function refresh() {
    setStatus("Atualizando…");
    try {
      const res = await fetch(
        "https://api.coingecko.com/api/v3/simple/price?ids=" +
          coins.map((c) => c[2]).join(",") +
          "&vs_currencies=brl,usd&include_24hr_change=true&include_last_updated_at=true",
        {
          signal: AbortSignal.timeout(9000),
          credentials: "omit",
          referrerPolicy: "no-referrer",
        },
      );
      if (!res.ok) throw Error();
      const json = (await res.json()) as Record<string, Quote>;
      const valid = Object.fromEntries(
        Object.entries(json).filter(
          ([, v]) =>
            v.brl > 0 &&
            v.usd > 0 &&
            Math.abs(Date.now() / 1000 - v.last_updated_at) < 1800,
        ),
      );
      setPrices(valid);
      setStatus(
        Object.keys(valid).length
          ? "CoinGecko · " +
              new Date().toLocaleTimeString("pt-BR", {
                hour: "2-digit",
                minute: "2-digit",
              })
          : "Cotações indisponíveis",
      );
    } catch {
      setPrices({});
      setStatus("Cotações indisponíveis");
    }
  }
  async function sync(payload?: object) {
    setBusy(true);
    error("");
    try {
      const res = await fetch(
        "/api/crypto/ledger",
        payload
          ? {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ ...payload, version: data?.version }),
            }
          : { cache: "no-store" },
      );
      const result = (await res.json()) as Data;
      if (!res.ok) throw Error(result.error || "Erro ao salvar.");
      setData(result);
      return true;
    } catch (e) {
      error(e instanceof Error ? e.message : "Falha na conexão.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    function route() {
      const n = Number(location.hash.slice(1));
      setTab(tabs[n] ? n : 0);
      window.scrollTo(0, 0);
    }
    route();
    window.addEventListener("hashchange", route);
    sync();
    refresh();
    const timer = setInterval(refresh, 300000);
    return () => {
      clearInterval(timer);
      window.removeEventListener("hashchange", route);
    };
  }, []);
  const rows = data?.rows ?? [],
    { positions, wallets } = portfolio(rows);
  const active = positions.filter((p) => Number(p.qty) > 0);
  const ready = !!data && active.every((p) => prices[p.id]);
  const value = (currency: "brl" | "usd") =>
    active.reduce((a, p) => a + Number(p.qty) * prices[p.id]?.[currency], 0);
  const total = value("brl"),
    cost = positions.reduce((s, p) => s + p.cost, 0),
    buys = rows.filter((r) => r.type === "buy");
  const spent = positions.reduce((s, p) => s + p.spent, 0),
    sold = positions.reduce((s, p) => s + p.received, 0);
  const fmt = (n: number) => (hidden ? "••••" : money(n));
  let angle = 0;
  const slices =
    ready && total
      ? active.map((p) => {
          const start = angle;
          angle += ((Number(p.qty) * prices[p.id].brl) / total) * 100;
          return p.color + " " + start + "% " + angle + "%";
        })
      : [];
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const row = Object.fromEntries(
      [...new FormData(form)].map(([k, v]) => [
        k,
        String(v).trim().replace(",", "."),
      ]),
    );
    if (
      await sync({
        row: {
          ...row,
          type: kind,
          cashImpact: kind !== "transfer" && row.cashImpact === "on",
          total: row.total || "0",
          fee: row.fee || "0",
        },
      })
    )
      form.reset();
  }
  const history = (list: Row[]) => (
    <div>
      {!list.length && (
        <p>{data ? "Nenhum lançamento registrado." : "Aguardando dados…"}</p>
      )}
      {list
        .slice()
        .reverse()
        .map((r, i) => (
          <div className="line" key={i}>
            <div>
              <b>
                {types[r.type]} · {r.asset}
              </b>
              <small>
                {dt(r.date)} · {[r.from, r.to].filter(Boolean).join(" → ")}
                {r.exchange && " · via " + r.exchange}
                {r.cashImpact && <span> · Finanças · {r.type==="buy"?"Aporte":"Resgate"}</span>}
                {r.estimated && <strong style={{display:"block", color:"#915900"}}>Valor estimado</strong>}
                {r.referenceUSD && r.exchangeRate && !hidden && <span>Referência {money(Number(r.referenceUSD),"USD")}/{r.asset} · dólar {money(Number(r.exchangeRate))}</span>}
              </small>
            </div>
            <div>
              {hidden ? "••••" : r.quantity + " " + r.asset}
              <small>
                {r.type !== "transfer" && fmt(Number(r.total))}{" "}
                {Number(r.fee) > 0 &&
                  !hidden &&
                  " Taxa " + r.fee + " " + r.asset}
              </small>
            </div>
          </div>
        ))}
    </div>
  );
  const market = (
    <section>
      <div className="between">
        <h2>Mercado</h2>
        <button onClick={refresh}>
          <RefreshCw size={15} />
          {status}
        </button>
      </div>
      <div className="line labels">
        <span>Ativo</span>
        <span>Preço em reais</span>
        <span>24 h</span>
      </div>
      {positions.map((p) => {
        const q = prices[p.id],
          v = q?.brl_24h_change;
        return (
          <div className="line" key={p.id}>
            <div className="coin">
              <i style={{ background: p.color }}>{p.icon}</i>
              <div>
                <b>{p.name}</b>
                <small>{p.symbol}</small>
              </div>
            </div>
            <b>{q ? money(q.brl) : "—"}</b>
            <span className={v < 0 ? "loss" : "gain"}>
              {Number.isFinite(v)
                ? (v > 0 ? "+" : "") + v.toFixed(2).replace(".", ",") + "%"
                : "—"}
            </span>
          </div>
        );
      })}
    </section>
  );
  return (
    <div className="cp">
      <aside>
        <a href="/" className="logo">
          <strong>K</strong>
          <div>
            Kasa 360<small>PATRIMÔNIO & FAMÍLIA</small>
          </div>
        </a>
        <nav aria-label="Módulos">
          <a href="/">Dashboard</a>
          <details><summary>Propriedades</summary>
            <a href="/?modulo=properties">Cadastro de Imóveis</a>
            <a href="/?modulo=propertyOverview">Visão geral dos imóveis</a>
            <a href="/?modulo=documents">Documentos</a>
            <a href="/?modulo=reports">Relatórios</a>
            <a href="/?modulo=contracts">Contratos</a>
            <a href="/?modulo=movements">Movimentações</a>
          </details>
          <details><summary>Finanças</summary>
            <a href="/?modulo=finance">Dashboard</a>
            <a href="/?modulo=financeIncome">Rendas</a>
            <a href="/?modulo=financeExpenses">Despesas</a>
            <a href="/?modulo=investments">Investimentos</a>
            <a href="/?modulo=deposits">Aportes</a>
            <a href="/?modulo=withdrawals">Resgates</a>
            <a href="/?modulo=financeCategories">Categorias</a>
          </details>
          <details open>
            <summary>Criptomoedas</summary>
          {tabs.map((t, i) => {
            const Icon = icons[i];
            return (
              <a
                key={t}
                aria-current={i === tab ? "page" : undefined}
                href={"#" + i}
              >
                <Icon size={18} />
                {t}
              </a>
            );
          })}
          </details>
          <a href="/?modulo=people">Pessoas e acessos</a>
          <a href="/?modulo=settings">Configurações</a>
        </nav>
        <footer>
          <ShieldCheck size={18} />
          Administrador
        </footer>
      </aside>
      <main>
        <header className="between">
          <div>
            <h3>Criptomoedas</h3>
            <h1>{tabs[tab]}</h1>
          </div>
          <a className="action" href={tab === 3 ? "#1" : "#3"}>
            <Plus size={18} />
            {tab === 3 ? "Cadastrar carteira" : "Nova movimentação"}
          </a>
        </header>
        {rows.some(r=>r.estimated) && <small>Os cálculos incluem valores estimados. Consulte o histórico de movimentações.</small>}
        {err && (
          <p role="alert">
            {err} <button onClick={() => sync()}>Recarregar</button>
          </p>
        )}
        {tab === 0 && (
          <>
            <section className="hero">
              <Art />
              <div>
                <button onClick={() => hide(!hidden)}>
                  Patrimônio atual{" "}
                  {hidden ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
                <strong>{hidden ? "••••" : ready ? money(total) : "—"}</strong>
                <p>
                  {hidden
                    ? "••••"
                    : ready
                      ? money(value("usd"), "USD")
                      : "Aguardando dados ou cotações"}
                </p>
              </div>
              <div className="stats">
                <div>
                  Custo da posição<b>{data ? fmt(cost) : "—"}</b>
                </div>
                <div>
                  Rentabilidade em aberto
                  <b>
                    {!hidden && ready && cost
                      ? ((total / cost - 1) * 100)
                          .toFixed(2)
                          .replace(".", ",") + "%"
                      : "—"}
                  </b>
                </div>
                <div>
                  Compras DCA<b>{data ? fmt(spent) : "—"}</b>
                </div>
              </div>
            </section>
            <section className="holdings" aria-labelledby="holdings-title">
              <div className="between">
                <h2 id="holdings-title">Saldo total por ativo</h2>
                <a href="#2">Por carteira <ArrowUpRight size={16} /></a>
              </div>
              <small>Todas as carteiras e corretoras</small>
              {!data ? <p>{err ? "Saldos indisponíveis." : "Carregando saldos…"}</p> :
                !active.length ? <p>Nenhum ativo com saldo.</p> :
                <div className="holdings-grid">
                  {active.map((p) => (
                    <div key={p.symbol}>
                      <div className="coin">
                        <i aria-hidden="true" style={{ background: p.color }}>{p.icon}</i>
                        {p.name}
                      </div>
                      <strong>{hidden ? "••••" : formatQuantity(p.qty, p.symbol)} <span>{p.symbol}</span></strong>
                    </div>
                  ))}
                </div>}
            </section>
            <div className="split">
              {market}
              <div className="stack">
                <section>
                  <h2>Distribuição por ativo</h2>
                  <div
                    className="ring"
                    style={{
                      background: slices.length
                        ? "conic-gradient(" + slices.join(",") + ")"
                        : undefined,
                    }}
                  >
                    <div>
                      <strong>{data ? active.length : "—"}</strong>
                      {active.length === 1 ? "ativo" : "ativos"}
                    </div>
                  </div>
                  {!active.length ? (
                    <p>
                      Registre sua primeira compra para ver a composição da
                      carteira.
                    </p>
                  ) : !ready ? (
                    <p>Aguardando cotações.</p>
                  ) : (
                    active.map((p) => (
                      <div key={p.id} className="between">
                        <b style={{ color: p.color }}>{p.symbol}</b>
                        {(
                          ((Number(p.qty) * prices[p.id].brl) / total) *
                          100
                        ).toFixed(1)}
                        %
                      </div>
                    ))
                  )}
                  <a className="more" href="#2">
                    Ver ativos <ArrowUpRight size={16} />
                  </a>
                </section>
                <section>
                  <h2>Últimos lançamentos</h2>
                  {history(rows.slice(-3))}
                </section>
              </div>
            </div>
          </>
        )}
        {tab === 1 && <WalletRegistry />}
        {tab === 2 && (
          <section>
            <h2>Posições por carteira</h2>
            <p>
              Os saldos usam os lançamentos manuais. O cadastro de endereços não
              importa transações.
            </p>
            {!active.length && (
              <a className="more" href="#3">
                Registrar compra →
              </a>
            )}
            {Array.from(wallets)
              .filter(([, q]) => q > 0n)
              .map(([key, q]) => {
                const [s, w] = JSON.parse(key),
                  p = positions.find((x) => x.symbol === s)!;
                return (
                  <div className="line" key={key}>
                    <b>{w}</b>
                    <span>
                      {decimal(q)} {s}
                    </span>
                    {prices[p.id]
                      ? money(Number(decimal(q)) * prices[p.id].brl)
                      : "—"}
                  </div>
                );
              })}
          </section>
        )}
        {tab === 3 && (
          <>
            <section>
              <h2>Registrar movimentação</h2>
              <p>
                Controle manual. A taxa é paga no próprio ativo e descontada do
                saldo. Use o mesmo nome de carteira em todos os lançamentos.
              </p>
              <form onSubmit={submit}>
                <label>
                  Operação
                  <select
                    value={kind}
                    onChange={(e) => setKind(e.target.value)}
                  >
                    {Object.entries(types).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Data
                  <input
                    type="date"
                    name="date"
                    required
                    defaultValue={new Date().toLocaleDateString("sv-SE", {
                      timeZone: "America/Sao_Paulo",
                    })}
                  />
                </label>
                <label>
                  Ativo
                  <select name="asset">
                    {coins.map(([s]) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>
                {["from", "to"]
                  .filter((n) =>
                    n === "from" ? kind !== "buy" : kind !== "sell",
                  )
                  .map((n) => (
                    <label key={n}>
                      {n === "from" ? "Origem" : "Destino"}
                      <select name={n}>
                        {walletNames.map((w) => (
                          <option key={w}>{w}</option>
                        ))}
                      </select>
                    </label>
                  ))}
                <label>
                  Quantidade bruta
                  <input
                    required
                    inputMode="decimal"
                    name="quantity"
                    placeholder="0,00"
                  />
                </label>
                {kind !== "transfer" && (
                  <label>
                    Total {kind === "buy" ? "pago" : "recebido"} (R$)
                    <input
                      required
                      inputMode="decimal"
                      name="total"
                      placeholder="0,00"
                    />
                  </label>
                )}
                <label>
                  Taxa em cripto
                  <input inputMode="decimal" name="fee" placeholder="0" />
                </label>
                {kind !== "transfer" && <label style={{gridColumn:"1/-1",display:"flex",alignItems:"center",gap:10}}>
                  <input type="checkbox" name="cashImpact" defaultChecked style={{width:18,minHeight:18,margin:0}}/>
                  {kind==="buy"?"Descontar do saldo livre como aporte":"Somar ao saldo livre como resgate"} em Finanças. Desmarque para histórico ou dinheiro mantido na corretora.
                </label>}
                <button className="action" disabled={busy || !data}>
                  Salvar movimentação
                </button>
              </form>
            </section>
            <section>
              <h2>Histórico de lançamentos</h2>
              {history(rows)}
              {!!rows.length && (
                <button
                  disabled={busy}
                  onClick={() =>
                    confirm("Desfazer o último lançamento registrado?") &&
                    sync({ undo: true })
                  }
                >
                  Desfazer último lançamento
                </button>
              )}
            </section>
          </>
        )}
        {tab === 4 && (
          <section>
            <h2>Preço médio das compras</h2>
            <p>
              Todas as compras entram no cálculo, pela quantidade líquida
              recebida.
            </p>
            {positions
              .filter((p) => p.spent)
              .map((p) => {
                const list = buys.filter((r) => r.asset === p.symbol);
                return (
                  <div className="line" key={p.id}>
                    <b>{p.symbol}</b>
                    {list.length} aporte(s)
                    <b>
                      {money(
                        p.spent /
                          Number(
                            decimal(
                              list.reduce(
                                (s, r) => s + units(r.quantity) - units(r.fee),
                                0n,
                              ),
                            ),
                          ),
                      )}
                    </b>
                  </div>
                );
              })}
            {history(buys)}
          </section>
        )}
        {tab === 5 && (
          <>
            {market}
            <p>
              Fonte CoinGecko. Atualização automática a cada cinco minutos.
              Valores indisponíveis aparecem como traços.
            </p>
          </>
        )}
        {tab === 6 && (
          <section>
            <h2>Resultado acumulado</h2>
            <p>
              Compras {money(spent)} · Vendas {money(sold)} · Resultado com a
              posição atual {ready ? money(total + sold - spent) : "—"}
            </p>
            <h2>Fluxo mensal em reais</h2>
            <p>Compras menos vendas, sem variação de mercado.</p>
            {!rows.length && <p>Sem lançamentos.</p>}
            {Array.from(new Set(rows.map((r) => r.date.slice(0, 7))))
              .sort()
              .map((m) => {
                const n = rows
                  .filter((r) => r.date.startsWith(m))
                  .reduce(
                    (s, r) =>
                      s +
                      (r.type === "buy" ? 1 : r.type === "sell" ? -1 : 0) *
                        Number(r.total),
                    0,
                  );
                return (
                  <div key={m} className="line">
                    <b>{dt(m)}</b>
                    <div
                      style={{
                        height: 9,
                        background: n < 0 ? "#b65040" : "#247352",
                        width:
                          (Math.abs(n) / Math.max(spent, sold, 1)) * 100 + "%",
                      }}
                    />
                    {money(n)}
                  </div>
                );
              })}
          </section>
        )}
        {tab === 7 && (
          <section>
            <h2>Como consultar o patrimônio</h2>
            <p>
              Em Carteiras, selecione Consultar blockchain para abrir o endereço
              público no explorador da rede. Cada endereço mostra apenas parte
              de uma carteira que usa vários endereços.
            </p>
            <h2>Proteja as chaves</h2>
            <p>
              Nunca digite frases de recuperação, senhas ou chaves privadas
              aqui. O painel não movimenta fundos. Mantenha as instruções de
              recuperação em local seguro e separado.
            </p>
            <h2>Organização familiar</h2>
            <p>
              Combine com uma pessoa de confiança como localizar as instruções
              em uma emergência. Revise o inventário após trocar de carteira e
              confira os saldos antes de usar os relatórios.
            </p>
          </section>
        )}
      </main>
    </div>
  );
}
