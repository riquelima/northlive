/* Shared preview polish for the novastelas mockups: soft tap sound, an
   iOS-like slide between screens, and a glass pill that travels between
   navbar items. No dependencies. */
(() => {
  const reduceMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;

  const NAV_ORDER = [
    "agenda.html",
    "semana.html",
    "alertas.html",
    "financeiro.html",
    "qualidade.html",
  ];
  const DEPTH = {
    "login.html": 0,
    "agenda.html": 0,
    "semana.html": 0,
    "alertas.html": 0,
    "financeiro.html": 0,
    "qualidade.html": 0,
    "configura_es.html": 1,
    "equipes_escalas.html": 2,
    "usuarios_com_acesso.html": 2,
  };

  let sharedCtx = null;

  function getAudioContext() {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    try {
      if (navigator.audioSession && navigator.audioSession.type !== "ambient") {
        navigator.audioSession.type = "ambient";
      }
    } catch {
      /* browsers that restrict audioSession */
    }
    if (!sharedCtx || sharedCtx.state === "closed") {
      try {
        sharedCtx = new Ctor();
      } catch {
        return null;
      }
    }
    return sharedCtx;
  }

  function playTap() {
    const ctx = getAudioContext();
    if (!ctx) return;
    const run = () => {
      const now = ctx.currentTime;

      const bodyOsc = ctx.createOscillator();
      const bodyGain = ctx.createGain();
      bodyOsc.type = "sine";
      bodyOsc.frequency.setValueAtTime(680, now);
      bodyOsc.frequency.exponentialRampToValueAtTime(240, now + 0.014);
      bodyGain.gain.setValueAtTime(0.0001, now);
      bodyGain.gain.linearRampToValueAtTime(0.055, now + 0.0015);
      bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.015);
      bodyOsc.connect(bodyGain);
      bodyGain.connect(ctx.destination);
      bodyOsc.start(now);
      bodyOsc.stop(now + 0.017);

      const clickOsc = ctx.createOscillator();
      const clickGain = ctx.createGain();
      clickOsc.type = "triangle";
      clickOsc.frequency.setValueAtTime(1600, now);
      clickOsc.frequency.exponentialRampToValueAtTime(720, now + 0.006);
      clickGain.gain.setValueAtTime(0.0001, now);
      clickGain.gain.linearRampToValueAtTime(0.022, now + 0.0008);
      clickGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.007);
      clickOsc.connect(clickGain);
      clickGain.connect(ctx.destination);
      clickOsc.start(now);
      clickOsc.stop(now + 0.009);
    };

    try {
      if (ctx.state === "suspended") {
        ctx.resume().then(run).catch(() => undefined);
        return;
      }
      run();
    } catch {
      /* ignore restricted audio */
    }
  }

  // iOS only allows audio inside a gesture: warm the context on pointerdown.
  document.addEventListener(
    "pointerdown",
    () => {
      const ctx = getAudioContext();
      if (ctx && ctx.state === "suspended") ctx.resume().catch(() => undefined);
    },
    { passive: true },
  );

  const style = document.createElement("style");
  style.textContent = `
    html { background: #031E29; }
    .overflow-x-auto {
      scrollbar-width: none;
      -ms-overflow-style: none;
      -webkit-overflow-scrolling: touch;
      overscroll-behavior-x: contain;
    }
    .overflow-x-auto::-webkit-scrollbar { display: none; }

    main { view-transition-name: nl-page; }
    nav a[aria-current="page"] { view-transition-name: nl-nav-pill; }

    ::view-transition-group(nl-nav-pill) {
      animation-duration: 340ms;
      animation-timing-function: cubic-bezier(0.22, 1, 0.36, 1);
    }
    ::view-transition-old(nl-page),
    ::view-transition-new(nl-page) {
      animation-duration: 300ms;
      animation-timing-function: cubic-bezier(0.22, 1, 0.36, 1);
    }
    :root[data-nav-dir="forward"]::view-transition-old(nl-page) { animation-name: nlVtOutLeft; }
    :root[data-nav-dir="forward"]::view-transition-new(nl-page) { animation-name: nlVtInRight; }
    :root[data-nav-dir="back"]::view-transition-old(nl-page) { animation-name: nlVtOutRight; }
    :root[data-nav-dir="back"]::view-transition-new(nl-page) { animation-name: nlVtInLeft; }
    @keyframes nlVtOutLeft { to { opacity: 0; transform: translateX(-16%); } }
    @keyframes nlVtInRight { from { opacity: 0; transform: translateX(22%); } }
    @keyframes nlVtOutRight { to { opacity: 0; transform: translateX(16%); } }
    @keyframes nlVtInLeft { from { opacity: 0; transform: translateX(-22%); } }

    nav a {
      transition: transform 170ms cubic-bezier(0.2, 0.8, 0.2, 1),
        background-color 170ms ease, color 170ms ease;
      -webkit-tap-highlight-color: transparent;
    }
    nav a:active { transform: scale(0.94); }

    @media (prefers-reduced-motion: reduce) {
      ::view-transition-group(*),
      ::view-transition-old(*),
      ::view-transition-new(*) { animation: none !important; }
      nav a { transition: none !important; }
    }
  `;
  document.head.appendChild(style);

  function fileOf(href) {
    try {
      return new URL(href, window.location.href).pathname.split("/").pop() || "";
    } catch {
      return "";
    }
  }

  function directionFor(from, to) {
    const fromDepth = DEPTH[from] ?? 0;
    const toDepth = DEPTH[to] ?? 0;
    if (toDepth > fromDepth) return "forward";
    if (toDepth < fromDepth) return "back";
    const fromIdx = NAV_ORDER.indexOf(from);
    const toIdx = NAV_ORDER.indexOf(to);
    if (fromIdx >= 0 && toIdx >= 0 && fromIdx !== toIdx) {
      return toIdx > fromIdx ? "forward" : "back";
    }
    return "forward";
  }

  const pageCache = new Map();
  let currentFile = fileOf(window.location.href);
  let navToken = 0;

  function prefetchPages() {
    const files = [
      ...new Set([
        ...NAV_ORDER,
        "login.html",
        "configura_es.html",
        "equipes_escalas.html",
        "usuarios_com_acesso.html",
      ]),
    ];
    for (const file of files) {
      if (file === currentFile || pageCache.has(file)) continue;
      fetch(new URL(file, window.location.href).href, { cache: "force-cache" })
        .then((res) => (res.ok ? res.text() : ""))
        .then((text) => {
          if (text) pageCache.set(file, text);
        })
        .catch(() => undefined);
    }
  }

  async function getPage(file, url) {
    if (pageCache.has(file)) return pageCache.get(file);
    const res = await fetch(url, { cache: "force-cache" });
    if (!res.ok) throw new Error("page fetch failed");
    const text = await res.text();
    pageCache.set(file, text);
    return text;
  }

  function initAll() {
    initWeekDays();
    initAgendaFilters();
    initLoginRoute();
    initSettingsRows();
    initConfirmButtons();
    initSyncButtons();
    initUsers();
    initSegmentedFilters();
    initSimpleActions();
    initForms();
  }

  async function navigateTo(href, options = {}) {
    const target = new URL(href, window.location.href);
    const to = fileOf(target.href);
    if (!to || to === currentFile) return;
    const from = currentFile;
    const dir = options.dir || directionFor(from, to);
    const token = ++navToken;

    let html;
    try {
      html = await getPage(to, target.href);
    } catch {
      window.location.href = target.href;
      return;
    }
    if (token !== navToken) return;

    const doc = new DOMParser().parseFromString(html, "text/html");
    const swap = () => {
      document.body.className = doc.body.className;
      document.body.innerHTML = doc.body.innerHTML;
      document.title = doc.title;
      currentFile = to;
      if (options.history !== "none") {
        window.history.pushState({ file: to }, "", target.href);
      }
      initAll();
      window.scrollTo(0, 0);
    };

    document.documentElement.dataset.navDir = dir;
    if (document.startViewTransition && !reduceMotion) {
      const transition = document.startViewTransition(swap);
      await transition.finished.catch(() => undefined);
    } else {
      swap();
      if (!reduceMotion) {
        const shell = document.querySelector("body > div");
        shell?.animate(
          [
            {
              opacity: 0.3,
              transform: `translateX(${dir === "back" ? "-14px" : "14px"})`,
            },
            { opacity: 1, transform: "translateX(0)" },
          ],
          { duration: 240, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
        );
      }
    }
    delete document.documentElement.dataset.navDir;
  }

  document.addEventListener("click", (event) => {
    const link = event.target.closest("a[href]");
    if (!link) return;
    if (
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      link.target === "_blank"
    ) {
      return;
    }
    const url = new URL(link.href, window.location.href);
    if (url.origin !== window.location.origin) return;
    if (!/\.html$/.test(url.pathname)) return;
    if (url.href === window.location.href) return;
    event.preventDefault();
    playTap();
    void navigateTo(url.href);
  });

  window.addEventListener("popstate", () => {
    void navigateTo(window.location.href, {
      history: "none",
      dir: directionFor(currentFile, fileOf(window.location.href)),
    });
  });

  prefetchPages();

  function showToast(text) {
    let el = document.getElementById("nl-preview-toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "nl-preview-toast";
      el.style.cssText =
        "position:fixed;top:16px;left:50%;transform:translateX(-50%);z-index:100;" +
        "padding:8px 16px;border-radius:9999px;background:rgba(17,63,82,.96);" +
        "color:#F4FAFD;font:600 11px -apple-system,system-ui,sans-serif;" +
        "border:1px solid rgba(29,100,128,.65);box-shadow:0 8px 24px rgba(0,10,16,.5);" +
        "transition:opacity .2s ease;opacity:1;pointer-events:none;white-space:nowrap";
      document.body.appendChild(el);
    }
    el.textContent = text;
    el.style.opacity = "1";
    clearTimeout(el._timer);
    el._timer = setTimeout(() => {
      el.style.opacity = "0";
    }, 1800);
  }

  function goTo(href) {
    const a = document.createElement("a");
    a.href = href;
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function initWeekDays() {
    const list = document.querySelector('section[aria-label="Próximos dias"]');
    const strip = list && list.previousElementSibling;
    if (!list || !strip || strip.querySelectorAll("button").length < 5) return;

    const chips = [...strip.querySelectorAll("button")];
    strip.classList.remove("grid", "grid-cols-7");
    strip.classList.add("flex", "overflow-x-auto", "items-stretch");
    chips.forEach((chip) => {
      chip.classList.add("shrink-0", "min-w-[46px]", "flex-1");
    });

    const activeIdx = Math.max(
      0,
      chips.findIndex((c) => /from-primary-soft/.test(c.className)),
    );
    const paint = (chip, active) => {
      chip.style.background = active
        ? "linear-gradient(180deg,#8DDDF0,#0EC0E0)"
        : "transparent";
      chip.style.color = active ? "#031E29" : "#9BB8C4";
      chip.style.boxShadow = active ? "0 1px 2px rgba(0,0,0,.35)" : "none";
      chip.setAttribute("aria-pressed", active ? "true" : "false");
    };
    chips.forEach((c) => paint(c, false));
    paint(chips[activeIdx], true);

    const articles = [...list.querySelectorAll(":scope > article")];
    const template = articles[0];
    let empty = null;

    chips.forEach((chip) => {
      const day = chip.querySelector("span:last-child")?.textContent?.trim();
      if (!day) return;
      chip.addEventListener("click", () => {
        chips.forEach((c) => paint(c, false));
        paint(chip, true);
        strip.scrollTo({
          left:
            chip.offsetLeft - strip.clientWidth / 2 + chip.offsetWidth / 2,
          behavior: "smooth",
        });

        let target = articles.find((a) =>
          new RegExp(`·\\s*${day}\\s+Dez`).test(a.innerText),
        );
        if (!target && template) {
          if (!empty) {
            empty = template.cloneNode(true);
            empty.querySelectorAll("h2").forEach((h) => {
              h.textContent = "";
            });
            empty.querySelectorAll("header p").forEach((p) => {
              p.textContent = "Sem agendamentos para este dia.";
            });
            empty.querySelectorAll("header span").forEach((s) => {
              s.textContent = "";
            });
            empty.querySelectorAll(".border-t").forEach((d) => d.remove());
          }
          empty.style.display = "";
          empty.querySelector("h2").textContent = `${day} Dez`;
          list.appendChild(empty);
          target = empty;
        }
        if (empty && target !== empty) empty.style.display = "none";
        if (!target) return;

        const top =
          target.getBoundingClientRect().top +
          window.scrollY -
          (document.querySelector("header")?.offsetHeight || 0) -
          12;
        window.scrollTo({ top, behavior: "smooth" });
        target.style.transition = "box-shadow .35s ease";
        target.style.boxShadow = "0 0 0 2px rgba(14,192,224,.45)";
        setTimeout(() => {
          target.style.boxShadow = "";
        }, 900);
      });
    });
  }

  function initAgendaFilters() {
    const labels = ["Todas", "Limpando", "A caminho", "Sem OTW"];
    const buttons = [...document.querySelectorAll("main button")].filter((b) =>
      labels.some((l) => b.innerText.trim().startsWith(l)),
    );
    const cards = [
      ...document.querySelectorAll('section[aria-label="Reservas de hoje"] article'),
    ];
    if (!buttons.length || !cards.length) return;

    const labelOf = (btn) => btn.innerText.replace(/\s*\(\d+\)$/, "").trim();
    const paint = (btn, active) => {
      btn.style.background = active
        ? "linear-gradient(90deg,#8DDDF0,#0EC0E0)"
        : "rgba(17,63,82,.6)";
      btn.style.color = active ? "#031E29" : "#9BB8C4";
      btn.style.borderColor = active ? "transparent" : "rgba(29,100,128,.45)";
    };
    const counts = () => {
      const out = { Todas: cards.length, Limpando: 0, "A caminho": 0, "Sem OTW": 0 };
      for (const card of cards) {
        const text = card.innerText;
        if (/Limpando/.test(text)) out.Limpando++;
        if (/A caminho/.test(text)) out["A caminho"]++;
        if (!/A caminho|On the way/.test(text)) out["Sem OTW"]++;
      }
      return out;
    };
    const refresh = () => {
      const c = counts();
      buttons.forEach((b) => {
        const l = labelOf(b);
        const span = b.querySelector("span") || b;
        span.textContent = `${l} (${c[l] ?? 0})`;
        paint(b, b.dataset.active === "1");
      });
    };

    buttons.forEach((btn, idx) => {
      btn.dataset.active = idx === 0 ? "1" : "0";
      btn.addEventListener("click", () => {
        buttons.forEach((b) => {
          b.dataset.active = "0";
        });
        btn.dataset.active = "1";
        const label = labelOf(btn);
        let shown = 0;
        for (const card of cards) {
          const text = card.innerText;
          const show =
            label === "Todas" ||
            (label === "Limpando" && /Limpando/.test(text)) ||
            (label === "A caminho" && /A caminho/.test(text)) ||
            (label === "Sem OTW" && !/A caminho|On the way/.test(text));
          card.style.display = show ? "" : "none";
          if (show) shown++;
        }
        let empty = document.getElementById("nl-filter-empty");
        if (!empty) {
          empty = document.createElement("p");
          empty.id = "nl-filter-empty";
          empty.textContent = "Nenhuma reserva neste filtro.";
          empty.style.cssText =
            "padding:16px;text-align:center;color:#9BB8C4;font:500 13px -apple-system,system-ui,sans-serif";
          cards[0].parentElement.appendChild(empty);
        }
        empty.style.display = shown ? "none" : "block";
        const strip = btn.parentElement;
        strip.scrollTo({
          left: btn.offsetLeft - strip.clientWidth / 2 + btn.offsetWidth / 2,
          behavior: "smooth",
        });
        refresh();
      });
    });
    refresh();
  }

  function initLoginRoute() {
    if (!/login\.html$/.test(window.location.pathname)) return;
    const form = document.querySelector("form");
    if (!form) return;
    form.dataset.nlBound = "1";
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      goTo("agenda.html");
    });
  }

  function initSettingsRows() {
    if (!/configura_es\.html$/.test(window.location.pathname)) return;
    const rows = [...document.querySelectorAll("main section.divide-y > div")];
    const find = (text) => rows.find((r) => r.innerText.includes(text));
    const linkRow = (row, href) => {
      if (!row) return;
      row.style.cursor = "pointer";
      row.setAttribute("role", "link");
      row.tabIndex = 0;
      const go = () => goTo(href);
      row.addEventListener("click", go);
      row.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          go();
        }
      });
    };
    linkRow(find("Equipes & Escalas"), "equipes_escalas.html");
    linkRow(find("Usuários com Acesso"), "usuarios_com_acesso.html");

    const notif = find("Notificações em Tempo Real");
    if (notif) {
      notif.style.cursor = "pointer";
      notif.addEventListener("click", () => {
        const badge = notif.querySelector("span");
        if (!badge) return;
        const on = badge.textContent.trim() === "Ativadas";
        badge.textContent = on ? "Desativadas" : "Ativadas";
        badge.className = on
          ? "inline-flex items-center px-2.5 py-0.5 rounded-full bg-surface-container-high text-on-surface-variant font-label text-label-sm"
          : "inline-flex items-center px-2.5 py-0.5 rounded-full bg-status-done text-on-status-done font-label text-label-sm";
      });
    }
  }

  function initConfirmButtons() {
    for (const btn of document.querySelectorAll("button")) {
      const initial = btn.textContent.trim();
      const isService = initial === "Confirmar serviço";
      if (!isService && initial !== "Confirmar") continue;
      btn.dataset.confirmed = "0";
      btn.setAttribute("aria-pressed", "false");
      btn.addEventListener("click", () => {
        const on = btn.dataset.confirmed === "1";
        btn.dataset.confirmed = on ? "0" : "1";
        btn.textContent = on
          ? isService
            ? "Confirmar serviço"
            : "Confirmar"
          : isService
            ? "Serviço confirmado"
            : "Confirmado";
        btn.style.background = on ? "" : "#1F9D5A";
        btn.style.color = on ? "" : "#fff";
        btn.style.borderColor = on ? "" : "#1F9D5A";
        btn.setAttribute("aria-pressed", on ? "false" : "true");
        document.dispatchEvent(new CustomEvent("nl-confirm-changed"));
      });
    }
  }

  function initSyncButtons() {
    const buttons = [...document.querySelectorAll("button")].filter(
      (b) =>
        /Sincronizar/.test(b.innerText) ||
        /Sincronizar/.test(b.getAttribute("aria-label") || ""),
    );
    for (const btn of buttons) {
      btn.addEventListener("click", () => {
        const icon = btn.querySelector(".material-symbols-outlined");
        if (icon) {
          icon.style.transition = "transform .7s ease";
          icon.style.transform = "rotate(360deg)";
          setTimeout(() => {
            icon.style.transition = "";
            icon.style.transform = "";
          }, 750);
        }
        showToast("Sincronizado agora");
      });
    }
  }

  function initUsers() {
    if (!/usuarios_com_acesso\.html$/.test(window.location.pathname)) return;
    const form = document.querySelector("form");
    const list = document.querySelector('section[aria-label="Usuários cadastrados"]');
    if (!form || !list) return;
    form.dataset.nlBound = "1";
    const heading = list.querySelector("h2");
    const container = list.querySelector("div");
    if (!container) return;

    const updateCount = () => {
      if (heading) {
        heading.textContent = `Acessos ativos (${container.querySelectorAll(":scope > div").length})`;
      }
    };
    const bindRemove = (btn) => {
      btn.addEventListener("click", () => {
        btn.parentElement?.remove();
        updateCount();
        showToast("Acesso removido");
      });
    };
    container.querySelectorAll("button").forEach(bindRemove);

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const email = form.querySelector('input[type="email"]')?.value.trim();
      if (!email) return;
      const lastRow = container.querySelector(":scope > div:last-child");
      const row = lastRow ? lastRow.cloneNode(true) : null;
      if (!row) return;
      const title = row.querySelector("p");
      if (title) title.textContent = email;
      const role = row.querySelectorAll("p")[1];
      if (role) role.textContent = "Conta da Equipe";
      row.querySelectorAll("button").forEach(bindRemove);
      container.appendChild(row);
      form.reset();
      updateCount();
      showToast("Acesso criado");
    });
    updateCount();
  }

  function initSegmentedFilters() {
    const groups = [...document.querySelectorAll("main div.grid.grid-cols-3")].filter(
      (g) => /Todos/.test(g.innerText) && /Pagos/.test(g.innerText),
    );
    for (const group of groups) {
      const buttons = [...group.querySelectorAll("button")];
      const cards = [];
      for (let el = group.nextElementSibling; el; el = el.nextElementSibling) {
        if (el.tagName === "ARTICLE") cards.push(el);
        else cards.push(...el.querySelectorAll("article"));
      }
      if (!buttons.length || !cards.length) continue;

      const isPaid = (card) => /Pago|Confirmado/.test(card.innerText);
      const paint = (btn, active) => {
        btn.style.background = active
          ? "linear-gradient(90deg,#8DDDF0,#0EC0E0)"
          : "transparent";
        btn.style.color = active ? "#031E29" : "#9BB8C4";
      };
      let current = 0;
      const apply = () => {
        const label = buttons[current]?.innerText.trim() || "Todos";
        let shown = 0;
        for (const card of cards) {
          const paid = isPaid(card);
          const show =
            label === "Todos" ||
            (label === "A receber" && !paid) ||
            (label === "Pagos" && paid);
          card.style.display = show ? "" : "none";
          if (show) shown++;
        }
        let empty = document.getElementById("nl-finance-empty");
        if (!empty) {
          empty = document.createElement("p");
          empty.id = "nl-finance-empty";
          empty.textContent = "Nenhum pagamento neste filtro.";
          empty.style.cssText =
            "padding:16px;text-align:center;color:#9BB8C4;font:500 13px -apple-system,system-ui,sans-serif";
          cards[cards.length - 1].parentElement.appendChild(empty);
        }
        empty.style.display = shown ? "none" : "block";
        buttons.forEach((b, i) => paint(b, i === current));
      };

      buttons.forEach((btn, idx) => {
        btn.addEventListener("click", () => {
          current = idx;
          apply();
        });
      });
      document.addEventListener("nl-confirm-changed", apply);
      apply();
    }
  }

  function initSimpleActions() {
    const save = [...document.querySelectorAll("button")].find(
      (b) => b.textContent.trim() === "Salvar",
    );
    if (save) save.addEventListener("click", () => showToast("Equipes salvas"));

    const send = [...document.querySelectorAll("button")].find((b) =>
      /Enviar Agora/.test(b.textContent),
    );
    if (send) {
      send.addEventListener("click", () => {
        const input = document.querySelector('textarea, input[type="text"]');
        if (input) input.value = "";
        showToast("Aviso enviado ao grupo");
      });
    }
  }

  function initForms() {
    for (const form of document.querySelectorAll("form")) {
      if (form.dataset.nlBound === "1") continue;
      form.dataset.nlBound = "1";
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        showToast("Salvo");
      });
    }
  }

  initAll();
})();
