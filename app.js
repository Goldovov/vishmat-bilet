/* Вышмат — Тренажёр к экзамену (PWA + Telegram Mini App) */
(() => {
  const STORAGE_KEY = 'vyshmat_progress_v1';
  const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;

  const TOPICS = {
    linalg: { name: 'Матрицы и СЛАУ', icon: '🔢' },
    vectors: { name: 'Векторы и пространства', icon: '🧭' },
    geom: { name: 'Аналит. геометрия', icon: '📐' },
    limits: { name: 'Пределы и непрерывность', icon: '∞' },
    deriv: { name: 'Производные и анализ', icon: '📈' },
  };

  const FC_CATS = {
    notes: '🔴 Из конспекта',
    exam: '★ Пометки экзамена',
    deriv: 'Таблица производных',
    all: 'Все',
    linalg: 'Линал',
    vectors: 'Векторы',
    geom: 'Геометрия',
    analysis: 'Матан',
    equiv: 'Пределы / Лопиталь',
  };

  const PRACTICE_BLOCKS = [
    { num: 1, title: 'Задание 1 · Матрицы и СЛАУ', icon: '🔢' },
    { num: 2, title: 'Задание 2 · Аналит. геометрия', icon: '📐' },
    { num: 3, title: 'Задание 3 · Пределы', icon: '∞' },
    { num: 4, title: 'Задание 4 · Производные и Лопиталь', icon: '📈' },
  ];

  // App state
  const state = {
    data: { theory: [], tickets: [], practiceTypes: [], facecontrol: [], cheatsheet: [] },
    tab: 'home',
    viewStack: [], // sub-views for back navigation
    fcCat: 'notes',
    fcIndex: 0,
    fcRevealed: false,
    fcExam: null, // { cards, idx, score, wrong: [], revealed }
    theoryFilter: 'all',
    theoryOnlyUnlearned: false,
    theorySearch: '',
    practiceBlock: 0, // 0 = all
    speakTimer: null,
    ticketTimer: null,
    progress: loadProgress(),
  };

  function defaultProgress() {
    return {
      mode: 5,
      theme: tg && tg.colorScheme ? tg.colorScheme : 'light',
      fc: {},
      theory: {},
      practice: {},
      solvedTasks: {},
      todayDate: todayStr(),
      todayCount: 0,
      streak: 1,
    };
  }

  function todayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  }

  function loadProgress() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultProgress();
      const parsed = JSON.parse(raw);
      const p = { ...defaultProgress(), ...parsed };
      if (p.todayDate !== todayStr()) {
        p.todayDate = todayStr();
        p.todayCount = 0;
      }
      return p;
    } catch {
      return defaultProgress();
    }
  }

  function saveProgress() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.progress));
    } catch {}
  }

  function bumpActivity() {
    const today = todayStr();
    if (state.progress.todayDate !== today) {
      state.progress.todayDate = today;
      state.progress.todayCount = 0;
      state.progress.streak = (state.progress.streak || 0) + 1;
    }
    state.progress.todayCount += 1;
    saveProgress();
  }

  function haptic(type = 'light') {
    try {
      if (tg && tg.HapticFeedback) {
        if (type === 'success' || type === 'error' || type === 'warning') {
          tg.HapticFeedback.notificationOccurred(type);
        } else {
          tg.HapticFeedback.impactOccurred(type);
        }
      }
    } catch {}
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.add('hidden'), 2200);
  }

  // Theme & Telegram init
  function applyTheme() {
    document.documentElement.setAttribute('data-theme', state.progress.theme);
    const btn = document.getElementById('btn-theme');
    if (btn) btn.textContent = state.progress.theme === 'dark' ? '☀️' : '🌙';
  }

  function initTelegram() {
    if (!tg) return;
    try {
      tg.ready();
      tg.expand();
      if (tg.BackButton) {
        tg.BackButton.onClick(() => goBack());
      }
    } catch {}
  }

  function syncBackButton() {
    const hasSub = state.viewStack.length > 0;
    const btn = document.getElementById('btn-back');
    if (btn) btn.classList.toggle('hidden', !hasSub);
    try {
      if (tg && tg.BackButton) {
        if (hasSub) tg.BackButton.show();
        else tg.BackButton.hide();
      }
    } catch {}
  }

  function pushView(view) {
    clearTimers();
    state.viewStack.push(view);
    syncBackButton();
    render();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function goBack() {
    clearTimers();
    if (state.viewStack.length > 0) {
      state.viewStack.pop();
      syncBackButton();
      render();
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }

  function clearTimers() {
    if (state.speakTimer) { clearInterval(state.speakTimer); state.speakTimer = null; }
    if (state.ticketTimer) { clearInterval(state.ticketTimer); state.ticketTimer = null; }
  }

  // Math & rich text rendering
  function escHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function formatRich(text) {
    if (!text) return '';
    let s = escHtml(text);
    // Bold **...**
    s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    // Images [IMG:media/image1.png]
    s = s.replace(/\[IMG:media\/([^\]]+)\]/g, (_, fname) =>
      `<img class="sol-img" src="media/practice/${fname}" alt="Решение" loading="lazy" onclick="window.__openImg('media/practice/${fname}')" />`
    );
    // Preserve newlines
    s = s.replace(/\n/g, '<br/>');
    return s;
  }

  function renderMath(root) {
    if (!root || !window.renderMathInElement) return;
    try {
      window.renderMathInElement(root, {
        delimiters: [
          { left: '$$', right: '$$', display: true },
          { left: '$', right: '$', display: false },
          { left: '\\(', right: '\\)', display: false },
          { left: '\\[', right: '\\]', display: true },
        ],
        throwOnError: false,
      });
    } catch {}
  }

  window.__openImg = (src) => {
    openModal('Решение (нажмите для закрытия)', `<img src="${src}" style="width:100%;border-radius:10px;background:#fff;padding:6px;" />`);
  };

  // Stats helpers
  function getStats() {
    const fcTotal = state.data.facecontrol.length || 1;
    const fcDone = state.data.facecontrol.filter((c) => state.progress.fc[c.id] === 3).length;

    const thTotal = state.data.theory.length || 1;
    const thDone = state.data.theory.filter((q) => state.progress.theory[q.id] === 3).length;

    const prList = state.data.practiceTypes.filter((p) => p.level <= state.progress.mode);
    const prTotal = prList.length || 1;
    const prDone = prList.filter((p) => state.progress.practice[p.id] === 3).length;

    const overall = Math.round(((fcDone / fcTotal) * 0.35 + (thDone / thTotal) * 0.35 + (prDone / prTotal) * 0.30) * 100);
    return { fcDone, fcTotal, thDone, thTotal, prDone, prTotal, overall };
  }

  function getTicketReadiness(ticket) {
    let score = 0;
    let max = 6;
    ticket.theoryIds.forEach((tid) => {
      const v = state.progress.theory[tid] || 0;
      if (v === 3) score += 1;
      else if (v === 2) score += 0.5;
    });
    ticket.tasks.forEach((t) => {
      const taskKey = `${ticket.num}-${t.num}`;
      const pv = state.progress.practice[t.typeId] || 0;
      if (state.progress.solvedTasks[taskKey] || pv === 3) score += 1;
      else if (pv === 2) score += 0.5;
    });
    const pct = Math.round((score / max) * 100);
    return { pct, level: pct >= 75 ? 'high' : pct >= 35 ? 'mid' : 'low' };
  }

  function getCountdownText() {
    const now = new Date();
    // Target: next Monday 09:00 and Thursday 09:00 relative to exam week
    const day = now.getDay(); // 0 Sun .. 6 Sat
    const daysToMon = (8 - day) % 7;
    const daysToThu = (11 - day) % 7;
    const mon = new Date(now);
    mon.setDate(now.getDate() + (daysToMon === 0 && now.getHours() >= 12 ? 7 : daysToMon));
    mon.setHours(9, 0, 0, 0);
    const diffMs = Math.max(0, mon - now);
    const d = Math.floor(diffMs / 86400000);
    const h = Math.floor((diffMs % 86400000) / 3600000);
    return { monText: d > 0 ? `${d} д ${h} ч` : `${h} ч`, daysToThu };
  }

  // Modal helpers
  function openModal(title, html) {
    document.getElementById('modal-title').textContent = title;
    const body = document.getElementById('modal-body');
    body.innerHTML = html;
    document.getElementById('modal').classList.remove('hidden');
    renderMath(body);
  }

  function closeModal() {
    document.getElementById('modal').classList.add('hidden');
  }

  // Topbar update
  function updateTopbar() {
    const modeNames = { 3: 'Режим на 3 (База)', 4: 'Режим на 4 (Уверенно)', 5: 'Режим на 5 (Максимум)' };
    document.getElementById('topbar-sub').textContent = `30 билетов · ${modeNames[state.progress.mode]}`;
  }

  // Main render dispatcher
  function render() {
    updateTopbar();
    const main = document.getElementById('main-content');
    document.querySelectorAll('.tab-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === state.tab);
    });

    if (state.viewStack.length > 0) {
      const top = state.viewStack[state.viewStack.length - 1];
      if (top.type === 'theoryDetail') renderTheoryDetail(main, top.id);
      else if (top.type === 'practiceDetail') renderPracticeDetail(main, top.id);
      else if (top.type === 'ticketSim') renderTicketSim(main, top.num);
      else if (top.type === 'blitz5') renderBlitz5(main, top);
      else if (top.type === 'morning') renderMorningMode(main);
    } else {
      if (state.tab === 'home') renderHome(main);
      else if (state.tab === 'facecontrol') renderFacecontrol(main);
      else if (state.tab === 'theory') renderTheoryList(main);
      else if (state.tab === 'practice') renderPracticeList(main);
      else if (state.tab === 'tickets') renderTicketsMap(main);
    }
    renderMath(main);
  }

  // ==================== 1. HOME ====================
  function renderHome(el) {
    const st = getStats();
    const cd = getCountdownText();
    const circ = 2 * Math.PI * 34;
    const dashOffset = circ * (1 - st.overall / 100);
    const mode = state.progress.mode;
    const readyTickets = state.data.tickets.filter((t) => getTicketReadiness(t).level === 'high').length;

    el.innerHTML = `
      <div class="card countdown">
        <div>
          <div style="font-size:12px;opacity:.85;font-weight:600;">1-я попытка · Понедельник</div>
          <div style="font-size:21px;font-weight:800;">До старта: ${cd.monText}</div>
          <div class="card-sub">Сегодня повторено: ${state.progress.todayCount} · Готово билетов: ${readyTickets}/30</div>
        </div>
        <div style="font-size:32px;">🎯</div>
      </div>

      <div class="card stack">
        <div class="row-between">
          <div class="card-title" style="margin:0;">Твоя цель на экзамене</div>
          <span class="badge badge-blue">Режим на ${mode}</span>
        </div>
        <div class="mode-switch">
          <button class="mode-card ${mode === 3 ? 'active' : ''}" data-set-mode="3">
            <div class="mode-grade">На 3</div>
            <div class="mode-desc">Определения + базовые задачи</div>
          </button>
          <button class="mode-card ${mode === 4 ? 'active' : ''}" data-set-mode="4">
            <div class="mode-grade">На 4</div>
            <div class="mode-desc">+ Теоремы, свойства, примеры</div>
          </button>
          <button class="mode-card ${mode === 5 ? 'active' : ''}" data-set-mode="5">
            <div class="mode-grade">На 5</div>
            <div class="mode-desc">+ Доказательства по шагам</div>
          </button>
        </div>
      </div>

      <div class="card stack">
        <div class="progress-hero">
          <div class="ring-wrap">
            <svg viewBox="0 0 84 84">
              <circle class="ring-bg" cx="42" cy="42" r="34"></circle>
              <circle class="ring-fg" cx="42" cy="42" r="34" stroke-dasharray="${circ}" stroke-dashoffset="${dashOffset}"></circle>
            </svg>
            <div class="ring-pct">${st.overall}%</div>
          </div>
          <div class="stack" style="flex:1;gap:8px;">
            <div class="bar-row">
              <div class="bar-head"><span>🚪 Фейсконтроль</span><span>${st.fcDone}/${st.fcTotal}</span></div>
              <div class="bar-track"><div class="bar-fill" style="width:${Math.round(st.fcDone/st.fcTotal*100)}%;background:var(--green);"></div></div>
            </div>
            <div class="bar-row">
              <div class="bar-head"><span>📖 Теория</span><span>${st.thDone}/${st.thTotal}</span></div>
              <div class="bar-track"><div class="bar-fill" style="width:${Math.round(st.thDone/st.thTotal*100)}%;background:var(--accent);"></div></div>
            </div>
            <div class="bar-row">
              <div class="bar-head"><span>✏️ Практика (типы)</span><span>${st.prDone}/${st.prTotal}</span></div>
              <div class="bar-track"><div class="bar-fill" style="width:${Math.round(st.prDone/st.prTotal*100)}%;background:var(--purple);"></div></div>
            </div>
          </div>
        </div>

        <button class="btn btn-primary" id="btn-smart-next">
          🚀 Что учить сейчас
        </button>
      </div>

      <div class="grid-2">
        <button class="card stack" style="text-align:left;cursor:pointer;" id="btn-blitz5">
          <div style="font-size:22px;">⚡</div>
          <div class="card-title" style="margin:0;font-size:14.5px;">Блиц на 5 минут</div>
          <div class="card-sub">10 слабых карточек для очереди или транспорта</div>
        </button>
        <button class="card stack" style="text-align:left;cursor:pointer;" id="btn-morning">
          <div style="font-size:22px;">🌅</div>
          <div class="card-title" style="margin:0;font-size:14.5px;">Утро перед экзаменом</div>
          <div class="card-sub">Только фейсконтроль и шпаргалки за 30 сек</div>
        </button>
      </div>

      <div class="card row-between">
        <div>
          <div style="font-weight:600;font-size:14px;">Сохранить / перенести прогресс</div>
          <div class="card-sub">Кодом-строкой на другой телефон</div>
        </div>
        <button class="btn btn-secondary btn-sm" id="btn-sync">Код</button>
      </div>
    `;

    el.querySelectorAll('[data-set-mode]').forEach((b) => {
      b.addEventListener('click', () => {
        state.progress.mode = Number(b.dataset.setMode);
        saveProgress();
        haptic('light');
        showToast(`Выбран режим «На ${state.progress.mode}»`);
        render();
      });
    });

    el.querySelector('#btn-smart-next').addEventListener('click', () => {
      haptic('medium');
      // Priority 1: facecontrol until 60%+
      const fcRatio = st.fcDone / st.fcTotal;
      if (fcRatio < 0.6) {
        state.tab = 'facecontrol';
        state.fcCat = 'notes';
        state.fcIndex = 0;
        state.fcRevealed = false;
        render();
        showToast('Сначала закроем фейсконтроль — без него не пустят!');
        return;
      }
      // Priority 2: unlearned theory
      const nextTh = state.data.theory.find((q) => (state.progress.theory[q.id] || 0) < 3);
      if (nextTh) {
        state.tab = 'theory';
        pushView({ type: 'theoryDetail', id: nextTh.id });
        return;
      }
      // Priority 3: unlearned practice
      const nextPr = state.data.practiceTypes.find((p) => p.level <= state.progress.mode && (state.progress.practice[p.id] || 0) < 3);
      if (nextPr) {
        state.tab = 'practice';
        pushView({ type: 'practiceDetail', id: nextPr.id });
        return;
      }
      // Priority 4: random ticket simulation
      const randNum = Math.floor(Math.random() * 30) + 1;
      state.tab = 'tickets';
      pushView({ type: 'ticketSim', num: randNum });
    });

    el.querySelector('#btn-blitz5').addEventListener('click', () => {
      haptic('light');
      const pool = [...state.data.facecontrol].sort((a, b) => (state.progress.fc[a.id] || 0) - (state.progress.fc[b.id] || 0));
      const picked = pool.slice(0, 10).sort(() => Math.random() - 0.5);
      pushView({ type: 'blitz5', cards: picked, idx: 0, score: 0, revealed: false });
    });

    el.querySelector('#btn-morning').addEventListener('click', () => {
      haptic('light');
      pushView({ type: 'morning' });
    });

    el.querySelector('#btn-sync').addEventListener('click', openSyncModal);
  }

  function openSyncModal() {
    const code = btoa(unescape(encodeURIComponent(JSON.stringify(state.progress))));
    openModal('Перенос прогресса', `
      <div class="card-sub">Скопируй этот код, чтобы перенести прогресс на другой телефон или браузер:</div>
      <textarea class="code-box" id="sync-export" readonly>${code}</textarea>
      <button class="btn btn-primary" id="btn-copy-code">📋 Скопировать код</button>
      <hr style="border:none;border-top:1px solid var(--border);margin:4px 0;" />
      <div class="card-sub">Или вставь код с другого устройства:</div>
      <textarea class="code-box" id="sync-import" placeholder="Вставь код сюда…"></textarea>
      <button class="btn btn-secondary" id="btn-apply-code">Загрузить прогресс</button>
    `);
    document.getElementById('btn-copy-code').onclick = () => {
      navigator.clipboard?.writeText(code);
      showToast('Код скопирован!');
    };
    document.getElementById('btn-apply-code').onclick = () => {
      try {
        const txt = document.getElementById('sync-import').value.trim();
        const obj = JSON.parse(decodeURIComponent(escape(atob(txt))));
        state.progress = { ...defaultProgress(), ...obj };
        saveProgress();
        applyTheme();
        closeModal();
        showToast('Прогресс восстановлен!');
        render();
      } catch {
        showToast('Неверный код прогресса');
      }
    };
  }

  // ==================== 2. FACECONTROL ====================
  function getFilteredFC() {
    const all = state.data.facecontrol;
    if (state.fcCat === 'notes') return all.filter((c) => c.fromNotes);
    if (state.fcCat === 'exam') return all.filter((c) => !!c.examMark);
    if (state.fcCat === 'all') return all;
    return all.filter((c) => c.cat === state.fcCat);
  }

  function renderFacecontrol(el) {
    if (state.fcExam) {
      renderFacecontrolExam(el);
      return;
    }
    const list = getFilteredFC();
    if (state.fcIndex >= list.length) state.fcIndex = 0;
    const card = list[state.fcIndex];
    const doneCount = list.filter((c) => state.progress.fc[c.id] === 3).length;

    el.innerHTML = `
      <div class="card row-between" style="background:var(--amber-soft);border-color:rgba(217,119,6,.3);">
        <div>
          <div style="font-weight:700;font-size:14.5px;">🚪 Вход в аудиторию (Экзамен)</div>
          <div class="card-sub">5 случайных вопросов подряд. Нужно 5 из 5!</div>
        </div>
        <button class="btn btn-amber btn-sm" id="btn-start-fc-exam">Сдать</button>
      </div>

      <div class="chips" id="fc-cats">
        ${Object.entries(FC_CATS).map(([k, v]) => `
          <button class="chip ${state.fcCat === k ? 'active' : ''}" data-cat="${k}">${v}</button>
        `).join('')}
      </div>

      <div class="row-between" style="padding:0 2px;">
        <span class="card-sub">Карточка ${state.fcIndex + 1} из ${list.length}</span>
        <span class="badge badge-green">Знаю: ${doneCount}/${list.length}</span>
      </div>

      ${card ? `
      <div class="card flashcard">
        <div class="row-between">
          <div class="row" style="gap:6px;flex-wrap:wrap;">
            ${card.examMark ? `<span class="badge badge-red">★ ${escHtml(card.examMark)}</span>` : ''}
            ${card.fromNotes ? `<span class="badge badge-blue">🔴 Конспект${card.photo ? ' · ' + escHtml(card.photo) : ''}</span>` : `<span class="badge">${FC_CATS[card.cat] || 'Доп.'}</span>`}
          </div>
          <span class="dot dot-${state.progress.fc[card.id] || 0}"></span>
        </div>
        <div class="fc-question">${formatRich(card.q)}</div>
        ${state.fcRevealed ? `
          <div class="fc-answer">${formatRich(card.a)}</div>
        ` : `
          <div class="card-sub" style="padding-top:10px;">Проговори ответ про себя, затем открой проверку.</div>
        `}
      </div>

      ${!state.fcRevealed ? `
        <button class="btn btn-primary" id="btn-fc-reveal">👁️ Показать ответ</button>
      ` : `
        <div class="grid-2">
          <button class="btn btn-soft-red" id="btn-fc-no">❌ Не знал</button>
          <button class="btn btn-green" id="btn-fc-yes">✅ Знал</button>
        </div>
      `}
      <div class="row-between">
        <button class="btn btn-secondary btn-sm" id="btn-fc-prev">← Пред.</button>
        <button class="btn btn-secondary btn-sm" id="btn-fc-shuffle">🔀 Перемешать</button>
        <button class="btn btn-secondary btn-sm" id="btn-fc-next">След. →</button>
      </div>
      ` : '<div class="card">Нет карточек в этой категории.</div>'}
    `;

    el.querySelector('#btn-start-fc-exam').onclick = () => {
      haptic('medium');
      const shuffled = [...state.data.facecontrol].sort(() => Math.random() - 0.5).slice(0, 5);
      state.fcExam = { cards: shuffled, idx: 0, score: 0, wrong: [], revealed: false };
      render();
    };

    el.querySelectorAll('[data-cat]').forEach((b) => {
      b.onclick = () => {
        state.fcCat = b.dataset.cat;
        state.fcIndex = 0;
        state.fcRevealed = false;
        render();
      };
    });

    if (card) {
      const rev = el.querySelector('#btn-fc-reveal');
      if (rev) rev.onclick = () => { state.fcRevealed = true; haptic('light'); render(); };
      const no = el.querySelector('#btn-fc-no');
      if (no) no.onclick = () => {
        state.progress.fc[card.id] = 1;
        bumpActivity();
        haptic('warning');
        state.fcIndex = (state.fcIndex + 1) % list.length;
        state.fcRevealed = false;
        render();
      };
      const yes = el.querySelector('#btn-fc-yes');
      if (yes) yes.onclick = () => {
        state.progress.fc[card.id] = 3;
        bumpActivity();
        haptic('success');
        state.fcIndex = (state.fcIndex + 1) % list.length;
        state.fcRevealed = false;
        render();
      };
      el.querySelector('#btn-fc-prev').onclick = () => {
        state.fcIndex = (state.fcIndex - 1 + list.length) % list.length;
        state.fcRevealed = false;
        render();
      };
      el.querySelector('#btn-fc-next').onclick = () => {
        state.fcIndex = (state.fcIndex + 1) % list.length;
        state.fcRevealed = false;
        render();
      };
      el.querySelector('#btn-fc-shuffle').onclick = () => {
        state.data.facecontrol.sort(() => Math.random() - 0.5);
        state.fcIndex = 0;
        state.fcRevealed = false;
        showToast('Карточки перемешаны');
        render();
      };
    }
  }

  function renderFacecontrolExam(el) {
    const ex = state.fcExam;
    if (ex.idx >= ex.cards.length) {
      const passed = ex.score === ex.cards.length;
      el.innerHTML = `
        <div class="card stack" style="text-align:center;padding:24px 16px;">
          <div style="font-size:48px;">${passed ? '🎉' : '😅'}</div>
          <div class="card-title" style="font-size:20px;">${passed ? 'Фейсконтроль пройден!' : 'Отправили доучивать!'}</div>
          <div class="card-sub" style="font-size:15px;">Результат: <strong>${ex.score} из ${ex.cards.length}</strong></div>
          <div class="card-sub">${passed ? 'Тебя пустили в аудиторию и выдали билет!' : 'Нужно ответить на все 5 без ошибок. Разбери промахи ниже:'}</div>
          <div class="grid-2" style="margin-top:8px;">
            <button class="btn btn-secondary" id="btn-ex-exit">К карточкам</button>
            <button class="btn btn-primary" id="btn-ex-retry">Ещё раз</button>
          </div>
        </div>
        ${ex.wrong.map((c) => `
          <div class="card stack">
            <div style="font-weight:700;color:var(--red);">❌ ${formatRich(c.q)}</div>
            <div>${formatRich(c.a)}</div>
          </div>
        `).join('')}
      `;
      el.querySelector('#btn-ex-exit').onclick = () => { state.fcExam = null; render(); };
      el.querySelector('#btn-ex-retry').onclick = () => {
        const shuffled = [...state.data.facecontrol].sort(() => Math.random() - 0.5).slice(0, 5);
        state.fcExam = { cards: shuffled, idx: 0, score: 0, wrong: [], revealed: false };
        render();
      };
      return;
    }

    const card = ex.cards[ex.idx];
    el.innerHTML = `
      <div class="row-between">
        <span class="badge badge-amber">🚪 Вход в аудиторию · Вопрос ${ex.idx + 1}/5</span>
        <button class="btn btn-secondary btn-sm" id="btn-ex-cancel">Выйти</button>
      </div>
      <div class="card flashcard">
        <div class="fc-question">${formatRich(card.q)}</div>
        ${ex.revealed ? `<div class="fc-answer">${formatRich(card.a)}</div>` : `<div class="card-sub">Отвечай вслух, как преподавателю у двери!</div>`}
      </div>
      ${!ex.revealed ? `
        <button class="btn btn-primary" id="btn-ex-rev">Показать правильный ответ</button>
      ` : `
        <div class="grid-2">
          <button class="btn btn-red" id="btn-ex-no">❌ Ошибся</button>
          <button class="btn btn-green" id="btn-ex-yes">✅ Ответил верно</button>
        </div>
      `}
    `;
    el.querySelector('#btn-ex-cancel').onclick = () => { state.fcExam = null; render(); };
    const rev = el.querySelector('#btn-ex-rev');
    if (rev) rev.onclick = () => { ex.revealed = true; render(); };
    const no = el.querySelector('#btn-ex-no');
    if (no) no.onclick = () => {
      ex.wrong.push(card);
      state.progress.fc[card.id] = 1;
      bumpActivity();
      haptic('error');
      ex.idx++;
      ex.revealed = false;
      render();
    };
    const yes = el.querySelector('#btn-ex-yes');
    if (yes) yes.onclick = () => {
      ex.score++;
      state.progress.fc[card.id] = 3;
      bumpActivity();
      haptic('success');
      ex.idx++;
      ex.revealed = false;
      render();
    };
  }

  // ==================== 3. THEORY ====================
  function renderTheoryList(el) {
    const q = state.theorySearch.toLowerCase().trim();
    const list = state.data.theory.filter((item) => {
      if (state.theoryFilter !== 'all' && item.topic !== state.theoryFilter) return false;
      if (state.theoryOnlyUnlearned && state.progress.theory[item.id] === 3) return false;
      if (q && !item.title.toLowerCase().includes(q) && !item.quick.toLowerCase().includes(q)) return false;
      return true;
    });

    el.innerHTML = `
      <input class="search-input" id="th-search" placeholder="🔍 Поиск по 55 вопросам теории…" value="${escHtml(state.theorySearch)}" />
      <div class="chips">
        <button class="chip ${state.theoryFilter === 'all' ? 'active' : ''}" data-tf="all">Все (${state.data.theory.length})</button>
        ${Object.entries(TOPICS).map(([k, t]) => `
          <button class="chip ${state.theoryFilter === k ? 'active' : ''}" data-tf="${k}">${t.icon} ${t.name}</button>
        `).join('')}
      </div>
      <div class="row-between">
        <span class="card-sub">Найдено: ${list.length}</span>
        <button class="chip ${state.theoryOnlyUnlearned ? 'active' : ''}" id="btn-th-unlearned">Только невыученные</button>
      </div>
      <div class="stack">
        ${list.map((item) => {
          const st = state.progress.theory[item.id] || 0;
          const tInfo = TOPICS[item.topic] || { icon: '📘', name: '' };
          const numIdx = state.data.theory.findIndex((x) => x.id === item.id) + 1;
          return `
            <div class="list-item" data-open-th="${item.id}">
              <div class="row-between">
                <span class="badge">${tInfo.icon} №${numIdx}/55 · В билете ${item.tickets.join(', ')}</span>
                <span class="dot dot-${st}"></span>
              </div>
              <div class="list-item-title">${escHtml(item.title)}</div>
            </div>
          `;
        }).join('')}
      </div>
    `;

    el.querySelector('#th-search').addEventListener('input', (e) => {
      state.theorySearch = e.target.value;
      render();
      const inp = document.getElementById('th-search');
      if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    });
    el.querySelectorAll('[data-tf]').forEach((b) => {
      b.onclick = () => { state.theoryFilter = b.dataset.tf; render(); };
    });
    el.querySelector('#btn-th-unlearned').onclick = () => {
      state.theoryOnlyUnlearned = !state.theoryOnlyUnlearned;
      render();
    };
    el.querySelectorAll('[data-open-th]').forEach((c) => {
      c.onclick = () => { haptic('light'); pushView({ type: 'theoryDetail', id: c.dataset.openTh }); };
    });
  }

  function renderTheoryDetail(el, id) {
    const item = state.data.theory.find((x) => x.id === id);
    if (!item) return goBack();
    const mode = state.progress.mode;
    const status = state.progress.theory[item.id] || 0;
    const idx = state.data.theory.findIndex((x) => x.id === id);
    const prevItem = state.data.theory[idx - 1];
    const nextItem = state.data.theory[idx + 1];

    el.innerHTML = `
      <div class="card stack">
        <div class="row-between" style="flex-wrap:wrap;">
          <span class="badge badge-blue">Вопрос ${idx + 1} из ${state.data.theory.length} · В билете № ${item.tickets.join(', ')}</span>
          <button class="btn btn-secondary btn-sm" id="btn-speak">🎙️ Расскажи вслух</button>
        </div>
        <div class="card-title" style="font-size:17px;margin:0;">${escHtml(item.title)}</div>
        <div class="row" style="flex-wrap:wrap;gap:6px;">
          ${item.tickets.map((bn) => `<button class="btn btn-secondary btn-sm" data-jump-ticket="${bn}">🎫 Весь билет №${bn}</button>`).join('')}
        </div>
        <div id="speak-box" class="hidden card" style="background:var(--surface-2);text-align:center;">
          <div class="card-sub">Ответ скрыт. Расскажи вопрос вслух!</div>
          <div style="font-size:28px;font-weight:800;margin:6px 0;" id="speak-clock">02:00</div>
          <button class="btn btn-primary btn-sm" id="btn-speak-stop">Показать ответ и свериться</button>
        </div>
      </div>

      <div id="th-answer-area" class="stack">
        <div class="layer-box layer-quick">
          <div class="layer-head"><span>⚡ Шпаргалка за 30 секунд</span></div>
          <div class="para">${formatRich(item.quick)}</div>
        </div>

        <div class="layer-box layer-l3">
          <div class="layer-head"><span style="color:var(--green);">● На 3 · База и определения</span></div>
          ${item.l3.map((p) => `<p class="para">${formatRich(p)}</p>`).join('')}
        </div>

        ${item.l4.length ? (mode >= 4 ? `
          <div class="layer-box layer-l4">
            <div class="layer-head"><span style="color:var(--amber);">● На 4 · Свойства, теоремы, примеры</span></div>
            ${item.l4.map((p) => `<p class="para">${formatRich(p)}</p>`).join('')}
          </div>
        ` : `
          <button class="btn btn-secondary" id="btn-show-l4">Раскрыть слой «На 4» (${item.l4.length} абз.)</button>
          <div id="extra-l4" class="layer-box layer-l4 hidden">
            <div class="layer-head"><span style="color:var(--amber);">● На 4 · Свойства, теоремы, примеры</span></div>
            ${item.l4.map((p) => `<p class="para">${formatRich(p)}</p>`).join('')}
          </div>
        `) : ''}

        ${item.l5.length ? (mode >= 5 ? `
          <div class="layer-box layer-l5">
            <div class="layer-head">
              <span style="color:var(--purple);">● На 5 · Выводы и доказательства</span>
              <button class="btn btn-secondary btn-sm" id="btn-step-mode">По шагам</button>
            </div>
            <div id="l5-content">
              ${item.l5.map((p) => `<p class="para">${formatRich(p)}</p>`).join('')}
            </div>
          </div>
        ` : `
          <button class="btn btn-secondary" id="btn-show-l5">Раскрыть слой «На 5» (доказательства)</button>
          <div id="extra-l5" class="layer-box layer-l5 hidden">
            <div class="layer-head"><span style="color:var(--purple);">● На 5 · Выводы и доказательства</span></div>
            ${item.l5.map((p) => `<p class="para">${formatRich(p)}</p>`).join('')}
          </div>
        `) : ''}
      </div>

      <div class="card stack">
        <div class="card-sub" style="text-align:center;">Как хорошо ты знаешь этот вопрос?</div>
        <div class="grid-3">
          <button class="btn ${status === 1 ? 'btn-red' : 'btn-soft-red'}" data-rate="1">Не знаю</button>
          <button class="btn ${status === 2 ? 'btn-amber' : 'btn-soft-amber'}" data-rate="2">Плаваю</button>
          <button class="btn ${status === 3 ? 'btn-green' : 'btn-soft-green'}" data-rate="3">Знаю!</button>
        </div>
        <div class="row-between">
          ${prevItem ? `<button class="btn btn-secondary btn-sm" id="btn-th-prev">← Пред.</button>` : `<button class="btn btn-secondary btn-sm" id="btn-report">⚠️ Ошибка</button>`}
          ${prevItem ? `<button class="btn btn-secondary btn-sm" id="btn-report">⚠️ Ошибка</button>` : ''}
          ${nextItem ? `<button class="btn btn-primary btn-sm" id="btn-th-next">Следующий →</button>` : ''}
        </div>
      </div>
    `;

    // Speak aloud mode
    el.querySelector('#btn-speak').onclick = () => {
      const box = el.querySelector('#speak-box');
      const area = el.querySelector('#th-answer-area');
      box.classList.remove('hidden');
      area.classList.add('hidden');
      let sec = 120;
      clearTimers();
      state.speakTimer = setInterval(() => {
        sec--;
        const m = String(Math.floor(Math.max(0, sec) / 60)).padStart(2, '0');
        const s = String(Math.max(0, sec) % 60).padStart(2, '0');
        const clk = document.getElementById('speak-clock');
        if (clk) clk.textContent = `${m}:${s}`;
        if (sec <= 0) clearTimers();
      }, 1000);
    };
    el.querySelector('#btn-speak-stop').onclick = () => {
      clearTimers();
      el.querySelector('#speak-box').classList.add('hidden');
      el.querySelector('#th-answer-area').classList.remove('hidden');
    };

    const btnL4 = el.querySelector('#btn-show-l4');
    if (btnL4) btnL4.onclick = () => { btnL4.classList.add('hidden'); el.querySelector('#extra-l4').classList.remove('hidden'); };
    const btnL5 = el.querySelector('#btn-show-l5');
    if (btnL5) btnL5.onclick = () => { btnL5.classList.add('hidden'); el.querySelector('#extra-l5').classList.remove('hidden'); };

    // Step-by-step proof mode
    const btnStep = el.querySelector('#btn-step-mode');
    if (btnStep) {
      let stepMode = false;
      btnStep.onclick = () => {
        stepMode = !stepMode;
        const cont = el.querySelector('#l5-content');
        if (!stepMode) {
          btnStep.textContent = 'По шагам';
          cont.innerHTML = item.l5.map((p) => `<p class="para">${formatRich(p)}</p>`).join('');
          renderMath(cont);
        } else {
          btnStep.textContent = 'Весь текст';
          const sentences = item.l5.join(' ').split(/(?<=[.!?])\s+/).filter((s) => s.length > 10);
          let shown = 1;
          const drawSteps = () => {
            cont.innerHTML = sentences.slice(0, shown).map((s, i) =>
              `<div class="step-item"><strong>Шаг ${i + 1}.</strong> ${formatRich(s)}</div>`
            ).join('') + (shown < sentences.length ? `<button class="btn btn-secondary btn-sm" id="btn-next-step">Показать шаг ${shown + 1} из ${sentences.length}</button>` : '');
            renderMath(cont);
            const ns = cont.querySelector('#btn-next-step');
            if (ns) ns.onclick = () => { shown++; drawSteps(); };
          };
          drawSteps();
        }
      };
    }

    el.querySelectorAll('[data-rate]').forEach((b) => {
      b.onclick = () => {
        const val = Number(b.dataset.rate);
        state.progress.theory[item.id] = val;
        bumpActivity();
        haptic(val === 3 ? 'success' : 'light');
        showToast(val === 3 ? 'Отмечено: Знаю!' : val === 2 ? 'Отмечено: Повторить позже' : 'Отмечено: Выучить');
        render();
      };
    });

    const btnPrev = el.querySelector('#btn-th-prev');
    if (btnPrev) btnPrev.onclick = () => {
      state.viewStack[state.viewStack.length - 1] = { type: 'theoryDetail', id: prevItem.id };
      render();
      window.scrollTo({ top: 0, behavior: 'instant' });
    };

    const btnNext = el.querySelector('#btn-th-next');
    if (btnNext) btnNext.onclick = () => {
      state.viewStack[state.viewStack.length - 1] = { type: 'theoryDetail', id: nextItem.id };
      render();
      window.scrollTo({ top: 0, behavior: 'instant' });
    };

    el.querySelectorAll('[data-jump-ticket]').forEach((b) => {
      b.onclick = () => {
        haptic('light');
        pushView({ type: 'ticketSim', num: Number(b.dataset.jumpTicket) });
      };
    });

    el.querySelector('#btn-report').onclick = () => {
      const msg = `Ошибка в вопросе теории ${item.id} (Билет ${item.tickets.join(', ')}): ${item.title}`;
      navigator.clipboard?.writeText(msg);
      showToast('Текст ошибки скопирован — отправь в чат группы!');
    };
  }

  // ==================== 4. PRACTICE ====================
  function renderPracticeList(el) {
    const types = state.data.practiceTypes.filter((p) => state.practiceBlock === 0 || p.block === state.practiceBlock);

    el.innerHTML = `
      <div class="card">
        <div class="card-title" style="margin:0 0 4px;">Учим по типам, а не 120 задач вразброс</div>
        <div class="card-sub">Всего 23 типа закрывают все 120 задач из 30 билетов. Внутри каждого типа — алгоритм, ошибки и реальные задачи с решениями.</div>
      </div>

      <div class="chips">
        <button class="chip ${state.practiceBlock === 0 ? 'active' : ''}" data-pb="0">Все 4 блока</button>
        ${PRACTICE_BLOCKS.map((b) => `
          <button class="chip ${state.practiceBlock === b.num ? 'active' : ''}" data-pb="${b.num}">${b.icon} Зад. ${b.num}</button>
        `).join('')}
      </div>

      <div class="stack">
        ${types.map((pt) => {
          const count = countTasksForType(pt.id);
          const st = state.progress.practice[pt.id] || 0;
          const levelBadge = pt.level === 3 ? 'badge-green' : pt.level === 4 ? 'badge-amber' : 'badge-purple';
          return `
            <div class="list-item" data-open-pr="${pt.id}">
              <div class="row-between">
                <div class="row" style="gap:6px;">
                  <span class="badge ${levelBadge}">На ${pt.level}</span>
                  <span class="badge">Зад. ${pt.block} · ${count} задач</span>
                </div>
                <span class="dot dot-${st}"></span>
              </div>
              <div class="list-item-title">${formatRich(pt.title)}</div>
              <div class="card-sub">${formatRich(pt.recognize)}</div>
            </div>
          `;
        }).join('')}
      </div>
    `;

    el.querySelectorAll('[data-pb]').forEach((b) => {
      b.onclick = () => { state.practiceBlock = Number(b.dataset.pb); render(); };
    });
    el.querySelectorAll('[data-open-pr]').forEach((c) => {
      c.onclick = () => { haptic('light'); pushView({ type: 'practiceDetail', id: c.dataset.openPr }); };
    });
  }

  function countTasksForType(typeId) {
    let n = 0;
    state.data.tickets.forEach((t) => t.tasks.forEach((k) => { if (k.typeId === typeId) n++; }));
    return n;
  }

  function renderPracticeDetail(el, typeId) {
    const pt = state.data.practiceTypes.find((p) => p.id === typeId);
    if (!pt) return goBack();
    const st = state.progress.practice[pt.id] || 0;
    const tasks = [];
    state.data.tickets.forEach((t) => {
      t.tasks.forEach((k) => {
        if (k.typeId === typeId) tasks.push({ ticketNum: t.num, ...k });
      });
    });

    el.innerHTML = `
      <div class="card stack">
        <div class="row-between">
          <span class="badge badge-blue">Задание ${pt.block} · ${tasks.length} задач в билетах</span>
          <span class="badge">Режим на ${pt.level}</span>
        </div>
        <div class="card-title" style="font-size:17px;margin:0;">${formatRich(pt.title)}</div>
        <div class="card-sub"><strong>Как узнать:</strong> ${formatRich(pt.recognize)}</div>
        <div class="formula-box">${formatRich(pt.formula)}</div>
      </div>

      <div class="card stack">
        <div class="card-title" style="margin:0;">📝 Алгоритм решения</div>
        ${pt.algorithm.map((step, i) => `
          <div class="step-item"><strong>${i + 1}.</strong> ${formatRich(step)}</div>
        `).join('')}
        ${pt.mistakes.length ? `
          <div class="mistake-box">
            <strong>⚠️ Типичные ошибки:</strong><br/>
            ${pt.mistakes.map((m) => `• ${formatRich(m)}`).join('<br/>')}
          </div>
        ` : ''}
      </div>

      <div class="card stack">
        <div class="card-sub" style="text-align:center;">Освоил этот тип задач?</div>
        <div class="grid-3">
          <button class="btn ${st === 1 ? 'btn-red' : 'btn-soft-red'}" data-pr-rate="1">Сложно</button>
          <button class="btn ${st === 2 ? 'btn-amber' : 'btn-soft-amber'}" data-pr-rate="2">Средне</button>
          <button class="btn ${st === 3 ? 'btn-green' : 'btn-soft-green'}" data-pr-rate="3">Решаю!</button>
        </div>
      </div>

      <div class="card-title" style="padding:4px 2px 0;">💪 Задачи из билетов (${tasks.length})</div>
      <div class="stack">
        ${tasks.map((tk) => {
          const key = `${tk.ticketNum}-${tk.num}`;
          const solved = !!state.progress.solvedTasks[key];
          return `
            <div class="card stack">
              <div class="row-between">
                <span class="badge ${solved ? 'badge-green' : ''}">Билет №${tk.ticketNum} · Зад. ${tk.num}</span>
                ${solved ? '<span class="badge badge-green">✓ Решено</span>' : ''}
              </div>
              <div class="math-block" style="font-weight:600;">${formatRich(tk.prompt)}</div>
              <button class="btn btn-secondary btn-sm" data-toggle-sol="${key}">👁️ Показать решение</button>
              <div id="sol-${key}" class="hidden stack" style="border-top:1px dashed var(--border);padding-top:10px;">
                <div class="math-block">${formatRich(tk.solution)}</div>
                <button class="btn ${solved ? 'btn-green' : 'btn-soft-green'} btn-sm" data-mark-solved="${key}">
                  ${solved ? '✓ Отмечено как решённое' : 'Мой ответ совпал ✓'}
                </button>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;

    el.querySelectorAll('[data-pr-rate]').forEach((b) => {
      b.onclick = () => {
        state.progress.practice[pt.id] = Number(b.dataset.prRate);
        bumpActivity();
        haptic('success');
        render();
      };
    });

    el.querySelectorAll('[data-toggle-sol]').forEach((b) => {
      b.onclick = () => {
        const box = document.getElementById(`sol-${b.dataset.toggleSol}`);
        const hidden = box.classList.toggle('hidden');
        b.textContent = hidden ? '👁️ Показать решение' : 'Скрыть решение';
        if (!hidden) renderMath(box);
      };
    });

    el.querySelectorAll('[data-mark-solved]').forEach((b) => {
      b.onclick = () => {
        const k = b.dataset.markSolved;
        state.progress.solvedTasks[k] = !state.progress.solvedTasks[k];
        bumpActivity();
        haptic('success');
        render();
      };
    });
  }

  // ==================== 5. TICKETS MAP & SIMULATION ====================
  function renderTicketsMap(el) {
    const readyHigh = state.data.tickets.filter((t) => getTicketReadiness(t).level === 'high').length;
    const readyMid = state.data.tickets.filter((t) => getTicketReadiness(t).level === 'mid').length;

    el.innerHTML = `
      <div class="card stack">
        <div class="row-between">
          <div>
            <div class="card-title" style="margin:0;">Карта 30 билетов</div>
            <div class="card-sub">🟢 Готов: ${readyHigh} · 🟡 Частично: ${readyMid} · ⚪ Осталось: ${30 - readyHigh - readyMid}</div>
          </div>
        </div>
        <button class="btn btn-primary" id="btn-rand-ticket">🎲 Вытянуть случайный билет</button>
      </div>

      <div class="ticket-grid">
        ${state.data.tickets.map((t) => {
          const r = getTicketReadiness(t);
          return `
            <button class="ticket-cell ready-${r.level}" data-open-ticket="${t.num}">
              <span>${t.num}</span>
              <small>${r.pct}%</small>
            </button>
          `;
        }).join('')}
      </div>
    `;

    el.querySelector('#btn-rand-ticket').onclick = () => {
      haptic('medium');
      const num = Math.floor(Math.random() * 30) + 1;
      pushView({ type: 'ticketSim', num });
    };

    el.querySelectorAll('[data-open-ticket]').forEach((b) => {
      b.onclick = () => { haptic('light'); pushView({ type: 'ticketSim', num: Number(b.dataset.openTicket) }); };
    });
  }

  function renderTicketSim(el, num) {
    const ticket = state.data.tickets.find((t) => t.num === num);
    if (!ticket) return goBack();
    const checks = { t0: false, t1: false, p1: false, p2: false, p3: false, p4: false };
    let elapsed = 0;

    const theoryObjs = ticket.theoryIds.map((id) => state.data.theory.find((x) => x.id === id)).filter(Boolean);

    el.innerHTML = `
      <div class="card row-between">
        <div>
          <div class="card-title" style="margin:0;">🎫 Экзаменационный билет №${num}</div>
          <div class="card-sub">2 теории + 4 практики · Отмечай, что решил</div>
        </div>
        <div class="timer-pill" id="ticket-clock">00:00</div>
      </div>

      <div class="card-title" style="padding:2px 2px 0;">📖 Теория</div>
      ${theoryObjs.map((q, idx) => `
        <div class="card stack">
          <div class="row-between">
            <span class="badge badge-blue">Теория ${idx + 1}</span>
            <label class="row" style="gap:6px;font-size:13px;font-weight:600;cursor:pointer;">
              <input type="checkbox" data-sim-check="t${idx}" /> Знаю
            </label>
          </div>
          <div style="font-weight:700;">${escHtml(q.title)}</div>
          <button class="btn btn-secondary btn-sm" data-sim-th="${idx}">👁️ Показать ответ</button>
          <div id="sim-th-${idx}" class="hidden stack" style="border-top:1px dashed var(--border);padding-top:10px;">
            <div class="layer-box layer-quick"><strong>За 30 сек:</strong> ${formatRich(q.quick)}</div>
            ${q.full.map((p) => `<p class="para">${formatRich(p)}</p>`).join('')}
          </div>
        </div>
      `).join('')}

      <div class="card-title" style="padding:4px 2px 0;">✏️ Практика</div>
      ${ticket.tasks.map((tk) => {
        const pt = state.data.practiceTypes.find((p) => p.id === tk.typeId);
        return `
          <div class="card stack">
            <div class="row-between">
              <span class="badge badge-purple">Задание ${tk.num}</span>
              <label class="row" style="gap:6px;font-size:13px;font-weight:600;cursor:pointer;">
                <input type="checkbox" data-sim-check="p${tk.num}" /> Решил
              </label>
            </div>
            <div class="math-block" style="font-weight:600;">${formatRich(tk.prompt)}</div>
            <div class="row" style="flex-wrap:wrap;">
              ${pt ? `<button class="btn btn-secondary btn-sm" data-sim-hint="${tk.num}">💡 Алгоритм</button>` : ''}
              <button class="btn btn-secondary btn-sm" data-sim-sol="${tk.num}">👁️ Решение</button>
            </div>
            ${pt ? `
              <div id="sim-hint-${tk.num}" class="hidden formula-box">
                <strong>${formatRich(pt.title)}:</strong><br/>
                ${pt.algorithm.map((s, i) => `${i + 1}. ${formatRich(s)}`).join('<br/>')}
              </div>
            ` : ''}
            <div id="sim-sol-${tk.num}" class="hidden math-block" style="border-top:1px dashed var(--border);padding-top:10px;">
              ${formatRich(tk.solution)}
            </div>
          </div>
        `;
      }).join('')}

      <div class="card stack" id="sim-grade-box" style="text-align:center;">
        <div class="card-sub">Прогноз оценки за билет №${num}</div>
        <div style="font-size:28px;font-weight:800;" id="sim-grade">Отметь выполненные пункты</div>
        <button class="btn btn-primary" id="btn-another-ticket">🎲 Другой случайный билет</button>
      </div>
    `;

    clearTimers();
    state.ticketTimer = setInterval(() => {
      elapsed++;
      const m = String(Math.floor(elapsed / 60)).padStart(2, '0');
      const s = String(elapsed % 60).padStart(2, '0');
      const clk = document.getElementById('ticket-clock');
      if (clk) clk.textContent = `${m}:${s}`;
    }, 1000);

    function updateGrade() {
      const thOk = (checks.t0 ? 1 : 0) + (checks.t1 ? 1 : 0);
      const prOk = (checks.p1 ? 1 : 0) + (checks.p2 ? 1 : 0) + (checks.p3 ? 1 : 0) + (checks.p4 ? 1 : 0);
      const total = thOk + prOk;
      let grade = '2 — нужно доучить';
      if (total === 6) grade = '5 (Отлично!) 🔥';
      else if (total === 5) grade = '4–5 (Очень близко к 5!)';
      else if (total === 4) grade = '4 (Хорошо) 👍';
      else if (total === 3) grade = '3 (Удовлетворительно)';
      document.getElementById('sim-grade').textContent = `${total}/6 → ${grade}`;
    }

    el.querySelectorAll('[data-sim-check]').forEach((cb) => {
      cb.onchange = () => {
        checks[cb.dataset.simCheck] = cb.checked;
        haptic('light');
        updateGrade();
      };
    });

    el.querySelectorAll('[data-sim-th]').forEach((b) => {
      b.onclick = () => {
        const box = document.getElementById(`sim-th-${b.dataset.simTh}`);
        const h = box.classList.toggle('hidden');
        b.textContent = h ? '👁️ Показать ответ' : 'Скрыть ответ';
        if (!h) renderMath(box);
      };
    });

    el.querySelectorAll('[data-sim-hint]').forEach((b) => {
      b.onclick = () => {
        const box = document.getElementById(`sim-hint-${b.dataset.simHint}`);
        box.classList.toggle('hidden');
        renderMath(box);
      };
    });

    el.querySelectorAll('[data-sim-sol]').forEach((b) => {
      b.onclick = () => {
        const box = document.getElementById(`sim-sol-${b.dataset.simSol}`);
        const h = box.classList.toggle('hidden');
        b.textContent = h ? '👁️ Решение' : 'Скрыть решение';
        if (!h) renderMath(box);
      };
    });

    el.querySelector('#btn-another-ticket').onclick = () => {
      const nextNum = Math.floor(Math.random() * 30) + 1;
      state.viewStack[state.viewStack.length - 1] = { type: 'ticketSim', num: nextNum };
      render();
      window.scrollTo({ top: 0, behavior: 'instant' });
    };
  }

  // ==================== SPECIAL MODES: BLITZ 5 MIN & MORNING ====================
  function renderBlitz5(el, view) {
    if (view.idx >= view.cards.length) {
      el.innerHTML = `
        <div class="card stack" style="text-align:center;padding:24px 16px;">
          <div style="font-size:44px;">⚡</div>
          <div class="card-title" style="font-size:20px;">5-минутка завершена!</div>
          <div class="card-sub">Знал: <strong>${view.score} из ${view.cards.length}</strong></div>
          <button class="btn btn-primary" id="btn-b5-done">На главную</button>
        </div>
      `;
      el.querySelector('#btn-b5-done').onclick = () => goBack();
      return;
    }
    const card = view.cards[view.idx];
    el.innerHTML = `
      <div class="row-between">
        <span class="badge badge-blue">⚡ Блиц 5 минут · ${view.idx + 1}/${view.cards.length}</span>
        <span class="badge badge-green">Знал: ${view.score}</span>
      </div>
      <div class="card flashcard">
        <div class="fc-question">${formatRich(card.q)}</div>
        ${view.revealed ? `<div class="fc-answer">${formatRich(card.a)}</div>` : `<div class="card-sub">Вспомни ответ и нажми кнопку ниже</div>`}
      </div>
      ${!view.revealed ? `
        <button class="btn btn-primary" id="b5-rev">Показать ответ</button>
      ` : `
        <div class="grid-2">
          <button class="btn btn-soft-red" id="b5-no">❌ Не знал</button>
          <button class="btn btn-green" id="b5-yes">✅ Знал</button>
        </div>
      `}
    `;
    const rev = el.querySelector('#b5-rev');
    if (rev) rev.onclick = () => { view.revealed = true; render(); };
    const no = el.querySelector('#b5-no');
    if (no) no.onclick = () => { state.progress.fc[card.id] = 1; bumpActivity(); view.idx++; view.revealed = false; render(); };
    const yes = el.querySelector('#b5-yes');
    if (yes) yes.onclick = () => { state.progress.fc[card.id] = 3; bumpActivity(); view.score++; view.idx++; view.revealed = false; render(); };
  }

  function renderMorningMode(el) {
    el.innerHTML = `
      <div class="card" style="background:var(--accent-soft);border-color:rgba(37,99,235,.25);">
        <div class="card-title" style="margin:0 0 4px;">🌅 Режим «Утро перед экзаменом»</div>
        <div class="card-sub">Только самые главные выжимки за 30 секунд по всем 55 вопросам теории — без воды. Пробеги глазами перед аудиторией!</div>
      </div>
      <div class="stack">
        ${state.data.theory.map((q) => `
          <div class="card stack" style="gap:6px;">
            <div class="row-between">
              <span class="badge">Бил. ${q.tickets.join(', ')}</span>
              <span class="dot dot-${state.progress.theory[q.id] || 0}"></span>
            </div>
            <div style="font-weight:700;font-size:14.5px;">${escHtml(q.title)}</div>
            <div style="font-size:14px;color:var(--text-muted);">${formatRich(q.quick)}</div>
          </div>
        `).join('')}
      </div>
    `;
  }

  // ==================== CHEATSHEET MODAL ====================
  function openFormulasModal() {
    const renderList = (query = '') => {
      const ql = query.toLowerCase().trim();
      return state.data.cheatsheet.map((sec) => {
        const items = sec.items.filter((it) => !ql || it.name.toLowerCase().includes(ql) || sec.section.toLowerCase().includes(ql));
        if (!items.length) return '';
        return `
          <div class="stack" style="gap:6px;">
            <div style="font-weight:700;font-size:14px;color:var(--accent);">${escHtml(sec.section)}</div>
            ${items.map((it) => `
              <div class="formula-box">
                <div style="font-size:12px;color:var(--text-muted);margin-bottom:2px;">${escHtml(it.name)}</div>
                <div>${formatRich(it.formula)}</div>
              </div>
            `).join('')}
          </div>
        `;
      }).join('');
    };

    openModal('∑ Шпаргалка формул', `
      <input class="search-input" id="cs-search" placeholder="🔍 Найти формулу (например: синус, Лопиталь, Крамер)…" />
      <div id="cs-list" class="stack">${renderList()}</div>
    `);

    const inp = document.getElementById('cs-search');
    inp.addEventListener('input', () => {
      const box = document.getElementById('cs-list');
      box.innerHTML = renderList(inp.value);
      renderMath(box);
    });
  }

  // ==================== BOOTSTRAP ====================
  async function init() {
    initTelegram();
    applyTheme();

    // Register SW for offline
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }

    // Bind global UI
    document.getElementById('btn-back').onclick = goBack;
    document.getElementById('btn-theme').onclick = () => {
      state.progress.theme = state.progress.theme === 'dark' ? 'light' : 'dark';
      saveProgress();
      applyTheme();
      haptic('light');
    };
    document.getElementById('btn-formulas').onclick = () => { haptic('light'); openFormulasModal(); };
    document.getElementById('modal-close').onclick = closeModal;
    document.getElementById('modal-backdrop').onclick = closeModal;

    document.querySelectorAll('.tab-btn').forEach((b) => {
      b.onclick = () => {
        clearTimers();
        state.tab = b.dataset.tab;
        state.viewStack = [];
        state.fcExam = null;
        syncBackButton();
        haptic('light');
        render();
        window.scrollTo({ top: 0, behavior: 'instant' });
      };
    });

    try {
      const [theory, tickets, practiceTypes, facecontrol, cheatsheet] = await Promise.all([
        fetch('data/theory.json').then((r) => r.json()),
        fetch('data/tickets.json').then((r) => r.json()),
        fetch('data/practice_types.json').then((r) => r.json()),
        fetch('data/facecontrol.json').then((r) => r.json()),
        fetch('data/cheatsheet.json').then((r) => r.json()),
      ]);
      state.data = { theory, tickets, practiceTypes, facecontrol, cheatsheet };
      render();
    } catch (err) {
      document.getElementById('main-content').innerHTML = `
        <div class="card">
          <div class="card-title">Ошибка загрузки данных</div>
          <div class="card-sub">Откройте сайт через локальный сервер или деплой (Vercel / GitHub Pages). Детали: ${escHtml(err.message)}</div>
        </div>
      `;
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
