(function () {
  "use strict";
  const cash = (n, currency = "BRL") =>
    n.toLocaleString("pt-BR", { style: "currency", currency });
  const today = () =>
    new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  const date = (s) => s.split("-").reverse().join("/");
  const banks = [
    "Mercado Pago",
    "Inter",
    "Nubank",
    "Banco do Brasil",
    "Avenue",
    "Nomad",
    "Itaú",
  ];
  const products = [
    "Cofrinho",
    "Caixinha",
    "Porquinho",
    "CDB",
    "LCI",
    "LCA",
    "CRI",
    "CRA",
    "Debênture",
    "Tesouro Direto",
    "Renda fixa",
    "Poupança",
    "Fundo",
    "Outro",
  ];
  function add(parent, tag, cls = "", text = "") {
    const e = document.createElement(tag);
    e.className = cls;
    e.textContent = text;
    parent.append(e);
    return e;
  }
  function action(parent, label, fn, cls = "ki-btn") {
    const b = add(parent, "button", cls, label);
    b.type = "button";
    b.onclick = fn;
    return b;
  }
  const sum = (list, fn) =>
    list.reduce((a, x) => a + Math.round(fn(x) * 100), 0) / 100;
  window.kasaView = function (equity, mode = "", period = "", entries = []) {
    const root = document.createElement("div");
    root.className = "ki";
    const api = "/api/investments";
    let book,
      version,
      cryptoFlows = [],
      assets,
      filter = "",
      saving = false;
    const dashboard = equity !== null;
    async function load() {
      root.replaceChildren();
      add(root, "p", "", "Carregando posições…");
      try {
        const r = await fetch(api, { cache: "no-store" });
        if (!r.ok) throw Error();
        ({ book, version, assets, cryptoFlows } = await r.json());
        if (dashboard) overview();
        else draw();
      } catch {
        root.replaceChildren();
        add(root, "p", "", "Não foi possível carregar os investimentos.");
        action(root, "Tentar novamente", load);
      }
    }
    function totals() {
      const local = book.items.filter((i) => i.currency === "BRL"),
        foreign = book.items.filter((i) => i.currency === "USD");
      const missing = foreign.length > 0 && !book.fx;
      const total = (k) =>
        sum(local, (i) => i[k]) +
        (book.fx ? sum(foreign, (i) => i[k] * book.fx) : 0);
      return {
        balance: total("balance"),
        principal: total("principal"),
        missing,
      };
    }
    function tile(parent, label, value, note) {
      const box = add(parent, "div", "ki-tile");
      add(box, "span", "", label);
      add(box, "strong", "", value);
      add(box, "small", "", note);
      return box;
    }
    function overview() {
      root.replaceChildren();
      const { balance, missing } = totals();
      const box = add(root, "section", "ki-hero"),
        head = add(box, "div", "ki-row");
      const title = add(head, "div", "ki-caption", "PATRIMÔNIO CONSOLIDADO");
      action(
        head,
        "Investimentos →",
        () => document.getElementById("invest-link").click(),
        "ki-light",
      );
      const amount = add(box, "div", "ki-total", "Calculando…");
      const grid = add(box, "div", "ki-grid");
      tile(grid, "Imóveis", cash(equity), "Avaliação dos imóveis ativos");
      tile(
        grid,
        "Investimentos",
        cash(balance),
        missing ? "Somente reais" : book.items.length + " aplicações",
      );
      const crypto = tile(grid, "Criptomoedas", "…", "Buscando cotações");
      const note = add(box, "small", "ki-note");
      function finish(prices) {
        const absent = assets.filter((a) => !prices[a.id]);
        const value = sum(
          assets.filter((a) => prices[a.id]),
          (a) => Number(a.qty) * prices[a.id],
        );
        const issues = [];
        if (missing) issues.push("aplicações em dólar sem câmbio");
        if (absent.length)
          issues.push(
            "sem cotação de " + absent.map((a) => a.symbol).join(", "),
          );
        title.textContent = issues.length
          ? "PATRIMÔNIO · SUBTOTAL PARCIAL"
          : "PATRIMÔNIO CONSOLIDADO";
        amount.textContent = cash(equity + balance + value);
        crypto.querySelector("strong").textContent =
          assets.length && absent.length === assets.length ? "—" : cash(value);
        crypto.querySelector("small").textContent = assets.length
          ? absent.length
            ? "Cotação incompleta"
            : "CoinGecko · " + new Date().toLocaleTimeString("pt-BR")
          : "Sem posições";
        note.textContent = issues.length
          ? "Fora do subtotal · " + issues.join(" · ")
          : "Imóveis compartilhados e saldos do seu perfil. A posição atual independe do mês selecionado.";
      }
      if (!assets.length) return finish({});
      fetch(
        "https://api.coingecko.com/api/v3/simple/price?ids=" +
          assets.map((a) => a.id).join(",") +
          "&vs_currencies=brl&include_last_updated_at=true",
        {
          credentials: "omit",
          referrerPolicy: "no-referrer",
          signal: AbortSignal.timeout(9000),
        },
      )
        .then((r) => r.json())
        .then((data) =>
          finish(
            Object.fromEntries(
              Object.entries(data)
                .filter(
                  ([, v]) =>
                    v.brl > 0 &&
                    Math.abs(Date.now() / 1000 - v.last_updated_at) < 1800,
                )
                .map(([id, v]) => [id, v.brl]),
            ),
          ),
        )
        .catch(() => finish({}));
    }
    async function save(next, msg, operation) {
      if (saving) return false;
      saving = true;
      msg.textContent = "Salvando…";
      try {
        const r = await fetch(api, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            book: operation ? next : { items: next.items, fx: next.fx },
            version,
            operation,
          }),
        });
        if (!r.ok)
          throw Error(
            r.status === 409
              ? "Houve outra atualização. Recarregue antes de editar."
              : r.status === 400
                ? "Confira os campos e use até duas casas decimais nos valores."
                : "Sem permissão ou falha ao salvar.",
          );
        ({ book, version } = await r.json());
        filter = "";
        if (
          operation &&
          operation.kind !== "undo" &&
          mode &&
          mode !== "cash" &&
          (operation.date || next?.date)?.slice(0, 7) !== period
        ) {
          const picker = document.getElementById("period-filter");
          picker.value = (operation.date || next.date).slice(0, 7);
          picker.dispatchEvent(new Event("change"));
        } else draw();
        return true;
      } catch (e) {
        msg.textContent = e.message;
        return false;
      } finally {
        saving = false;
      }
    }
    function ledger() {
      return [...book.flows, ...cryptoFlows].sort((a, b) =>
        b.date.localeCompare(a.date),
      );
    }
    function drawCash() {
      const all = ledger();
      let previous = 0,
        result = 0,
        deposit = 0,
        withdraw = 0;
      for (const r of entries) {
        const m = r.date?.slice(0, 7);
        if (!m || m > period) continue;
        const v =
          Math.round(Number(r.amount) * 100) * (r.type === "Receita" ? 1 : -1);
        if (m < period) previous += v;
        else result += v;
      }
      for (const r of all) {
        const m = r.date.slice(0, 7),
          v = Math.round(r.brl * 100);
        if (m < period) previous += r.kind === "deposit" ? -v : v;
        else if (m === period) {
          if (r.kind === "deposit") deposit += v;
          else withdraw += v;
        }
      }
      const hero = add(root, "section", "ki-hero");
      const head = add(hero, "div", "ki-row");
      add(head, "div", "ki-caption", "SALDO LIVRE ACUMULADO · " + date(period));
      action(
        head,
        "Investimentos →",
        () => document.getElementById("invest-link").click(),
        "ki-light",
      );
      add(
        hero,
        "div",
        "ki-total",
        cash((previous + result - deposit + withdraw) / 100),
      );
      const grid = add(hero, "div", "ki-grid");
      tile(
        grid,
        "Saldo anterior",
        cash(previous / 100),
        "Acumulado até o mês anterior",
      );
      for (const [label, value, id] of [
        ["Aportes", deposit, "deposit-link"],
        ["Resgates", withdraw, "withdraw-link"],
      ]) {
        const box = tile(
          grid,
          label,
          cash(value / 100),
          label === "Aportes" ? "Saídas do mês" : "Entradas do mês",
        );
        action(
          box,
          "Ver " + label.toLowerCase() + " →",
          () => document.getElementById(id).click(),
          "ki-light",
        );
      }
      add(
        hero,
        "small",
        "ki-note",
        "Saldo anterior + resultado do mês − aportes + resgates. Parte de zero no início do histórico. Combina finanças compartilhadas com movimentações de investimento deste perfil.",
      );
    }
    function drawFlows() {
      const outgoing = mode === "deposit",
        label = outgoing ? "Aporte" : "Resgate";
      const list = ledger().filter(
        (x) => x.kind === mode && x.date.startsWith(period),
      );
      const hero = add(root, "section", "ki-hero"),
        head = add(hero, "div", "ki-row");
      add(
        head,
        "div",
        "ki-caption",
        label.toUpperCase() + "S · " + date(period),
      );
      action(
        head,
        outgoing ? "+ Novo aporte" : "+ Novo resgate",
        () => move(mode),
        "ki-gold",
      );
      add(hero, "div", "ki-total", cash(sum(list, (x) => x.brl)));
      add(
        hero,
        "small",
        "ki-note",
        outgoing
          ? "Reduz o saldo livre sem aumentar despesas."
          : "Aumenta o saldo livre sem inflar receitas.",
      );
      const panel = add(root, "section", "ki-paper");
      add(panel, "h2", "", label + "s do mês");
      if (!list.length) add(panel, "p", "", "Nenhum lançamento neste mês.");
      for (const row of list) {
        const line = add(panel, "div", "ki-row ki-line"),
          info = add(line, "div", "ki-info");
        add(info, "b", "", row.label);
        add(
          info,
          "small",
          "",
          date(row.date) +
            " · " +
            (row.crypto ? "Criptomoedas" : "Investimentos") +
            (row.currency === "USD" ? " · " + cash(row.amount, "USD") : ""),
        );
        add(line, "strong", "", cash(row.brl));
        if (row.id && row.id === book.flows.at(-1)?.id) {
          const current = book.items.find((i) => i.id === row.itemId);
          if (JSON.stringify(current) === JSON.stringify(row.after))
            action(
              line,
              "Desfazer",
              async () => {
                if (
                  confirm(
                    "Desfazer o lançamento e restaurar a posição anterior?" +
                      (!row.prior
                        ? " A aplicação criada neste aporte será removida."
                        : ""),
                  )
                )
                  await save(null, msg, { kind: "undo", id: row.id });
              },
              "ki-alt",
            );
        }
      }
      const msg = add(panel, "p");
      msg.role = "status";
      add(
        panel,
        "p",
        "",
        "Registre compras e vendas de cripto no módulo Criptomoedas. O vínculo com Finanças é automático quando a opção de saldo livre está marcada.",
      );
      const link = add(panel, "a", "", "Abrir movimentações de cripto →");
      link.href = "/crypto#3";
      link.target = "_top";
    }
    function moneyInput(form, label) {
      const field = add(add(form, "label", "", label), "input");
      field.required = true;
      field.inputMode = "decimal";
      field.placeholder = "0,00";
      return field;
    }
    function readMoney(input) {
      const s = input.value.trim();
      if (
        !/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(s) &&
        !/^\d+\.\d{1,2}$/.test(s)
      )
        return NaN;
      return Number(
        s.includes(",") || /\.\d{3}$/.test(s)
          ? s.replaceAll(".", "").replace(",", ".")
          : s,
      );
    }
    function move(kind, selected) {
      const dialog = add(root, "dialog", "ki-dialog"),
        form = add(dialog, "form", "ki-paper");
      const head = add(form, "div", "ki-row"),
        out = kind === "deposit";
      add(head, "h2", "", out ? "Novo aporte" : "Novo resgate");
      action(head, "Fechar", () => dialog.close(), "ki-alt");
      if (out)
        action(
          form,
          "+ Nova aplicação",
          () => {
            dialog.close();
            edit();
          },
          "ki-alt",
        );
      if (book.items.length) {
        const select = add(add(form, "label", "", "Aplicação"), "select");
        for (const i of book.items)
          select.add(
            new Option(
              [i.bank, i.product, i.name, cash(i.balance, i.currency)]
                .filter(Boolean)
                .join(" · "),
              i.id,
            ),
          );
        if (selected) select.value = selected.id;
        const field = add(add(form, "label", "", "Data"), "input");
        field.type = "date";
        field.max = today();
        field.required = true;
        field.value =
          period && period < today().slice(0, 7) ? period + "-01" : today();
        const hint = add(form, "p");
        const value = moneyInput(form, "Valor na moeda da aplicação");
        const brl = moneyInput(
          form,
          out ? "Valor pago em reais" : "Valor recebido em reais",
        );
        const item = () => book.items.find((i) => i.id === select.value);
        const preview = add(form,"strong");
        preview.role="status";
        function showBalance(){
          const i=item(), n=readMoney(value);
          if(!(n>0)){preview.textContent="";return}
          if(!out && n>i.balance){preview.textContent="O resgate supera o saldo disponível.";return}
          const balance=(Math.round(i.balance*100)+(out?1:-1)*Math.round(n*100))/100;
          preview.textContent="Saldo após o "+(out?"aporte":"resgate")+" · "+cash(balance,i.currency);
        }
        value.oninput=showBalance;
        select.onchange = () => {
          const i = item();
          showBalance();
          field.min = i.date;
          if (field.value < i.date) field.value = i.date;
          brl.parentElement.hidden = i.currency !== "USD";
          brl.disabled = i.currency !== "USD";
          hint.textContent =
            "Saldo de " +
            date(i.date) +
            " · " +
            cash(i.balance, i.currency) +
            (out
              ? ". O aporte aumenta o principal e o saldo."
              : ". O resgate reduz o principal proporcionalmente ao saldo retirado.");
        };
        select.onchange();
        const msg = add(form, "p");
        msg.role = "status";
        add(
          form,
          "button",
          "ki-btn",
          out ? "Registrar aporte" : "Registrar resgate",
        );
        form.onsubmit = async (e) => {
          e.preventDefault();
          const amount = readMoney(value),
            i = item(),
            reais = brl.disabled ? amount : readMoney(brl);
          if (!(amount > 0 && reais > 0)) {
            msg.textContent =
              "Informe valores positivos com até duas casas decimais.";
            return;
          }
          if (!out && amount > i.balance) {
            msg.textContent = "O resgate supera o saldo disponível.";
            return;
          }
          if(out && i.balance===amount && !confirm("O saldo atual já é "+cash(i.balance,i.currency)+". Este é um novo aporte e aumentará o saldo para "+cash(i.balance+amount,i.currency)+". Continuar?"))return;
          if(!out && amount===i.balance && !confirm("Este resgate vai zerar o saldo da aplicação. Continuar?"))return;
          if (
            await save(null, msg, {
              kind,
              id: i.id,
              date: field.value,
              amount,
              brl: reais,
            })
          )
            dialog.close();
        };
      } else
        add(
          form,
          "p",
          "",
          "Cadastre uma aplicação bancária em Finanças → Investimentos para movimentar seu saldo.",
        );
      dialog.onclose = () => dialog.remove();
      dialog.showModal();
    }

    function draw() {
      root.replaceChildren();
      if (mode === "cash") return drawCash();
      if (mode) return drawFlows();
      const { balance, principal, missing } = totals();
      const hero = add(root, "section", "ki-hero"),
        head = add(hero, "div", "ki-row");
      add(
        head,
        "div",
        "ki-caption",
        missing ? "POSIÇÃO PARCIAL · REAIS" : "SALDO EM INVESTIMENTOS",
      );
      action(head, "+ Nova aplicação", () => edit(), "ki-gold");
      add(hero, "div", "ki-total", cash(balance));
      const grid = add(hero, "div", "ki-grid");
      tile(
        grid,
        "Capital aplicado",
        cash(principal),
        "Principal ainda investido",
      );
      tile(
        grid,
        "Diferença",
        cash(balance - principal),
        "Saldo menos principal",
      );
      tile(
        grid,
        "Instituições",
        String(new Set(book.items.map((i) => i.bank)).size),
        book.items.length + " aplicações",
      );
      if (missing)
        add(
          hero,
          "p",
          "",
          "Informe o câmbio abaixo para incluir os saldos em dólar.",
        );
      const panel = add(root, "section", "ki-paper"),
        bar = add(panel, "div", "ki-row");
      add(bar, "h2", "", "Minhas aplicações");
      const select = add(bar, "select");
      select.setAttribute("aria-label", "Filtrar por instituição");
      select.add(new Option("Todas as instituições", ""));
      for (const bank of [...new Set(book.items.map((i) => i.bank))].sort())
        select.add(new Option(bank, bank));
      select.value = filter;
      select.onchange = () => {
        filter = select.value;
        draw();
      };
      if (!book.items.length) {
        add(panel, "h3", "ki-empty", "Cadastre seu primeiro investimento");
        add(
          panel,
          "p",
          "",
          "Use o saldo do extrato de cada cofrinho, caixinha ou título. Atualize a mesma aplicação quando o saldo mudar.",
        );
        action(panel, "Cadastrar aplicação", () => edit());
      }
      for (const bank of [...new Set(book.items.map((i) => i.bank))].sort()) {
        if (filter && filter !== bank) continue;
        const list = book.items.filter((i) => i.bank === bank);
        const group = add(panel, "div", "ki-row ki-bank");
        add(group, "strong", "", bank);
        add(
          group,
          "strong",
          "",
          [...new Set(list.map((i) => i.currency))]
            .map((c) =>
              cash(
                sum(
                  list.filter((i) => i.currency === c),
                  (i) => i.balance,
                ),
                c,
              ),
            )
            .join(" · "),
        );
        for (const item of list) {
          const line = add(panel, "div", "ki-row ki-line"),
            info = add(line, "div", "ki-info");
          add(
            info,
            "b",
            "",
            [item.product, item.name].filter(Boolean).join(" · "),
          );
          add(
            info,
            "small",
            "",
            [
              "Saldo de " + date(item.date),
              item.rate,
              item.maturity && "Vence em " + date(item.maturity),
            ]
              .filter(Boolean)
              .join(" · "),
          );
          const value = add(line, "div");
          add(value, "b", "", cash(item.balance, item.currency));
          add(
            value,
            "small",
            "",
            "Aplicado " + cash(item.principal, item.currency),
          );
          action(line, "Aportar", () => move("deposit", item), "ki-alt");
          if (item.balance > 0)
            action(line, "Resgatar", () => move("withdraw", item), "ki-alt");
          action(line, "Editar", () => edit(item), "ki-alt");
        }
      }
      const fx = add(root, "section", "ki-paper");
      add(fx, "h3", "", "Câmbio para investimentos em dólar");
      add(
        fx,
        "p",
        "",
        "Informe quantos reais vale US$ 1. Essa taxa manual vale para todas as aplicações em dólar deste perfil.",
      );
      const f = add(fx, "form", "ki-row");
      const input = add(f, "input");
      input.setAttribute("aria-label", "Reais por dólar");
      input.placeholder = "Ex. 5,40";
      input.inputMode = "decimal";
      input.value = book.fx ? String(book.fx).replace(".", ",") : "";
      input.required = true;
      add(f, "button", "ki-btn", "Salvar câmbio");
      const msg = add(fx, "p");
      msg.role = "status";
      f.onsubmit = (e) => {
        e.preventDefault();
        const n = Number(input.value.replace(",", "."));
        if (!(n > 0 && n <= 10000)) {
          msg.textContent = "Câmbio inválido.";
          return;
        }
        save({ ...book, fx: n }, msg);
      };
    }
    function edit(item) {
      const dialog = add(root, "dialog", "ki-dialog"),
        form = add(dialog, "form", "ki-paper");
      const heading = add(form, "div", "ki-row");
      add(heading, "h2", "", item ? "Editar aplicação" : "Nova aplicação");
      action(heading, "Fechar", () => dialog.close(), "ki-alt");
      const grid = add(form, "div", "ki-fields");
      function field(k, label, kind = "text", value = "", choices = []) {
        const wrap = add(grid, "label", "", label);
        const input = add(wrap, kind === "select" ? "select" : "input");
        input.name = k;
        if (kind === "select")
          choices.forEach((x) => input.add(new Option(x, x)));
        else {
          input.type = kind;
          input.maxLength = { bank: 60, name: 90, rate: 48 }[k] || 48;
        }
        input.required = !["name", "rate", "maturity"].includes(k);
        input.value = item?.[k] ?? value;
        return input;
      }
      const bank = field("bank", "Instituição", "text", "Mercado Pago");
      const dl = add(form, "datalist");
      dl.id = "ki-banks";
      banks.forEach((x) => dl.append(new Option(x, x)));
      bank.setAttribute("list", dl.id);
      field("product", "Produto", "select", "Cofrinho", products);
      field("name", "Nome ou emissor (opcional)").placeholder =
        "Ex. Reserva de emergência";
      const currency = field("currency", "Moeda", "select", "BRL", [
        "BRL",
        "USD",
      ]);
      const linked = item && book.flows.some((f) => f.itemId === item.id);
      if (linked) currency.disabled = true;
      for (const [k, label] of [
        ["principal", "Principal aplicado"],
        ["balance", "Saldo atual"],
      ]) {
        const i = field(k, label);
        i.inputMode = "decimal";
        i.placeholder = "0,00";
        if (item) i.value = item[k].toFixed(2).replace(".", ",");
      }
      field("date", "Data do saldo", "date", today()).max = today();
      field("maturity", "Vencimento (opcional)", "date");
      field("rate", "Rentabilidade contratada (opcional)").placeholder =
        "Ex. 115% do CDI";
      add(
        form,
        "p",
        "",
        "Informe o saldo atual já com os rendimentos. A taxa é apenas informativa.",
      );
      const msg = add(form, "p");
      msg.role = "status";
      let impact, converted;
      if (!item) {
        impact = add(add(form, "label", "", "Efeito em Finanças"), "select");
        impact.add(
          new Option("Novo aporte · descontar principal do saldo livre", "yes"),
        );
        impact.add(new Option("Posição anterior · sem efeito no caixa", "no"));
        converted = moneyInput(form, "Valor pago em reais no aporte");
        currency.onchange = impact.onchange = () => {
          converted.disabled =
            currency.value !== "USD" || impact.value === "no";
          converted.parentElement.hidden = converted.disabled;
        };
        impact.onchange();
      } else
        add(
          form,
          "p",
          "",
          "Editar corrige o extrato sem movimentar o caixa. Use Aportar ou Resgatar para registrar entradas e saídas." +
            (linked ? " Para encerrar a posição, resgate o saldo." : ""),
        );
      const foot = add(form, "div", "ki-row");
      if (item && !linked)
        action(
          foot,
          "Excluir",
          async () => {
            if (
              confirm("Excluir esta aplicação do painel?") &&
              (await save(
                { ...book, items: book.items.filter((i) => i.id !== item.id) },
                msg,
              ))
            )
              dialog.close();
          },
          "ki-alt",
        );
      add(foot, "button", "ki-btn", "Salvar aplicação");
      form.onsubmit = async (e) => {
        e.preventDefault();
        const obj = Object.fromEntries(new FormData(form));
        obj.currency = currency.value;
        obj.id = item?.id || crypto.randomUUID();
        for (const k of ["balance", "principal"]) {
          const s = obj[k].trim();
          if (
            !/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(s) &&
            !/^\d+\.\d{1,2}$/.test(s)
          ) {
            msg.textContent = "Valor inválido. Exemplo válido 1.250,50.";
            return;
          }
          obj[k] = Number(
            s.includes(",") || /\.\d{3}$/.test(s)
              ? s.replaceAll(".", "").replace(",", ".")
              : s,
          );
        }
        if(item && (obj.principal!==item.principal || obj.balance!==item.balance) &&
          !confirm("Esta correção de extrato substituirá o saldo de "+cash(item.balance,item.currency)+" por "+cash(obj.balance,obj.currency)+" e o principal por "+cash(obj.principal,obj.currency)+". Nenhum aporte ou resgate será registrado. Se for movimentar dinheiro, cancele e use Aportar ou Resgatar. Confirmar correção?"))return;
        if (!item && impact.value === "yes") {
          const brl = converted.disabled ? obj.principal : readMoney(converted);
          if (!(brl > 0 && obj.principal > 0)) {
            msg.textContent = "Informe o principal e o aporte em reais.";
            return;
          }
          if (await save(obj, msg, { kind: "initial", id: obj.id, brl }))
            dialog.close();
          return;
        }
        if (
          await save(
            {
              ...book,
              items: item
                ? book.items.map((i) => (i.id === item.id ? obj : i))
                : [...book.items, obj],
            },
            msg,
          )
        )
          dialog.close();
      };
      dialog.onclose = () => dialog.remove();
      dialog.showModal();
    }
    load();
    return root;
  };
})();
