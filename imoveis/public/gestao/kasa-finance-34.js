(function () {
  "use strict";

  const STORAGE_KEY = "gestao-casa:v1";
  const DOCUMENT_DB_NAME = "gestao-casa-files";
  const DOCUMENT_STORE_NAME = "documents";
  const MAX_PDF_SIZE = 10 * 1024 * 1024;
  const MONEY_FORMATTER = new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
  const DATE_FORMATTER = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" });
  const MONTH_FORMATTER = new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone: "UTC" });

  const modules = {
    dashboard: "Dashboard",
    investments: "Finanças · Investimentos",
    deposits: "Finanças · Aportes",
    withdrawals: "Finanças · Resgates",
    properties: "Cadastro de Imóveis",
    propertyOverview: "Visão geral dos imóveis",
    movements: "Movimentações",
    finance: "Finanças · Dashboard",
    financeIncome: "Finanças · Rendas",
    financeExpenses: "Finanças · Despesas",
    financeCategories: "Finanças · Categorias",
    maintenance: "Manutenções/Benfeitorias",
    documents: "Documentos",
    taxes: "Obrigações fiscais",
    contracts: "Contratos/Locações",
    reports: "Relatórios",
    people: "Pessoas e acessos",
    settings: "Configurações",
  };

  const localStorageAdapter = {
    load() {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      try {
        return JSON.parse(raw);
      } catch {
        return null;
      }
    },
    save(data) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    },
    clear() {
      localStorage.removeItem(STORAGE_KEY);
    },
  };

  const documentFileStore = {
    open() {
      return new Promise((resolve, reject) => {
        const request = indexedDB.open(DOCUMENT_DB_NAME, 1);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains(DOCUMENT_STORE_NAME)) {
            db.createObjectStore(DOCUMENT_STORE_NAME, { keyPath: "id" });
          }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    },
    async put(id, file) {
      if (state.remoteReady) {
        const response = await fetch(`/api/documents/${encodeURIComponent(id)}`, {
          method: "PUT",
          headers: { "content-type": "application/pdf" },
          body: file,
        });
        if (!response.ok) throw new Error(await responseError(response));
        return;
      }
      const db = await this.open();
      return new Promise((resolve, reject) => {
        const transaction = db.transaction(DOCUMENT_STORE_NAME, "readwrite");
        transaction.objectStore(DOCUMENT_STORE_NAME).put({
          id,
          blob: file,
          name: file.name,
          type: file.type || "application/pdf",
          size: file.size,
          updatedAt: new Date().toISOString(),
        });
        transaction.oncomplete = () => {
          db.close();
          resolve();
        };
        transaction.onerror = () => {
          db.close();
          reject(transaction.error);
        };
      });
    },
    async get(id) {
      if (state.remoteReady) {
        const response = await fetch(`/api/documents/${encodeURIComponent(id)}`, { cache: "no-store" });
        if (!response.ok) return null;
        const blob = await response.blob();
        return { id, blob, type: blob.type || "application/pdf", size: blob.size };
      }
      const db = await this.open();
      return new Promise((resolve, reject) => {
        const transaction = db.transaction(DOCUMENT_STORE_NAME, "readonly");
        const request = transaction.objectStore(DOCUMENT_STORE_NAME).get(id);
        request.onsuccess = () => resolve(request.result || null);
        request.onerror = () => reject(request.error);
        transaction.oncomplete = () => db.close();
      });
    },
  };

  const state = {
    activeModule: "dashboard",
    financeSource: "all",
    period: currentMonth(),
    data: migrateData(localStorageAdapter.load() || seedData()),
    remoteReady: false,
    profile: null,
    people: [],
    remoteSaveTimer: null,
    editRevision: 0,
    financeRequest: 0,
    dirty: false,
  };

  const content = document.querySelector("#content");
  const moduleTitle = document.querySelector("#module-title");
  const periodFilter = document.querySelector("#period-filter");
  const dialog = document.querySelector("#entity-dialog");
  const dialogForm = document.querySelector("#entity-form");
  const dialogTitle = document.querySelector("#dialog-title");
  const dialogEyebrow = document.querySelector("#dialog-eyebrow");
  const dialogBody = document.querySelector("#dialog-body");
  const dialogSubmit = document.querySelector("#dialog-submit");
  const storageStatus = document.querySelector("#storage-status");
  const accountSummary = document.querySelector("#account-summary");
  const accountName = document.querySelector("#account-name");
  const accountRole = document.querySelector("#account-role");

  let initialModule;
  try {
    initialModule = new URLSearchParams(window.parent.location.search).get("modulo");
  } catch { /* Cross-origin host uses the dashboard. */ }
  periodFilter.value = state.period;

  document.querySelectorAll(".nav-item[data-module]").forEach((button) => {
    button.addEventListener("click", () => {
      initialModule = null;
      state.activeModule = button.dataset.module;
      state.propertyReportId = null;
      state.financeSource = "all";
      render();
      refreshFinance();
    });
  });

  document.querySelector("#refresh-data").addEventListener("click", () => refreshSharedData(true));
  document.querySelector("#new-movement-top").addEventListener("click", () => openMovementDialog());
  periodFilter.addEventListener("change", () => {
    state.period = periodFilter.value || currentMonth();
    state.financeSource = "all";
    render();
    refreshFinance();
  });

  dialogForm.addEventListener("submit", (event) => {
    if (event.submitter?.value === "cancel") return;
    event.preventDefault();
    const handler = dialogForm.dataset.handler;
    if (dialogHandlers[handler]) dialogHandlers[handler](new FormData(dialogForm));
  });

  saveAndRender();
  connectSharedStorage();

  function privateAccess() {
    return state.remoteReady && state.profile?.role === "admin" && state.profile.status === "active";
  }
  function render() {
    const allowed = privateAccess();
    for (const id of ["invest-link", "deposit-link", "withdraw-link", "crypto-link"]) document.getElementById(id).style.display = allowed ? "" : "none";
    if (!allowed && ["investments","deposits","withdrawals"].includes(state.activeModule)) state.activeModule = "dashboard";
    const investing = state.activeModule === "investments";
    document.querySelector(".period-control").style.display = investing ? "none" : "";
    document.querySelector("#new-movement-top").style.display = (investing || ["deposits","withdrawals"].includes(state.activeModule)) ? "none" : "";
    moduleTitle.textContent = modules[state.activeModule];
    document.querySelectorAll(".nav-item[data-module]").forEach((button) => {
      const active = button.dataset.module === state.activeModule;
      button.classList.toggle("active", active);
      if (active && button.closest("details")) button.closest("details").open = true;
    });

    const renderers = {
      dashboard: renderDashboard,
      investments: () => window.kasaView(null),
      deposits: () => window.kasaView(null,"deposit",state.period),
      withdrawals: () => window.kasaView(null,"withdraw",state.period),
      properties: renderProperties,
      propertyOverview: renderPropertyOverview,
      movements: renderMovements,
      finance: renderFinance,
      financeIncome: () => renderFinanceEntries("Receita"),
      financeExpenses: () => renderFinanceEntries("Despesa"),
      financeCategories: renderFinanceCategories,
      maintenance: renderMaintenance,
      documents: renderDocuments,
      taxes: renderTaxes,
      contracts: renderContracts,
      reports: renderReports,
      people: renderPeople,
      settings: renderSettings,
    };

    content.innerHTML = "";
    content.append(renderers[state.activeModule]());
  }

  function renderDashboard() {
    const wrap = fragment();
    const monthMovements = filterByMonth(financialRows(), state.period);
    const consolidated = consolidatedProperties();
    const active = consolidated.filter((property) => !["Vendido/Inativo", "Fora do consolidado"].includes(property.status));
    const revenue = sum(monthMovements.filter((item) => item.type === "Receita"), "amount");
    const expenses = sum(monthMovements.filter((item) => item.type === "Despesa"), "amount");
    const equity = sum(active, "estimatedValue");
    const acquisition = sum(active, "acquisitionValue");
    const comparable = active.filter((property) => Number(property.acquisitionValue || 0) > 0);
    const comparableCurrent = sum(comparable, "estimatedValue");
    const appreciation = comparableCurrent - acquisition;
    const pendingDocs = state.data.documents.filter((document) => document.status !== "Regular").length;

    if (privateAccess()) wrap.append(window.kasaView(equity));
    wrap.append(patrimonyOverview(active, equity, acquisition, appreciation, comparable.length));
    wrap.append(
      summaryGrid([
        ["Receitas do mês", money(revenue), "Finanças e propriedades"],
        ["Despesas do mês", money(expenses), "Finanças e propriedades"],
        ["Resultado do mês", money(revenue - expenses), revenue - expenses >= 0 ? "Saldo positivo" : "Saldo negativo"],
        ["Documentos a acompanhar", String(pendingDocs), pendingDocs === 1 ? "Pendência documental" : "Pendências documentais"],
      ])
    );

    const charts = el("div", "dashboard-chart-grid");
    charts.append(cashFlowPanel(), periodBalancePanel(revenue, expenses));
    wrap.append(charts);
    return wrap;
  }

  function renderPropertyOverview() {
    const wrap = fragment();
    const active = consolidatedProperties().filter((property) => !["Vendido/Inativo", "Fora do consolidado"].includes(property.status));
    const monthMovements = filterByMonth(state.data.movements, state.period);
    wrap.append(sectionHeader("Visão geral dos imóveis", "Evolução patrimonial, movimentações do período e áreas documentais."));
    wrap.append(propertyEvolutionPanel(active));

    const details = el("div", "two-column");
    details.append(recentMovementsPanel(monthMovements), areaPanel());
    wrap.append(details);
    return wrap;
  }

  function renderProperties() {
    const selected = state.data.properties.find((property) => property.id === state.propertyReportId);
    if (selected) return renderPropertyReport(selected);
    const wrap = fragment();
    wrap.append(
      sectionHeader(
        "Cadastro de Imóveis",
        "Defina quais imóveis devem entrar no consolidado.",
        "Novo imóvel",
        () => openPropertyDialog()
      )
    );

    const grid = el("div", "property-grid");
    state.data.properties.forEach((property) => grid.append(propertyCard(property)));
    wrap.append(grid);
    return wrap;
  }

  function renderMovements() {
    return renderTableModule({
      title: "Movimentações",
      description: "Registre e consulte todos os fatos financeiros do imóvel: aluguéis, reformas, manutenções, impostos e outras receitas ou despesas.",
      button: "Nova movimentação",
      onClick: () => openMovementDialog(),
      empty: "Nenhuma movimentação cadastrada.",
      headers: ["Data", "Imóvel", "Tipo", "Categoria", "Descrição", "Valor", "Ações"],
      rows: state.data.movements.map((movement) => [
        date(movement.date),
        propertyName(movement.propertyId),
        movement.type,
        movement.category,
        movement.description,
        amountCell(movement.amount, movement.type === "Receita"),
        movementActions(movement),
      ]),
    });
  }

  function defaultFinanceCategories() {
    const groups = {
      Receita: ["Salário", "Criptos", "Aluguéis", "Serviços de TI", "Serviços de obras", "Serviços genéricos", "Arrendamentos", "Presente", "Missões militares", "Diárias", "Representações", "Doações"],
      Despesa: ["Cartões de crédito", "Saúde", "Comida", "Férias", "IA", "TI", "Gamers", "Mesada de filho", "Mesada da esposa", "Escola", "Cursos", "Dízimos e Ofertas", "Carro", "Imposto IPTU", "Impostos", "Taxas", "Lanches", "Materiais Escolares", "Transportes"],
    };
    return Object.entries(groups).flatMap(([type, names]) => names.map((name, index) => ({ id: `finance-category-${type}-${index}`, name, type })));
  }

  function financeCategoryName(id) {
    return state.data.financeCategories.find((item) => item.id === id)?.name || "Sem categoria";
  }

  // Each movement stays in its original collection, including when edited from Finance.
  function financialRows(source = "all") {
    const direct = source === "all" || source === "direct"
      ? state.data.financeEntries.map(record => ({ ...record, origin: "Finanças", record, property: false }))
      : [];
    if (source === "direct") return direct;
    const linked = state.data.movements
      .filter(record => source === "all" || source === "properties" || source === "property:" + record.propertyId)
      .map(record => ({ ...record, origin: propertyName(record.propertyId), record, property: true }));
    return direct.concat(linked);
  }

  async function refreshFinance() {
    const request = ++state.financeRequest;
    if (!state.activeModule.startsWith("finance") || !state.remoteReady || state.dirty) return;
    const revision = state.editRevision;
    try {
      const response = await fetch("/api/state", { cache: "no-store" });
      if (!response.ok) throw Error();
      const payload = await response.json();
      if (request !== state.financeRequest || revision !== state.editRevision ||
          state.dirty || dialog.open || !state.remoteReady ||
          payload.profile?.id !== state.profile?.id || !payload.data) return;
      state.data = migrateData(payload.data);
      state.profile = payload.profile;
      updateAccountUI();
      render();
      storageStatus.textContent = "Sincronizado com o Site";
      storageStatus.classList.add("synced");
      localStorageAdapter.save(state.data);
    } catch {
      if (request !== state.financeRequest || state.dirty) return;
      storageStatus.textContent = "Dados locais · confira a conexão e clique em Atualizar";
      storageStatus.classList.remove("synced");
    }
  }

  function financeFilter() {
    const bar = el("div", "section-header");
    const label = el("label", "period-control", "Origem");
    const select = el("select");
    select.id = "finance-source";
    select.style.maxWidth = "min(75vw, 380px)";
    select.append(new Option("Todas as origens", "all"), new Option("Finanças diretas", "direct"), new Option("Todos os imóveis", "properties"));
    for (const p of state.data.properties) select.add(new Option(p.name, "property:" + p.id));
    select.value = state.financeSource;
    if (!select.value) select.value = state.financeSource = "all";
    select.onchange = () => { state.financeSource = select.value; render(); };
    label.append(select);
    bar.append(label);
    if (state.financeSource !== "all") bar.append(button("Limpar filtro", "small-button", () => { state.financeSource = "all"; render(); }));
    return bar;
  }

  function renderFinance() {
    const wrap = fragment();
    wrap.append(sectionHeader("Dashboard financeiro", "O período no topo define o mês dos indicadores e o ano dos gráficos. As movimentações dos imóveis entram automaticamente. Registre cada valor uma única vez."), financeFilter());
    const combined = financialRows(state.financeSource);
    const entries = filterByMonth(combined, state.period);
    const income = sum(entries.filter((item) => item.type === "Receita"), "amount");
    const expenses = sum(entries.filter((item) => item.type === "Despesa"), "amount");
    wrap.append(summaryGrid([["Rendas do mês", money(income), "Receitas cadastradas"], ["Despesas do mês", money(expenses), "Despesas cadastradas"], ["Resultado do mês", money(income - expenses), "Antes de aportes e resgates"]]));
    if (privateAccess() && state.financeSource === "all") {
      wrap.append(window.kasaView(null,"cash",state.period,combined));
    } else if (privateAccess()) {
      wrap.append(el("p","form-note","Selecione Todas as origens para consultar o saldo livre do perfil."));
    }
    const year = Number(state.period.slice(0, 4));
    const series = financeYearSeries(combined, year);
    const totals = series[11];
    wrap.append(sectionHeader(`Acumulado de ${year}`, "Janeiro a dezembro · conforme a origem selecionada."));
    wrap.append(summaryGrid([["Receitas do ano", money(totals.accumulatedRevenue), "Total anual"], ["Despesas do ano", money(totals.accumulatedExpenses), "Total anual"], ["Resultado do ano", money(totals.accumulatedRevenue - totals.accumulatedExpenses), "Receitas menos despesas"]]));
    wrap.append(financeYearChart(series, year, false), financeYearChart(series, year, true));
    const actions = el("div", "document-actions");
    [["Rendas", "financeIncome"], ["Despesas", "financeExpenses"], ["Categorias", "financeCategories"]].forEach(([label, module]) => actions.append(button(label, "small-button", () => { state.activeModule = module; render(); refreshFinance(); })));
    wrap.append(actions);
    return wrap;
  }

  function financeYearSeries(entries, year) {
    let accumulatedRevenue = 0;
    let accumulatedExpenses = 0;
    return Array.from({ length: 12 }, (_, month) => {
      const key = `${year}-${String(month + 1).padStart(2, "0")}`;
      const items = entries.filter((item) => item.date?.slice(0, 7) === key);
      const revenue = sum(items.filter((item) => item.type === "Receita"), "amount");
      const expenses = sum(items.filter((item) => item.type === "Despesa"), "amount");
      accumulatedRevenue += revenue;
      accumulatedExpenses += expenses;
      return { label: MONTH_FORMATTER.format(new Date(Date.UTC(year, month, 1))), revenue, expenses, accumulatedRevenue, accumulatedExpenses };
    });
  }

  function financeYearChart(series, year, cumulative) {
    const title = cumulative ? `Acumulado mês a mês · ${year}` : `Receitas e despesas por mês · ${year}`;
    const panelEl = panel(title);
    const legend = el("div", "chart-legend");
    legend.append(chartLegendItem("Receitas", "revenue"), chartLegendItem("Despesas", "expense"));
    panelEl.querySelector(".panel-header").append(legend);
    const revenueKey = cumulative ? "accumulatedRevenue" : "revenue";
    const expenseKey = cumulative ? "accumulatedExpenses" : "expenses";
    const maximum = Math.max(...series.flatMap((item) => [item[revenueKey], item[expenseKey]]), 0);
    if (!maximum) panelEl.append(paragraph("Nenhuma receita ou despesa cadastrada neste ano."));
    const scroll = el("div", "finance-chart-scroll");
    const chart = el("div", "cash-flow-chart finance-year-chart");
    chart.setAttribute("role", "img");
    chart.setAttribute("aria-label", title);
    series.forEach((item) => {
      const group = el("div", "cash-flow-group");
      const bars = el("div", "cash-flow-bars");
      bars.append(chartBar(item[revenueKey], maximum, "revenue", `${item.label}: receitas ${money(item[revenueKey])}`), chartBar(item[expenseKey], maximum, "expense", `${item.label}: despesas ${money(item[expenseKey])}`));
      group.append(bars, el("span", "cash-flow-label", item.label));
      chart.append(group);
    });
    scroll.append(chart);
    const details = document.createElement("details");
    details.append(el("summary", "", "Ver valores por mês"));
    const tableWrap = el("div", "table-wrap");
    const table = document.createElement("table");
    const header = document.createElement("tr");
    ["Mês", "Receitas", "Despesas", "Saldo"].forEach((label) => header.append(el("th", "", label)));
    const thead = document.createElement("thead"); thead.append(header);
    const tbody = document.createElement("tbody");
    series.forEach((item) => {
      const row = document.createElement("tr");
      [item.label, money(item[revenueKey]), money(item[expenseKey]), money(item[revenueKey] - item[expenseKey])].forEach((value) => row.append(el("td", "", value)));
      tbody.append(row);
    });
    table.append(thead, tbody); tableWrap.append(table); details.append(tableWrap);
    panelEl.append(el("small", "chart-scale", `Escala máxima: ${money(maximum)}${cumulative ? " · soma desde janeiro até cada mês" : ""}`), scroll, details);
    return panelEl;
  }

  function renderFinanceEntries(type) {
    const filter = financeFilter();
    const entries = filterByMonth(financialRows(state.financeSource).filter((item) => item.type === type), state.period).slice().sort((a, b) => b.date.localeCompare(a.date));
    const wrap = fragment();
    wrap.append(filter);
    const propertyRows = entries.filter(item => item.property);
    const manualRows = entries.filter(item => !item.property);
    const count = rows => rows.length === 1 ? "1 lançamento" : rows.length + " lançamentos";
    wrap.append(summaryGrid([
      [type === "Receita" ? "Total de rendas no mês" : "Total de despesas no mês", money(sum(entries, "amount")), state.financeSource === "all" ? "Todas as origens" : "Origem filtrada"],
      ["Finanças diretas", money(sum(manualRows, "amount")), count(manualRows)],
      [type === "Receita" ? "Receitas dos imóveis" : "Despesas dos imóveis", money(sum(propertyRows, "amount")), count(propertyRows)]
    ]));
    wrap.append(renderTableModule({
      title: type === "Receita" ? "Rendas" : "Despesas", description: "Os lançamentos de imóveis estão vinculados a Propriedades. Alterações aqui também atualizam o imóvel.",
      button: type === "Receita" ? "Nova renda" : "Nova despesa", onClick: () => openFinanceEntryDialog(type),
      empty: "Nenhum lançamento neste mês.", headers: ["Data", "Origem", "Categoria", "Descrição", "Valor", "Ações"],
      rows: entries.map((item) => [
        date(item.date), item.origin,
        item.property ? item.category : financeCategoryName(item.categoryId),
        item.description, amountCell(item.amount, type === "Receita"),
        item.property ? movementActions(item.record) : financeActions(item.record)
      ]),
    }));
    return wrap;
  }

  function financeActions(item, category = false) {
    const actions = el("div", "document-actions");
    actions.append(button("Visualizar", "small-button", () => openDialog({
      handler: "", title: category ? "Visualizar categoria" : "Visualizar lançamento", eyebrow: "Finanças", submit: "",
      body: `<dl class="form-grid">${(category ? [["Nome", item.name], ["Tipo", item.type]] : [["Tipo", item.type], ["Data", date(item.date)], ["Categoria", financeCategoryName(item.categoryId)], ["Descrição", item.description], ["Valor", money(item.amount)]]).map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value || "-")}</dd></div>`).join("")}</dl>`,
    })));
    if (canEdit()) {
      actions.append(button("Editar", "small-button", () => category ? openFinanceCategoryDialog(item) : openFinanceEntryDialog(item.type, item)));
      actions.append(button("Excluir", "small-button", () => {
        if (!canEdit()) return;
        if (category && state.data.financeEntries.some((entry) => entry.categoryId === item.id)) {
          alert("Esta categoria possui lançamentos. Altere a categoria desses lançamentos antes de excluí-la."); return;
        }
        if (!confirm(`Excluir ${category ? "a categoria" : "o lançamento"} "${category ? item.name : item.description}"?`)) return;
        const key = category ? "financeCategories" : "financeEntries";
        state.data[key] = state.data[key].filter((entry) => entry.id !== item.id);
        saveAndRender();
      }));
    }
    return actions;
  }

  function renderFinanceCategories() {
    return renderTableModule({
      title: "Categorias", description: "Cadastre categorias de receitas e despesas. Categorias utilizadas ficam protegidas contra exclusão.",
      button: "Nova categoria", onClick: () => openFinanceCategoryDialog(), empty: "Nenhuma categoria cadastrada.",
      headers: ["Categoria", "Tipo", "Ações"],
      rows: state.data.financeCategories.map((item) => [item.name, item.type, financeActions(item, true)]),
    });
  }

  function openFinanceCategoryDialog(item = null) {
    openDialog({ handler: "financeCategory", context: item?.id || "", title: item ? "Editar categoria" : "Nova categoria", eyebrow: "Finanças", submit: "Salvar categoria",
      body: `<div class="form-grid">${field("Nome", "name", "text", item?.name || "", true)}${selectField("Tipo", "type", ["Receita", "Despesa"], item?.type || "Despesa")}</div>`,
    });
  }

  function openFinanceEntryDialog(type, item = null) {
    const categories = state.data.financeCategories.filter((category) => category.type === type);
    if (!categories.length) { alert("Cadastre uma categoria para este tipo de lançamento primeiro."); return; }
    const data = item || { date: `${state.period}-${today().slice(0, 7) === state.period ? today().slice(8) : "01"}`, categoryId: categories[0].id, amount: "", description: "" };
    openDialog({ handler: "financeEntry", context: item?.id || "", title: item ? "Editar lançamento" : type === "Receita" ? "Nova renda" : "Nova despesa", eyebrow: "Finanças", submit: "Salvar lançamento",
      body: `<input type="hidden" name="type" value="${type}"><div class="form-grid">${field("Data", "date", "date", data.date, true)}${selectField("Categoria", "categoryId", categories.map((category) => ({ value: category.id, label: category.name })), data.categoryId)}${field("Valor", "amount", "number", data.amount, true)}${field("Descrição", "description", "text", data.description, true)}</div>`,
    });
    dialogBody.querySelector('[name="amount"]').min = "0.01";
  }

  function renderMaintenance() {
    return renderTableModule({
      title: "Manutenções/Benfeitorias",
      description: "Manutenção e investimento ficam separados para relatório e valorização futura.",
      button: "Novo lançamento",
      onClick: () => openMaintenanceDialog(),
      empty: "Nenhuma manutenção ou benfeitoria cadastrada.",
      headers: ["Data", "Imóvel", "Tipo", "Descrição", "Valor", "Status"],
      rows: state.data.maintenance.map((item) => [
        date(item.date),
        propertyName(item.propertyId),
        item.kind,
        item.description,
        amountCell(item.amount, false),
        item.status,
      ]),
    });
  }

  function renderDocuments() {
    return renderTableModule({
      title: "Documentos",
      description: "Matrículas, escrituras, recibos, boletos e outros comprovantes em PDF por imóvel.",
      button: "Novo documento",
      onClick: () => openDocumentDialog(),
      empty: "Nenhum documento cadastrado.",
      headers: ["Imóvel", "Tipo", "Nome", "Data", "Status", "Arquivo PDF", "Ações"],
      rows: state.data.documents.map((item) => [
        propertyName(item.propertyId),
        item.kind,
        item.name,
        date(item.date),
        item.status,
        documentFileSummary(item),
        documentActions(item),
      ]),
    });
  }

  function renderTaxes() {
    return renderTableModule({
      title: "Obrigações fiscais",
      description: "Controle de IPTU, ITR, CCIR, taxas e vencimentos por imóvel.",
      button: "Nova obrigação",
      onClick: () => openTaxDialog(),
      empty: "Nenhuma obrigação fiscal cadastrada.",
      headers: ["Vencimento", "Imóvel", "Tributo", "Competência", "Valor", "Status"],
      rows: state.data.taxes.map((tax) => [
        date(tax.dueDate),
        propertyName(tax.propertyId),
        tax.kind,
        tax.year,
        amountCell(tax.amount, false),
        tax.status,
      ]),
    });
  }

  function renderContracts() {
    return renderTableModule({
      title: "Contratos/Locações",
      description: "Contratos ficam ligados ao imóvel e alimentam relatórios de receita.",
      button: "Novo contrato",
      onClick: () => openContractDialog(),
      empty: "Nenhum contrato cadastrado.",
      headers: ["Imóvel", "Pessoa/Empresa", "Tipo", "Início", "Fim", "Valor", "Status", "Contrato PDF"],
      rows: state.data.contracts.map((contract) => [
        propertyName(contract.propertyId),
        contract.party,
        contract.kind,
        date(contract.startDate),
        date(contract.endDate),
        amountCell(contract.amount, true),
        contract.status,
        contractActions(contract),
      ]),
    });
  }

  function renderReports() {
    const wrap = fragment();
    wrap.append(sectionHeader("Relatórios", "Selecione um imóvel para consultar todas as suas movimentações e os dados do cadastro, sem limitar ao mês do Dashboard."));
    if (!state.data.properties.length) {
      wrap.append(emptyState("Cadastre um imóvel para consultar seus relatórios."));
      return wrap;
    }
    const property = state.data.properties.find((item) => item.id === state.reportPropertyId) || state.data.properties[0];
    state.reportPropertyId = property.id;
    const reports = el("div", "two-column");
    const movementsPanel = panel("Movimentações do imóvel");
    const selector = el("div", "field");
    const label = el("label", "", "Escolher imóvel");
    label.htmlFor = "report-property";
    const select = document.createElement("select");
    select.id = "report-property";
    state.data.properties.forEach((item) => {
      const option = el("option", "", item.name);
      option.value = item.id;
      option.selected = item.id === property.id;
      select.append(option);
    });
    select.addEventListener("change", () => { state.reportPropertyId = select.value; render(); });
    selector.append(label, select);
    movementsPanel.append(selector);
    const movements = state.data.movements.filter((item) => item.propertyId === property.id).slice().sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
    const revenue = sum(movements.filter((item) => item.type === "Receita"), "amount");
    const expenses = sum(movements.filter((item) => item.type === "Despesa"), "amount");
    movementsPanel.append(paragraph(`${movements.length} movimentações · Receitas: ${money(revenue)} · Despesas: ${money(expenses)} · Saldo: ${money(revenue - expenses)}`));
    movementsPanel.append(renderTableModule({
      title: "Histórico completo", description: "Todas as datas cadastradas para o imóvel selecionado.",
      empty: "Nenhuma movimentação cadastrada para este imóvel.",
      headers: ["Data", "Tipo", "Categoria", "Descrição", "Valor"],
      rows: movements.map((item) => [date(item.date), item.type, item.category, item.description, amountCell(item.amount, item.type === "Receita")]),
    }));
    const detailsPanel = panel("Dados do imóvel");
    const details = el("dl", "report-property-details");
    [
      ["Nome", property.name], ["Tipo", property.type], ["Cidade/UF", property.city],
      ["Status patrimonial", property.status], ["Titularidade", property.ownership],
      ["Data de aquisição", property.acquisitionDate ? date(property.acquisitionDate) : "Não informada"],
      ["Valor de aquisição", property.acquisitionValue !== "" && property.acquisitionValue != null ? money(property.acquisitionValue) : "Não informado"],
      ["Valor estimado atual", property.estimatedValue !== "" && property.estimatedValue != null ? money(property.estimatedValue) : "Não informado"],
      ["Entra no patrimônio consolidado", property.includeInConsolidated ? "Sim" : "Não"],
      ["Observações", property.notes],
    ].forEach(([label, value]) => {
      details.append(el("dt", "", label), el("dd", "", value || "Não informado"));
    });
    detailsPanel.append(details);
    (property.images || []).filter((item) => item.dataUrl).forEach((item) => {
      const image = document.createElement("img");
      image.src = item.dataUrl;
      image.alt = `Imagem cadastrada de ${property.name}`;
      image.loading = "lazy";
      image.style.cssText = "width:100%;height:auto;border-radius:12px;margin-top:12px";
      detailsPanel.append(image);
    });
    reports.append(movementsPanel, detailsPanel);
    wrap.append(reports);
    return wrap;
  }

  function renderPeople() {
    const wrap = fragment();
    const canManage = state.profile?.role === "admin";
    wrap.append(
      sectionHeader(
        "Pessoas e acessos",
        "Cadastre quem pode consultar ou administrar o patrimônio da família.",
        canManage ? "Cadastrar pessoa" : "",
        canManage ? () => openPersonDialog() : null
      )
    );

    if (!state.remoteReady) {
      const notice = panel("Disponível na versão compartilhada");
      notice.append(
        paragraph(
          "O cadastro de acessos é protegido e fica disponível quando você entra na versão publicada do Kasa 360."
        )
      );
      wrap.append(notice);
      return wrap;
    }

    wrap.append(
      renderTableModule({
        title: "Usuários autorizados",
        description: canManage
          ? "O e-mail cadastrado deve ser o mesmo usado pela pessoa ao entrar."
          : "Seu perfil permite consultar os dados, sem alterar acessos.",
        empty: "Nenhuma pessoa cadastrada.",
        headers: ["Nome completo", "Login", "E-mail", "Telefone", "Perfil", "Status"],
        rows: state.people.map((person) => [
          person.fullName,
          person.login,
          person.email,
          person.phone || "-",
          badge(person.role === "admin" ? "Administrador" : "Consulta", person.role === "admin" ? "gold" : ""),
          badge(person.status === "active" ? "Ativo" : "Inativo", person.status === "active" ? "" : "muted"),
        ]),
      })
    );
    return wrap;
  }

  function renderSettings() {
    const wrap = fragment();
    wrap.append(sectionHeader("Configurações", "Exportação, importação e cópia de segurança dos dados."));

    const panelEl = panel(state.remoteReady ? "Dados compartilhados" : "Dados locais");
    const actions = el("div", "settings-actions");
    const exportButton = button("Exportar JSON", "primary-button", exportData);
    actions.append(exportButton);
    if (canEdit()) {
      actions.append(
        button("Importar JSON", "ghost-button", importData),
        button("Restaurar dados iniciais", "danger-button", resetData)
      );
    }
    panelEl.append(
      paragraph(
        state.remoteReady
          ? "Os dados estão sincronizados com o Site e podem ser consultados pelas pessoas autorizadas. Uma cópia local continua disponível neste navegador."
          : "Esta versão preserva o funcionamento local: os dados ficam salvos neste navegador até a conexão com o Site ficar disponível."
      ),
      actions
    );
    wrap.append(panelEl);

    const mapPanel = panel("Modelo preparado");
    const list = el("ul", "area-list");
    [
      "imoveis: status patrimonial, venda/inativação, valores e inclusão no consolidado",
      "imovel_imagens: até 3 imagens por imóvel, com uma capa e duas complementares",
      "areas_por_fonte: matrícula, CCIR, CAR e ITR sem sobrescrever informações",
      "movimentacoes: receitas e despesas individualizadas por imóvel",
      "documentos, obrigacoes_fiscais, contratos e manutencoes: registros vinculados ao imóvel",
      "pessoas_e_acessos: login, nome completo, e-mail, telefone, perfil e situação",
    ].forEach((item) => list.append(listItem(item, "")));
    mapPanel.append(list);
    wrap.append(mapPanel);
    return wrap;
  }

  function propertyCard(property) {
    const card = el("article", "property-card");
    const cover = el("div", "property-cover");
    const coverImage = property.images?.find((image) => image.role === "cover" && image.dataUrl);
    if (coverImage) {
      const img = document.createElement("img");
      img.src = coverImage.dataUrl;
      img.alt = `Imagem principal de ${property.name}`;
      cover.append(img);
    } else {
      cover.append(el("span", "", property.name));
    }

    const body = el("div", "property-body");
    const badges = el("div", "badge-row");
    badges.append(
      badge(property.status, property.includeInConsolidated ? "gold" : "muted"),
      badge(property.includeInConsolidated ? "Consolidado" : "Fora do consolidado")
    );

    const meta = el("div", "property-meta");
    meta.append(
      el("span", "", `${property.type} · ${property.city || "Localização a preencher"}`),
      el("span", "", `Valor estimado: ${money(property.estimatedValue)}`),
      el("span", "", `Titularidade: ${property.ownership}`)
    );

    const gallery = el("div", "gallery-strip");
    ["cover", "secondary", "third"].forEach((role, index) => {
      const slot = el("div", "gallery-slot");
      const image = property.images?.find((item) => item.role === role && item.dataUrl);
      if (image) {
        const img = document.createElement("img");
        img.src = image.dataUrl;
        img.alt = image.label;
        slot.append(img);
      } else {
        slot.textContent = index === 0 ? "Capa" : `Foto ${index + 1}`;
      }
      gallery.append(slot);
    });

    const actions = el("div", "card-actions");
    actions.append(button("Relatório", "small-button", () => {
      state.propertyReportId = property.id;
      render();
    }));
    if (canEdit()) {
      actions.append(
        button("Editar", "small-button", () => openPropertyDialog(property)),
        button("Vender/Inativar", "small-button", () => openSaleDialog(property))
      );
    }

    body.append(badges, el("h3", "", property.name), meta, gallery, actions);
    card.append(cover, body);
    return card;
  }

  function renderPropertyReport(property) {
    const wrap = fragment();
    wrap.append(button("Voltar aos imóveis", "small-button", () => {
      state.propertyReportId = null;
      render();
    }));
    wrap.append(sectionHeader(`Relatório · ${property.name}`, "Histórico completo deste imóvel, independente do mês selecionado."));
    const linked = (items) => items.filter((item) => item.propertyId === property.id);
    const movements = linked(state.data.movements).slice().sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    const revenue = sum(movements.filter((item) => item.type === "Receita"), "amount");
    const expenses = sum(movements.filter((item) => item.type === "Despesa"), "amount");
    wrap.append(summaryGrid([
      ["Entradas", money(revenue), "Todas as receitas lançadas"],
      ["Saídas", money(expenses), "Todas as despesas lançadas"],
      ["Saldo", money(revenue - expenses), "Entradas menos saídas"],
      ["Aluguéis recebidos", money(sum(movements.filter((item) => item.type === "Receita" && (item.category || "").toLocaleLowerCase("pt-BR") === "aluguel"), "amount")), "Receitas na categoria Aluguel"],
    ]));
    wrap.append(renderTableModule({
      title: "Movimentações · entradas e gastos", description: "Totais calculados somente pelas movimentações registradas.",
      empty: "Nenhuma movimentação registrada para este imóvel.",
      headers: ["Data", "Tipo", "Categoria", "Descrição", "Valor"],
      rows: movements.map((item) => [date(item.date), item.type, item.category, item.description, amountCell(item.amount, item.type === "Receita")]),
    }));
    wrap.append(renderTableModule({
      title: "Contratos e aluguéis", description: "Valores contratuais não representam recebimentos; registre os pagamentos em Movimentações.",
      empty: "Nenhum contrato registrado para este imóvel.",
      headers: ["Pessoa/Empresa", "Tipo", "Início", "Fim", "Valor mensal/contratual", "Status", "Contrato PDF"],
      rows: linked(state.data.contracts).map((item) => [item.party, item.kind, date(item.startDate), date(item.endDate), money(item.amount), item.status, contractActions(item)]),
    }));
    return wrap;
  }

  function recentPropertiesPanel() {
    const panelEl = panel("Imóveis consolidados");
    const list = el("ul", "report-list");
    consolidatedProperties().forEach((property) => {
      list.append(listItem(property.name, `${property.status} · ${money(property.estimatedValue)}`));
    });
    panelEl.append(list);
    return panelEl;
  }

  function patrimonyOverview(properties, currentValue, acquisitionValue, appreciation, comparableCount) {
    const overview = el("section", "patrimony-overview");
    const main = el("div", "patrimony-main");
    main.append(
      el("span", "patrimony-label", "Patrimônio consolidado atual"),
      el("strong", "patrimony-value", money(currentValue)),
      el("small", "", `${properties.length} imóveis ativos no consolidado`)
    );

    const details = el("div", "patrimony-details");
    details.append(
      patrimonyStat(
        "Valor de compra",
        money(acquisitionValue),
        `${comparableCount} de ${properties.length} imóveis informados`
      ),
      patrimonyStat(
        "Evolução comparável",
        comparableCount ? signedMoney(appreciation) : "Aguardando dados",
        comparableCount && acquisitionValue ? `${signedPercentage((appreciation / acquisitionValue) * 100)} sobre os valores informados` : "Preencha os valores de compra"
      ),
      patrimonyStat("Imóveis consolidados", String(properties.length), "Apenas imóveis incluídos no consolidado")
    );
    overview.append(main, details);
    return overview;
  }

  function patrimonyStat(label, value, hint) {
    const stat = el("div", "patrimony-stat");
    stat.append(el("span", "", label), el("strong", "", value), el("small", "", hint));
    return stat;
  }

  function cashFlowPanel() {
    const panelEl = panel("Receitas e despesas · 6 meses");
    const series = monthlyCashFlowSeries(6);
    const maximum = Math.max(...series.flatMap((item) => [item.revenue, item.expenses]), 0);
    const legend = el("div", "chart-legend");
    legend.append(chartLegendItem("Receitas", "revenue"), chartLegendItem("Despesas", "expense"));
    panelEl.querySelector(".panel-header").append(legend);

    if (!maximum) {
      panelEl.append(emptyState("Nenhuma receita ou despesa nos últimos seis meses."));
      return panelEl;
    }

    const chart = el("div", "cash-flow-chart");
    chart.setAttribute("role", "img");
    chart.setAttribute("aria-label", "Comparação de receitas e despesas dos últimos seis meses");
    series.forEach((item) => {
      const group = el("div", "cash-flow-group");
      const bars = el("div", "cash-flow-bars");
      bars.append(
        chartBar(item.revenue, maximum, "revenue", `${item.label}: receitas ${money(item.revenue)}`),
        chartBar(item.expenses, maximum, "expense", `${item.label}: despesas ${money(item.expenses)}`)
      );
      group.append(bars, el("span", "cash-flow-label", item.label));
      chart.append(group);
    });

    panelEl.append(el("small", "chart-scale", `Maior movimento: ${money(maximum)}`), chart);
    return panelEl;
  }

  function periodBalancePanel(revenue, expenses) {
    const panelEl = panel("Composição do mês");
    const total = revenue + expenses;
    const revenueShare = total ? (revenue / total) * 100 : 0;
    const donut = el("div", "balance-donut");
    donut.style.background = total
      ? `conic-gradient(var(--forest-600) 0 ${revenueShare}%, var(--gold-500) ${revenueShare}% 100%)`
      : "var(--line)";
    donut.setAttribute("role", "img");
    donut.setAttribute("aria-label", total ? `Receitas ${Math.round(revenueShare)} por cento e despesas ${Math.round(100 - revenueShare)} por cento` : "Sem movimentações no mês");

    const center = el("div", "balance-center");
    center.append(el("span", "", "Resultado"), el("strong", revenue - expenses >= 0 ? "positive" : "negative", money(revenue - expenses)));
    donut.append(center);

    const values = el("div", "balance-values");
    values.append(
      balanceValue("Receitas", money(revenue), "revenue"),
      balanceValue("Despesas", money(expenses), "expense"),
      balanceValue("Margem do mês", revenue ? signedPercentage(((revenue - expenses) / revenue) * 100) : "Sem receitas", "result")
    );
    const body = el("div", "balance-layout");
    body.append(donut, values);
    panelEl.append(body);
    return panelEl;
  }

  function propertyEvolutionPanel(properties) {
    const panelEl = panel("Evolução por imóvel");
    const description = el("p", "panel-description", "Compare o valor de compra com o valor atual de cada imóvel consolidado.");
    panelEl.querySelector(".panel-header").append(description);

    const list = el("div", "asset-list");
    const header = el("div", "asset-row asset-header");
    ["Imóvel", "Compra", "Valor atual", "Evolução"].forEach((label) => header.append(el("span", "", label)));
    list.append(header);

    properties.forEach((property) => {
      const purchase = Number(property.acquisitionValue || 0);
      const current = Number(property.estimatedValue || 0);
      const delta = current - purchase;
      const row = el("div", "asset-row");
      const identity = el("div", "asset-identity");
      identity.append(el("strong", "", property.name), el("small", "", property.status));
      row.append(
        identity,
        el("span", purchase ? "" : "value-missing", purchase ? money(purchase) : "Não informado"),
        el("strong", "asset-current", money(current)),
        el("span", purchase ? (delta >= 0 ? "asset-positive" : "asset-negative") : "value-missing", purchase ? `${signedMoney(delta)} · ${signedPercentage((delta / purchase) * 100)}` : "Aguardando compra")
      );
      list.append(row);
    });

    const totalPurchase = sum(properties, "acquisitionValue");
    const comparable = properties.filter((property) => Number(property.acquisitionValue || 0) > 0);
    const comparableCurrent = sum(comparable, "estimatedValue");
    const footer = el("div", "asset-row asset-total");
    footer.append(
      el("strong", "", "Total consolidado"),
      el("strong", "", money(totalPurchase)),
      el("strong", "", money(sum(properties, "estimatedValue"))),
      el("strong", "", totalPurchase ? `${signedMoney(comparableCurrent - totalPurchase)} · ${signedPercentage(((comparableCurrent - totalPurchase) / totalPurchase) * 100)}` : "Aguardando valores")
    );
    list.append(footer);
    panelEl.append(list);
    return panelEl;
  }

  function monthlyCashFlowSeries(count) {
    const [year, month] = state.period.split("-").map(Number);
    const combined = financialRows();
    return Array.from({ length: count }, (_, index) => {
      const point = new Date(Date.UTC(year, month - count + index, 1));
      const key = `${point.getUTCFullYear()}-${String(point.getUTCMonth() + 1).padStart(2, "0")}`;
      const movements = filterByMonth(combined, key);
      return {
        key,
        label: MONTH_FORMATTER.format(point).replace(".", ""),
        revenue: sum(movements.filter((item) => item.type === "Receita"), "amount"),
        expenses: sum(movements.filter((item) => item.type === "Despesa"), "amount"),
      };
    });
  }

  function chartBar(value, maximum, modifier, label) {
    const bar = el("div", `cash-flow-bar ${modifier}`);
    bar.style.height = value ? `${Math.max(5, (value / maximum) * 100)}%` : "0";
    bar.title = label;
    bar.setAttribute("aria-label", label);
    return bar;
  }

  function chartLegendItem(label, modifier) {
    const item = el("span", "chart-legend-item");
    item.append(el("i", modifier), document.createTextNode(label));
    return item;
  }

  function balanceValue(label, value, modifier) {
    const item = el("div", "balance-value");
    const labelWrap = el("span", "");
    labelWrap.append(el("i", modifier), document.createTextNode(label));
    item.append(labelWrap, el("strong", "", value));
    return item;
  }

  function recentMovementsPanel(movements) {
    const panelEl = panel("Movimentações do período");
    if (!movements.length) {
      panelEl.append(emptyState("Nenhuma movimentação neste mês."));
      return panelEl;
    }
    const list = el("ul", "report-list");
    movements.slice(0, 6).forEach((movement) => {
      list.append(
        listItem(
          `${date(movement.date)} · ${propertyName(movement.propertyId)}`,
          `${movement.type} · ${movement.category} · ${money(movement.amount)}`
        )
      );
    });
    panelEl.append(list);
    return panelEl;
  }

  function areaPanel() {
    const property = state.data.properties.find(item => item.areaSources?.length) || state.data.properties[0];
    const panelEl = panel(property?.name || "Áreas documentais");
    const list = el("ul", "area-list");
    (property?.areaSources || []).forEach((area) => {
      list.append(listItem(area.source, `${area.value} ${area.unit} · ${area.note}`));
    });
    panelEl.append(
      paragraph(
        "A ficha aceita múltiplas áreas por fonte documental, sem substituir uma informação pela outra."
      ),
      list
    );
    return panelEl;
  }

  function renderTableModule(config) {
    const wrap = fragment();
    wrap.append(sectionHeader(config.title, config.description, config.button, config.onClick));
    if (!config.rows.length) {
      wrap.append(emptyState(config.empty));
      return wrap;
    }

    const tableWrap = el("div", "table-wrap");
    const table = document.createElement("table");
    const thead = document.createElement("thead");
    const headerRow = document.createElement("tr");
    config.headers.forEach((header) => headerRow.append(el("th", "", header)));
    thead.append(headerRow);
    const tbody = document.createElement("tbody");
    config.rows.forEach((row) => {
      const tr = document.createElement("tr");
      row.forEach((cell) => {
        const td = document.createElement("td");
        if (cell instanceof Node) td.append(cell);
        else td.textContent = cell || "-";
        tr.append(td);
      });
      tbody.append(tr);
    });
    table.append(thead, tbody);
    tableWrap.append(table);
    wrap.append(tableWrap);
    return wrap;
  }

  function documentFileSummary(item) {
    if (!item.fileId) return el("span", "file-empty", "Sem arquivo");
    const summary = el("div", "file-summary");
    summary.append(el("strong", "", item.fileName || "Documento.pdf"));
    summary.append(el("small", "", formatFileSize(item.fileSize)));
    return summary;
  }

  function contractActions(item) {
    const actions = el("div", "document-actions");
    if (item.fileId) {
      actions.append(button("Visualizar contrato", "small-button", () => openDocumentFile(item, false)));
    } else {
      actions.append(el("span", "file-empty", "Sem PDF anexado"));
    }
    if (canEdit()) actions.append(button(item.fileId ? "Editar contrato" : "Anexar PDF", "small-button", () => openContractDialog(item)));
    return actions;
  }

  function documentActions(item) {
    const actions = el("div", "document-actions");
    if (canEdit()) actions.append(button("Editar", "small-button", () => openDocumentDialog(item)));
    if (item.fileId) {
      actions.append(button("Visualizar documento", "small-button", () => openDocumentFile(item, false)));
      actions.append(button("Baixar", "small-button", () => openDocumentFile(item, true)));
    } else if (canEdit()) {
      actions.append(button("Anexar PDF", "small-button", () => openDocumentDialog(item)));
    }
    if (canEdit()) {
      actions.append(button("Excluir", "small-button", () => {
        if (!canEdit()) return;
        if (!confirm(`Excluir o documento "${item.name}" de ${propertyName(item.propertyId)}? Esta ação não pode ser desfeita.`)) return;
        state.data.documents = state.data.documents.filter((entry) => entry.id !== item.id);
        saveAndRender();
      }));
    }
    return actions;
  }

  async function openDocumentFile(item, download) {
    const previewWindow = download ? null : window.open("about:blank", "_blank");
    try {
      const storedFile = await documentFileStore.get(item.fileId);
      if (!storedFile?.blob) {
        previewWindow?.close();
        alert("O arquivo PDF não foi encontrado neste navegador.");
        return;
      }

      const url = URL.createObjectURL(storedFile.blob);
      if (download) {
        const link = document.createElement("a");
        link.href = url;
        link.download = item.fileName || storedFile.name || "documento.pdf";
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else if (previewWindow) {
        previewWindow.location.href = url;
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      } else {
        URL.revokeObjectURL(url);
        alert("O navegador bloqueou a abertura do PDF. Permita pop-ups para visualizar o arquivo.");
      }
    } catch {
      previewWindow?.close();
      alert("Não foi possível abrir o PDF neste navegador.");
    }
  }

  function openPropertyDialog(property = null) {
    openDialog({
      handler: "property",
      title: property ? "Editar imóvel" : "Novo imóvel",
      eyebrow: "Imóveis",
      submit: "Salvar imóvel",
      body: propertyForm(property),
      context: property?.id || "",
    });
  }

  function propertyForm(property) {
    const data = property || {
      name: "",
      type: "Casa",
      city: "",
      status: "Ativo",
      ownership: "Pessoa Física",
      acquisitionDate: "",
      acquisitionValue: "",
      estimatedValue: "",
      includeInConsolidated: true,
      notes: "",
      images: defaultImages(),
    };

    return `
      <div class="form-grid">
        ${field("Nome do imóvel", "name", "text", data.name, true)}
        ${selectField("Tipo", "type", ["Casa", "Apartamento", "Lote", "Loja", "Sítio", "Outro"], data.type)}
        ${field("Cidade/UF", "city", "text", data.city)}
        ${selectField("Status patrimonial", "status", ["Ativo", "Em regularização", "Posse a apurar", "Vendido/Inativo", "Fora do consolidado"], data.status)}
        ${selectField("Titularidade", "ownership", ["Pessoa Física", "Cônjuge", "Copropriedade", "Holding", "Espólio"], data.ownership)}
        ${field("Data de aquisição", "acquisitionDate", "date", data.acquisitionDate)}
        ${field("Valor de aquisição", "acquisitionValue", "number", data.acquisitionValue)}
        ${field("Valor estimado atual", "estimatedValue", "number", data.estimatedValue)}
        <label class="checkbox-field full"><input type="checkbox" name="includeInConsolidated" ${data.includeInConsolidated ? "checked" : ""}> Entra no patrimônio consolidado</label>
        <div class="field full">
          <label>Observações</label>
          <textarea name="notes">${escapeHtml(data.notes || "")}</textarea>
        </div>
      </div>
      <h3>Imagens do imóvel</h3>
      <div class="image-input-grid">
        ${imageUploader(data, "cover", "Imagem principal/capa")}
        ${imageUploader(data, "secondary", "Imagem complementar 1")}
        ${imageUploader(data, "third", "Imagem complementar 2")}
      </div>
    `;
  }

  function imageUploader(property, role, label) {
    const image = property.images?.find((item) => item.role === role);
    const preview = image?.dataUrl
      ? `<img src="${image.dataUrl}" alt="${escapeHtml(label)}">`
      : `<span>${escapeHtml(label)}</span>`;
    return `
      <label class="image-uploader">
        <strong>${escapeHtml(label)}</strong>
        <span class="image-preview" data-preview="${role}">${preview}</span>
        <input type="file" name="image-${role}" accept="image/*" data-image-input="${role}">
        <input type="hidden" name="image-current-${role}" value="${escapeHtml(image?.dataUrl || "")}">
      </label>
    `;
  }

  function movementActions(item) {
    const actions = el("div", "document-actions");
    actions.append(button("Visualizar", "small-button", () => openMovementDetails(item)));
    if (canEdit()) {
      actions.append(button("Editar", "small-button", () => openMovementDialog(item)));
      actions.append(button("Excluir", "small-button", () => {
        if (!canEdit() || !confirm(`Excluir a movimentação "${item.description}" de ${money(item.amount)} de Propriedades e Finanças? Esta ação não pode ser desfeita.`)) return;
        state.data.movements = state.data.movements.filter((movement) => movement.id !== item.id);
        saveAndRender();
      }));
    }
    return actions;
  }

  function openMovementDetails(item) {
    openDialog({
      handler: "", title: "Visualizar movimentação", eyebrow: "Receitas e despesas", submit: "",
      body: `<dl class="form-grid">${[
        ["Imóvel", propertyName(item.propertyId)], ["Tipo", item.type],
        ["Data", date(item.date)], ["Categoria", item.category],
        ["Valor", money(item.amount)], ["Descrição", item.description],
      ].map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value || "-")}</dd></div>`).join("")}</dl>`,
    });
  }

  function openMovementDialog(item = null) {
    const data = item || { propertyId: "", type: "Despesa", date: today(), category: "Manutenção", amount: "", description: "" };
    const categories = [...new Set(["Manutenção", "Reforma", "Benfeitoria/Investimento", "Energia", "Água", "IPTU", "ITR", "Impostos", "Taxas", "TLP", "Internet", "Limpeza", "Aluguel", data.category].filter(Boolean))];
    openDialog({
      handler: "movement",
      context: item?.id || "",
      title: item ? "Editar movimentação" : "Nova movimentação",
      eyebrow: "Receitas e despesas",
      submit: "Salvar movimentação",
      body: `
        <div class="form-grid">
          ${selectField("Imóvel", "propertyId", propertyOptions(), data.propertyId)}
          ${selectField("Tipo", "type", ["Receita", "Despesa"], data.type)}
          ${field("Data", "date", "date", data.date, true)}
          ${selectField("Categoria", "category", categories, data.category)}
          ${field("Valor", "amount", "number", data.amount, true)}
          ${field("Descrição", "description", "text", data.description, true)}
        </div>
      `,
    });
  }

  function openMaintenanceDialog() {
    openDialog({
      handler: "maintenance",
      title: "Nova manutenção/benfeitoria",
      eyebrow: "Manutenções",
      submit: "Salvar lançamento",
      body: `
        <div class="form-grid">
          ${selectField("Imóvel", "propertyId", propertyOptions(), "")}
          ${selectField("Tipo", "kind", ["Manutenção", "Benfeitoria/Investimento"], "Manutenção")}
          ${field("Data", "date", "date", today(), true)}
          ${field("Valor", "amount", "number", "", true)}
          ${selectField("Status", "status", ["Planejado", "Em andamento", "Concluído"], "Concluído")}
          ${field("Descrição", "description", "text", "", true)}
        </div>
      `,
    });
  }

  function openDocumentDialog(item = null) {
    openDialog({
      handler: "document",
      title: item ? "Editar documento" : "Novo documento",
      eyebrow: "Documentos",
      submit: "Salvar documento",
      context: item?.id || "",
      body: `
        <div class="form-grid">
          ${selectField("Imóvel", "propertyId", propertyOptions(), item?.propertyId || "")}
          ${selectField("Tipo", "kind", ["Matrícula", "Escritura", "Recibo", "Boleto", "CCIR", "CAR", "ITR", "Contrato", "Comprovante", "Outro"], item?.kind || "Matrícula")}
          ${field("Nome", "name", "text", item?.name || "", true)}
          ${field("Data", "date", "date", item?.date || today())}
          ${selectField("Status", "status", ["Regular", "Pendente", "A revisar", "Vencido"], item?.status || "Regular")}
          ${field("Observação", "notes", "text", item?.notes || "")}
          <div class="field full pdf-field">
            <label for="document-file">Arquivo PDF</label>
            <input id="document-file" name="documentFile" type="file" accept="application/pdf,.pdf">
            <small>${item?.fileName ? `Arquivo atual: ${escapeHtml(item.fileName)} (${formatFileSize(item.fileSize)})` : "Selecione um PDF de até 10 MB."}</small>
          </div>
        </div>
      `,
    });
  }

  function openTaxDialog() {
    openDialog({
      handler: "tax",
      title: "Nova obrigação fiscal",
      eyebrow: "Fiscal",
      submit: "Salvar obrigação",
      body: `
        <div class="form-grid">
          ${selectField("Imóvel", "propertyId", propertyOptions(), "")}
          ${selectField("Tributo/Obrigação", "kind", ["IPTU", "ITR", "CCIR", "Taxa", "Outro"], "ITR")}
          ${field("Competência", "year", "number", new Date().getFullYear(), true)}
          ${field("Vencimento", "dueDate", "date", today(), true)}
          ${field("Valor", "amount", "number", "", true)}
          ${selectField("Status", "status", ["A vencer", "Pago", "Vencido", "Isento"], "A vencer")}
        </div>
      `,
    });
  }

  function openContractDialog(item) {
    openDialog({
      handler: "contract",
      title: item ? "Editar contrato/locação" : "Novo contrato/locação",
      context: item?.id,
      eyebrow: "Contratos",
      submit: "Salvar contrato",
      body: `
        <div class="form-grid">
          ${selectField("Imóvel", "propertyId", propertyOptions(), item?.propertyId || "")}
          ${field("Pessoa/Empresa", "party", "text", item?.party || "", true)}
          ${selectField("Tipo", "kind", ["Aluguel", "Arrendamento", "Comodato", "Prestação de serviço", "Outro"], item?.kind || "Aluguel")}
          ${field("Início", "startDate", "date", item?.startDate || today(), true)}
          ${field("Fim", "endDate", "date", item?.endDate || "")}
          ${field("Valor mensal/contratual", "amount", "number", item?.amount ?? "", true)}
          ${selectField("Status", "status", ["Ativo", "Encerrado", "Em negociação"], item?.status || "Ativo")}
          <div class="field pdf-field">
            <label for="contract-file">Contrato em PDF (opcional)</label>
            <input id="contract-file" name="contractFile" type="file" accept="application/pdf,.pdf">
            <small>Máximo de 10 MB.${item?.fileId ? ` Arquivo atual: ${escapeHtml(item.fileName || "Contrato.pdf")}. Selecione outro PDF para substituí-lo.` : ""}</small>
          </div>
        </div>
      `,
    });
  }

  function openPersonDialog() {
    openDialog({
      handler: "person",
      title: "Cadastrar pessoa",
      eyebrow: "Pessoas e acessos",
      submit: "Liberar acesso",
      body: `
        <div class="form-grid">
          ${field("Login", "login", "text", "", true)}
          ${field("Nome completo", "fullName", "text", "", true)}
          ${field("E-mail", "email", "email", "", true)}
          ${field("Telefone", "phone", "tel", "")}
          ${selectField("Perfil de acesso", "role", [
            { value: "viewer", label: "Consulta" },
            { value: "admin", label: "Administrador" },
          ], "viewer")}
        </div>
        <p class="form-note">A pessoa deverá entrar com este mesmo e-mail. Não armazenamos senhas no Kasa 360.</p>
      `,
    });
  }

  function openSaleDialog(property) {
    openDialog({
      handler: "sale",
      title: `Vender/Inativar ${property.name}`,
      eyebrow: "Histórico patrimonial",
      submit: "Registrar sem apagar",
      context: property.id,
      body: `
        <div class="form-grid">
          ${field("Data da venda/inativação", "saleDate", "date", today(), true)}
          ${field("Valor de venda", "saleValue", "number", property.saleValue || "")}
          ${selectField("Novo status", "status", ["Vendido/Inativo", "Fora do consolidado", "Posse a apurar"], "Vendido/Inativo")}
          <div class="field full">
            <label>Observação histórica</label>
            <textarea name="notes">${escapeHtml(property.notes || "")}</textarea>
          </div>
        </div>
      `,
    });
  }

  function openDialog(config) {
    dialogForm.dataset.handler = config.handler;
    dialogForm.dataset.context = config.context || "";
    dialogTitle.textContent = config.title;
    dialogEyebrow.textContent = config.eyebrow;
    dialogSubmit.textContent = config.submit;
    dialogSubmit.hidden = !config.handler;
    dialogBody.innerHTML = config.body;
    dialogBody.querySelectorAll("[data-image-input]").forEach((input) => {
      input.addEventListener("change", () => previewImage(input));
    });
    dialog.showModal();
  }

  const dialogHandlers = {
    financeCategory(formData) {
      if (!canEdit()) return;
      const id = dialogForm.dataset.context || createId("finance-category");
      const name = stringValue(formData, "name").trim();
      const type = stringValue(formData, "type");
      if (!name || !["Receita", "Despesa"].includes(type)) return;
      if (state.data.financeCategories.some((item) => item.id !== id && item.type === type && item.name.toLocaleLowerCase("pt-BR") === name.toLocaleLowerCase("pt-BR"))) { alert("Já existe uma categoria com este nome e tipo."); return; }
      if (state.data.financeEntries.some((entry) => entry.categoryId === id && entry.type !== type)) { alert("Não é possível alterar o tipo de uma categoria que possui lançamentos."); return; }
      upsert(state.data.financeCategories, { id, name, type });
      closeDialogAndSave();
    },
    financeEntry(formData) {
      if (!canEdit()) return;
      const type = stringValue(formData, "type");
      const categoryId = stringValue(formData, "categoryId");
      const amount = numberValue(formData, "amount");
      const description = stringValue(formData, "description").trim();
      const date = stringValue(formData, "date");
      if (!Number.isFinite(amount) || amount <= 0 || !description || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !state.data.financeCategories.some((item) => item.id === categoryId && item.type === type)) { alert("Informe data, categoria, descrição e valor maior que zero."); return; }
      if (!dialogForm.dataset.context) state.financeSource = "all";
      upsert(state.data.financeEntries, { id: dialogForm.dataset.context || createId("finance-entry"), type, categoryId, amount, description, date });
      closeDialogAndSave();
    },
    async property(formData) {
      const id = dialogForm.dataset.context || createId("property");
      const previous = state.data.properties.find((property) => property.id === id);
      const images = await collectImages(formData, previous, id);
      const property = {
        id,
        slug: previous?.slug || slugify(formData.get("name")),
        name: stringValue(formData, "name"),
        type: stringValue(formData, "type"),
        city: stringValue(formData, "city"),
        status: stringValue(formData, "status"),
        ownership: stringValue(formData, "ownership"),
        acquisitionDate: stringValue(formData, "acquisitionDate"),
        acquisitionValue: numberValue(formData, "acquisitionValue"),
        estimatedValue: numberValue(formData, "estimatedValue"),
        includeInConsolidated: formData.get("includeInConsolidated") === "on",
        notes: stringValue(formData, "notes"),
        images,
        areaSources: previous?.areaSources || [],
        timeline: previous?.timeline || [],
      };

      upsert(state.data.properties, property);
      closeDialogAndSave();
    },
    movement(formData) {
      if (!canEdit()) return;
      const id = dialogForm.dataset.context || createId("movement");
      const previous = state.data.movements.find((item) => item.id === id);
      upsert(state.data.movements, {
        ...previous,
        id,
        propertyId: stringValue(formData, "propertyId"),
        type: stringValue(formData, "type"),
        date: stringValue(formData, "date"),
        category: stringValue(formData, "category"),
        amount: numberValue(formData, "amount"),
        description: stringValue(formData, "description"),
      });
      closeDialogAndSave();
    },
    maintenance(formData) {
      const item = {
        id: createId("maintenance"),
        propertyId: stringValue(formData, "propertyId"),
        kind: stringValue(formData, "kind"),
        date: stringValue(formData, "date"),
        amount: numberValue(formData, "amount"),
        status: stringValue(formData, "status"),
        description: stringValue(formData, "description"),
      };
      state.data.maintenance.unshift(item);
      state.data.movements.unshift({
        id: createId("movement"),
        propertyId: item.propertyId,
        type: "Despesa",
        date: item.date,
        category: item.kind,
        amount: item.amount,
        description: item.description,
      });
      closeDialogAndSave();
    },
    async document(formData) {
      const id = dialogForm.dataset.context || createId("document");
      const previous = state.data.documents.find((item) => item.id === id);
      const file = formData.get("documentFile");

      try {
        if (file?.size) {
          const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
          if (!isPdf) {
            alert("Selecione um arquivo no formato PDF.");
            return;
          }
          if (file.size > MAX_PDF_SIZE) {
            alert("O PDF deve ter no máximo 10 MB.");
            return;
          }
          await documentFileStore.put(id, file);
        }

        upsert(state.data.documents, {
          id,
          propertyId: stringValue(formData, "propertyId"),
          kind: stringValue(formData, "kind"),
          name: stringValue(formData, "name"),
          date: stringValue(formData, "date"),
          status: stringValue(formData, "status"),
          notes: stringValue(formData, "notes"),
          fileId: file?.size ? id : previous?.fileId || "",
          fileName: file?.size ? file.name : previous?.fileName || "",
          fileSize: file?.size ? file.size : previous?.fileSize || 0,
          fileType: file?.size ? "application/pdf" : previous?.fileType || "",
        });
        closeDialogAndSave();
      } catch {
        alert("Não foi possível salvar o PDF. Verifique o arquivo e tente novamente.");
      }
    },
    async person(formData) {
      try {
        const response = await fetch("/api/users", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            login: stringValue(formData, "login"),
            fullName: stringValue(formData, "fullName"),
            email: stringValue(formData, "email"),
            phone: stringValue(formData, "phone"),
            role: stringValue(formData, "role"),
          }),
        });
        if (!response.ok) throw new Error(await responseError(response));
        dialog.close();
        await loadPeople();
        render();
      } catch (error) {
        alert(error.message || "Não foi possível cadastrar esta pessoa.");
      }
    },
    tax(formData) {
      state.data.taxes.unshift({
        id: createId("tax"),
        propertyId: stringValue(formData, "propertyId"),
        kind: stringValue(formData, "kind"),
        year: stringValue(formData, "year"),
        dueDate: stringValue(formData, "dueDate"),
        amount: numberValue(formData, "amount"),
        status: stringValue(formData, "status"),
      });
      closeDialogAndSave();
    },
    async contract(formData) {
      const id = dialogForm.dataset.context || createId("contract");
      const previous = state.data.contracts.find((item) => item.id === id);
      const file = formData.get("contractFile");
      try {
        if (file?.size) {
          if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
            alert("Selecione um arquivo no formato PDF.");
            return;
          }
          if (file.size > MAX_PDF_SIZE) {
            alert("O PDF deve ter no máximo 10 MB.");
            return;
          }
          await documentFileStore.put(id, file);
        }
      upsert(state.data.contracts, {
        ...previous,
        id,
        propertyId: stringValue(formData, "propertyId"),
        party: stringValue(formData, "party"),
        kind: stringValue(formData, "kind"),
        startDate: stringValue(formData, "startDate"),
        endDate: stringValue(formData, "endDate"),
        amount: numberValue(formData, "amount"),
        status: stringValue(formData, "status"),
        fileId: file?.size ? id : previous?.fileId || "",
        fileName: file?.size ? file.name : previous?.fileName || "",
        fileSize: file?.size ? file.size : previous?.fileSize || 0,
        fileType: file?.size ? "application/pdf" : previous?.fileType || "",
      });
      closeDialogAndSave();
      } catch {
        alert("Não foi possível salvar o PDF do contrato. Verifique o arquivo e tente novamente.");
      }
    },
    sale(formData) {
      const property = state.data.properties.find((item) => item.id === dialogForm.dataset.context);
      if (!property) return;
      property.status = stringValue(formData, "status");
      property.saleDate = stringValue(formData, "saleDate");
      property.saleValue = numberValue(formData, "saleValue");
      property.includeInConsolidated = false;
      property.notes = stringValue(formData, "notes");
      property.timeline = property.timeline || [];
      property.timeline.unshift({
        date: property.saleDate,
        title: property.status,
        notes: `Registro histórico preservado. Valor informado: ${money(property.saleValue)}.`,
      });
      closeDialogAndSave();
    },
  };

  function closeDialogAndSave() {
    dialog.close();
    saveAndRender();
  }

  function saveAndRender() {
    localStorageAdapter.save(state.data);
    render();
    queueRemoteSave();
  }

  async function connectSharedStorage() {
    await refreshSharedData(false);
    if (state.remoteReady && initialModule) {
      const target = Array.from(document.querySelectorAll(".nav-item[data-module]"))
        .find(button => button.dataset.module === initialModule);
      if (target && !target.hidden && target.style.display !== "none") target.click();
    }
    if (state.remoteReady) await loadPeople();
    updateAccountUI();
    render();
  }

  async function refreshSharedData(showFeedback) {
    ++state.financeRequest;
    if (state.dirty) {
      if (showFeedback) {
        clearTimeout(state.remoteSaveTimer);
        try { await saveRemoteData(); } catch { alert("Não foi possível sincronizar as alterações locais."); }
      }
      return;
    }
    const revision = state.editRevision;
    try {
      const response = await fetch("/api/state", { cache: "no-store" });
      if (!response.ok) throw new Error(await responseError(response));
      const payload = await response.json();
      if (revision !== state.editRevision || state.dirty) return;
      state.remoteReady = true;
      state.profile = payload.profile;
      if (payload.data) {
        state.data = migrateData(payload.data);
        localStorageAdapter.save(state.data);
      } else {
        await saveRemoteData();
      }
      storageStatus.textContent = "Sincronizado com o Site";
      storageStatus.classList.add("synced");
      if (showFeedback) await loadPeople();
      updateAccountUI();
      render();
    } catch (error) {
      state.remoteReady = false;
      storageStatus.textContent = "Salvo neste navegador";
      storageStatus.classList.remove("synced");
      if (showFeedback) alert(error.message || "Não foi possível atualizar os dados compartilhados.");
      render();
    }
  }

  async function loadPeople() {
    const response = await fetch("/api/users", { cache: "no-store" });
    if (!response.ok) throw new Error(await responseError(response));
    const payload = await response.json();
    state.profile = payload.profile;
    state.people = payload.users || [];
    updateAccountUI();
  }

  function updateAccountUI() {
    const cryptoLink = document.getElementById("crypto-link");
    if (cryptoLink) cryptoLink.style.display = state.remoteReady && state.profile?.role === "admin" && state.profile.status === "active" ? "" : "none";
    if (!state.profile) {
      accountSummary.hidden = true;
      return;
    }
    accountSummary.hidden = false;
    accountName.textContent = state.profile.fullName;
    accountRole.textContent = state.profile.role === "admin" ? "Administrador" : "Consulta";
    document.querySelector("#new-movement-top").hidden = !canEdit();
  }

  function queueRemoteSave() {
    if (!state.remoteReady) return;
    state.dirty = true;
    ++state.editRevision;
    clearTimeout(state.remoteSaveTimer);
    state.remoteSaveTimer = setTimeout(() => {
      saveRemoteData().catch((error) => {
        storageStatus.textContent = "Alteração salva apenas neste navegador";
        storageStatus.classList.remove("synced");
        console.error(error);
      });
    }, 350);
  }

  async function saveRemoteData() {
    const revision = state.editRevision;
    const response = await fetch("/api/state", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(state.data),
    });
    if (!response.ok) throw new Error(await responseError(response));
    if (revision !== state.editRevision) return;
    state.dirty = false;
    storageStatus.textContent = "Sincronizado com o Site";
    storageStatus.classList.add("synced");
  }

  async function responseError(response) {
    try {
      const payload = await response.json();
      return payload.error || `Erro ${response.status}`;
    } catch {
      return `Erro ${response.status}`;
    }
  }

  function collectImages(formData, previous, propertyId) {
    const roles = [
      ["cover", "Imagem principal/capa"],
      ["secondary", "Imagem complementar 1"],
      ["third", "Imagem complementar 2"],
    ];

    return Promise.all(
      roles.map(async ([role, label]) => {
        const file = formData.get(`image-${role}`);
        const current = formData.get(`image-current-${role}`) || "";
        const previousImage = previous?.images?.find((image) => image.role === role);
        let dataUrl = current || previousImage?.dataUrl || "";
        if (file && file.size) {
          if (file.size > 8 * 1024 * 1024) throw new Error("Cada imagem deve ter no máximo 8 MB.");
          if (state.remoteReady) {
            const imageId = `${propertyId}-${role}`;
            const response = await fetch(`/api/images/${encodeURIComponent(imageId)}`, {
              method: "PUT",
              headers: { "content-type": file.type || "image/jpeg" },
              body: file,
            });
            if (!response.ok) throw new Error(await responseError(response));
            dataUrl = `/api/images/${encodeURIComponent(imageId)}?v=${Date.now()}`;
          } else {
            dataUrl = await readFileAsDataUrl(file);
          }
        }
        return { role, label, dataUrl };
      })
    );
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  }

  function previewImage(input) {
    const role = input.dataset.imageInput;
    const preview = dialogBody.querySelector(`[data-preview="${role}"]`);
    const file = input.files?.[0];
    if (!file || !preview) return;
    readFileAsDataUrl(file).then((dataUrl) => {
      preview.innerHTML = `<img src="${dataUrl}" alt="Prévia da imagem">`;
      const current = dialogBody.querySelector(`[name="image-current-${role}"]`);
      if (current) current.value = dataUrl;
    });
  }

  function exportData() {
    const blob = new Blob([JSON.stringify(state.data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `kasa-360-${today()}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function importData() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/json";
    input.addEventListener("change", () => {
      const file = input.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          state.data = JSON.parse(reader.result);
          saveAndRender();
        } catch {
          alert("Não foi possível importar este arquivo.");
        }
      };
      reader.readAsText(file);
    });
    input.click();
  }

  function resetData() {
    if (!confirm("Restaurar os dados iniciais do Kasa 360?")) return;
    localStorageAdapter.clear();
    state.data = migrateData(seedData());
    saveAndRender();
  }

  function seedData() {
    return {version:1, properties:[demoProperty("demo-01","Imóvel de exemplo","Casa","Cidade Exemplo",0)],
      movements:[],maintenance:[],documents:[],taxes:[],contracts:[]};
  }

  function demoProperty(id, name, type, city, value) {
    return {
      id,
      slug: slugify(name),
      name,
      type,
      city,
      status: "Ativo",
      ownership: "Pessoa Física",
      acquisitionDate: "",
      acquisitionValue: 0,
      estimatedValue: value,
      includeInConsolidated: true,
      notes: "Cadastro inicial aguardando documentação e valores reais.",
      images: defaultImages(),
      areaSources: [],
      timeline: [],
    };
  }

  function defaultImages() {
    return [
      { role: "cover", label: "Imagem principal/capa", dataUrl: "" },
      { role: "secondary", label: "Imagem complementar 1", dataUrl: "" },
      { role: "third", label: "Imagem complementar 2", dataUrl: "" },
    ];
  }

  function consolidatedProperties() {
    return state.data.properties.filter((property) => property.includeInConsolidated);
  }

  function filterByMonth(items, month) {
    return items.filter((item) => item.date?.startsWith(month));
  }

  function propertyName(id) {
    return state.data.properties.find((property) => property.id === id)?.name || "Imóvel não encontrado";
  }

  function propertyOptions() {
    return state.data.properties.map((property) => ({ value: property.id, label: property.name }));
  }

  function upsert(collection, item) {
    const index = collection.findIndex((entry) => entry.id === item.id);
    if (index >= 0) collection[index] = item;
    else collection.unshift(item);
  }

  function migrateData(data) {
    data.documents = data.documents || [];
    data.financeEntries = data.financeEntries || [];
    data.financeCategories = data.financeCategories || defaultFinanceCategories();
    if (!data.financeExpenseCategoriesV2) {
      const additions = defaultFinanceCategories().filter((item) => item.type === "Despesa").slice(9);
      additions.forEach((category) => {
        const exists = data.financeCategories.some((item) => item.type === category.type && item.name.toLocaleLowerCase("pt-BR") === category.name.toLocaleLowerCase("pt-BR"));
        if (!exists) data.financeCategories.push({ ...category, id: createId("finance-category") });
      });
      data.financeExpenseCategoriesV2 = true;
    }
    return data;
  }

  function sectionHeader(title, description, actionLabel, onClick) {
    const header = el("div", "section-header");
    const text = document.createElement("div");
    text.append(el("h2", "", title), el("p", "", description || ""));
    header.append(text);
    if (actionLabel && canEdit()) header.append(button(actionLabel, "primary-button", onClick));
    return header;
  }

  function canEdit() {
    return !state.remoteReady || state.profile?.role === "admin";
  }

  function summaryGrid(items) {
    const grid = el("div", "summary-grid");
    items.forEach(([label, value, hint]) => {
      const card = el("article", "metric-card");
      card.append(el("span", "", label), el("strong", "", value), el("small", "", hint));
      grid.append(card);
    });
    return grid;
  }

  function panel(title) {
    const panelEl = el("section", "panel");
    const header = el("div", "panel-header");
    header.append(el("h2", "", title));
    panelEl.append(header);
    return panelEl;
  }

  function listItem(left, right) {
    const li = document.createElement("li");
    li.append(el("span", "", left));
    if (right) li.append(el("strong", "", right));
    return li;
  }

  function badge(text, modifier = "") {
    return el("span", `badge ${modifier}`.trim(), text);
  }

  function paragraph(text) {
    return el("p", "muted-text", text);
  }

  function emptyState(text) {
    const template = document.querySelector("#empty-state-template").content.cloneNode(true);
    template.querySelector("span").textContent = text;
    return template;
  }

  function amountCell(amount, positive) {
    return el("span", positive ? "amount-positive" : "amount-negative", money(amount));
  }

  function field(label, name, type, value = "", required = false) {
    return `
      <div class="field">
        <label>${escapeHtml(label)}</label>
        <input name="${name}" type="${type}" value="${escapeHtml(String(value || ""))}" ${required ? "required" : ""} ${type === "number" ? 'step="0.01"' : ""}>
      </div>
    `;
  }

  function selectField(label, name, options, selected) {
    const normalized = options.map((option) =>
      typeof option === "string" ? { value: option, label: option } : option
    );
    return `
      <div class="field">
        <label>${escapeHtml(label)}</label>
        <select name="${name}" required>
          ${normalized
            .map(
              (option) =>
                `<option value="${escapeHtml(option.value)}" ${option.value === selected ? "selected" : ""}>${escapeHtml(option.label)}</option>`
            )
            .join("")}
        </select>
      </div>
    `;
  }

  function button(label, className, onClick) {
    const element = document.createElement("button");
    element.type = "button";
    element.className = className;
    element.textContent = label;
    element.addEventListener("click", onClick);
    return element;
  }

  function el(tag, className = "", text = "") {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== "") element.textContent = text;
    return element;
  }

  function fragment() {
    return document.createDocumentFragment();
  }

  function sum(items, key) {
    return items.reduce((total, item) => total + Number(item[key] || 0), 0);
  }

  function money(value) {
    return MONEY_FORMATTER.format(Number(value || 0));
  }

  function signedMoney(value) {
    const amount = Number(value || 0);
    if (!amount) return money(0);
    return `${amount > 0 ? "+" : "-"}${money(Math.abs(amount))}`;
  }

  function signedPercentage(value) {
    const amount = Number(value || 0);
    if (!Number.isFinite(amount)) return "-";
    return `${amount > 0 ? "+" : ""}${amount.toFixed(1).replace(".", ",")}%`;
  }

  function formatFileSize(value) {
    const bytes = Number(value || 0);
    if (!bytes) return "Tamanho não informado";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace(".", ",")} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
  }

  function date(value) {
    if (!value) return "-";
    return DATE_FORMATTER.format(new Date(`${value}T00:00:00Z`));
  }

  function today() {
    return new Date().toISOString().slice(0, 10);
  }

  function currentMonth() {
    return new Date().toISOString().slice(0, 7);
  }

  function createId(prefix) {
    return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  function stringValue(formData, key) {
    return String(formData.get(key) || "").trim();
  }

  function numberValue(formData, key) {
    return Number(formData.get(key) || 0);
  }

  function slugify(value) {
    return String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");
  }

  function escapeHtml(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }
})();
