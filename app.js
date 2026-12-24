/* Вышмат — Тренажёр к экзамену (PWA + Telegram Mini App) */
(() => {
  const STORAGE_KEY = 'vyshmat_progress_v1';
  const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;

  const TOPICS = {
    linalg: { name: 'Матрицы и СЛАУ', icon: '' },
    vectors: { name: 'Векторы и пространства', icon: '' },
    geom: { name: 'Аналит. геометрия', icon: '' },
    limits: { name: 'Пределы и непрерывность', icon: '∞' },
    deriv: { name: 'Производные и анализ', icon: '' },
  };

  const FC_CATS = {
    main: 'Главные вопросы',
    core: 'Уроки с нуля',
    oral: 'Из билетов',
    original: 'Карточки допуска',
    notes: 'Из конспекта',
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
    { num: 1, title: 'Задание 1 · Матрицы и СЛАУ', icon: '' },
    { num: 2, title: 'Задание 2 · Аналит. геометрия', icon: '' },
    { num: 3, title: 'Задание 3 · Пределы', icon: '∞' },
    { num: 4, title: 'Задание 4 · Производные и Лопиталь', icon: '' },
  ];

  // App state
  const state = {
    data: { theory: [], tickets: [], practiceTypes: [], geometry: {cards:[], hints:{}}, facecontrol: [], cheatsheet: [] },
    tab: 'home',
    viewStack: [], // sub-views for back navigation
    fcCat: 'main',
    fcIndex: 0,
    fcRevealed: false,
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
      review: {},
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
      // Keep the last pre-lesson save on this device, even after the first new answer.
      if (!Object.hasOwn(parsed, 'review')) {
        const backupKey = STORAGE_KEY + '_before_lessons';
        try {
          if (localStorage.getItem(backupKey) === null) localStorage.setItem(backupKey, raw);
        } catch { /* A full store must not prevent loading the existing save. */ }
      }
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
    } catch {
      showToast('Не удалось сохранить прогресс. Скопируй код переноса на главной.');
    }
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
    const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
    document.querySelector('meta[name="theme-color"]').content = bg;
    try {
      if (tg?.isVersionAtLeast?.('6.9')) {
        tg.setHeaderColor(bg);
        tg.setBackgroundColor(bg);
      }
    } catch {}
    const btn = document.getElementById('btn-theme');
    if (btn) btn.textContent = state.progress.theme === 'dark' ? '☼' : '☾';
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
    const hasSub = state.viewStack.length > 0 || !document.getElementById('modal').classList.contains('hidden');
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
    if (!document.getElementById('modal').classList.contains('hidden')) return closeModal();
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
    return String(s ?? '')
      .replace(/&/g, '&amp;').replace(/"/g, '&quot;')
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

  function answerBlock(item) {
    const spoken = state.data.spoken[item.id];
    const theory = item.theoryId && state.data.theory.find(t=>t.id===item.theoryId);
    const source = item.pages ? `Запись по Школково · с. ${item.pages}`
      : item.quick || theory ? 'Запись по теории билета'
      : item.photo ? `Как в конспекте · ${escHtml(item.photo)}` : 'Запись в конспекте';
    const original = item.quick || item.a;
    if (item.a) {
      return `<div class="spoken" data-spoken="${item.id}">
        <div class="spoken-label">Ответ по определению</div>
        <div class="spoken-text">${formatRich(item.a)}</div>
        ${theory ? `<details class="source-note"><summary>Запись по теории билета</summary><div class="para">${formatRich(theory.quick)}</div></details>` : ''}
      </div>`;
    }
    if (!spoken) return formatRich(original);
    return `<div class="spoken" data-spoken="${item.id}">
      <div class="spoken-label">Как ответить вслух</div>
      <div class="spoken-text">${escHtml(spoken.text)}</div>
      ${spoken.formula ? `<div class="spoken-formula">${formatRich(spoken.formula)}</div>` : ''}
      <details class="source-note"><summary>${source}</summary>
        <div class="para">${formatRich(original)}</div>
        ${theory && theory.quick !== original ? `<div class="para">${formatRich(theory.quick)}</div>` : ''}
      </details>
    </div>`;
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
    const known = c => state.progress.fc[c.id] === 3;
    const original = state.data.facecontrol.filter(c => !c.theoryId);
    const oral = state.data.facecontrol.filter(c => c.theoryId);

    const thTotal = state.data.theory.length || 1;
    const thDone = state.data.theory.filter((q) => state.progress.theory[q.id] === 3).length;

    const prList = state.data.practiceTypes.filter((p) => p.level <= state.progress.mode);
    const prTotal = prList.length || 1;
    const prDone = prList.filter((p) => state.progress.practice[p.id] === 3).length;

    return [
      ['original','Фейсконтроль',original.filter(known).length,original.length],
      ['oral','Устно по билетам',oral.filter(known).length,oral.length],
      ['theory','Теория',thDone,thTotal],
      ['practice','Практика',prDone,prTotal]
    ];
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

  const exam = Date.parse('2026-12-24T09:00:00+03:00');
  function getCountdownText(now = Date.now()) {
    if (now >= exam) return now < exam + 15*3600000 ? 'Экзамен сегодня' : 'Дата прошла';
    const m = Math.ceil((exam - now)/60000);
    if (m < 60) return m + ' мин';
    if (m < 1440) return Math.floor(m/60) + ' ч ' + m%60 + ' мин';
    return Math.floor(m/1440) + ' д ' + Math.floor(m/60)%24 + ' ч';
  }

  function updateClock() {
    const clock = document.getElementById('countdown');
    if (!clock) return;
    clock.textContent = getCountdownText();
    const count = studyCards().filter(due).length;
    if (count !== Number(document.getElementById('review')?.dataset.count || 0)) render();
  }

  // Modal helpers
  function openModal(title, html) {
    document.getElementById('modal-title').textContent = title;
    const body = document.getElementById('modal-body');
    body.innerHTML = html;
    document.getElementById('modal').classList.remove('hidden');
    syncBackButton();
    renderMath(body);
  }

  function closeModal() {
    document.getElementById('modal').classList.add('hidden');
    syncBackButton();
  }

  // Topbar update
  function updateTopbar() {
    document.getElementById('topbar-sub').textContent = `30 билетов · На ${state.progress.mode}`;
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
      if (top.type === 'geometry') renderGeometry(main);
      else if (top.type === 'exam') renderFacecontrolExam(main, top);
      else if (top.type === 'lesson') renderLesson(main, top);
      else if (top.type === 'catalog') main.innerHTML = `<h1>Темы с нуля</h1><div class="card-sub">Короткие уроки по конспектам группы и материалам Никитоса</div><section class="card lines">${lessons().map(lessonButton).join('')}</section>`;
      else if (top.type === 'theoryDetail') renderTheoryDetail(main, top.id);
      else if (top.type === 'practiceDetail') renderPracticeDetail(main, top.id);
      else if (top.type === 'ticketSim') renderTicketSim(main, top.num, top.fresh);
      else if (top.type === 'blitz5') renderBlitz5(main, top);
      else if (top.type === 'morning') renderMorningMode(main);
    } else {
      if (state.tab === 'home') renderHome(main);
      else if (state.tab === 'facecontrol') renderFacecontrol(main);
      else if (state.tab === 'theory') renderTheoryList(main);
      else if (state.tab === 'practice') renderPracticeList(main);
      else if (state.tab === 'tickets') renderTicketsMap(main);
    }
    main.querySelectorAll('[data-geo]').forEach(b=>b.onclick=()=>pushView({type:'geometry'}));
    main.querySelectorAll('[data-task2]').forEach(b=>b.onclick=()=>{
      const num = Number(b.dataset.task2);
      pushView({type:'ticketSim',num});
      main.querySelector('[data-sim-check="p2"]').closest('.card').scrollIntoView();
    });
    main.querySelectorAll('[data-learn]').forEach(b=>b.onclick=()=>startLesson(studyCards().find(c=>c.id===b.dataset.learn)));
    main.querySelectorAll('.source-note').forEach(note => {
      note.ontoggle = () => {
        if (!note.open || !note.isConnected) return;
        const bottom = document.getElementById('tabbar').getBoundingClientRect().top;
        const top = document.querySelector('.topbar').getBoundingClientRect().bottom + 10;
        const rect = note.getBoundingClientRect();
        if (rect.bottom > bottom) {
          window.scrollBy(0, Math.max(0, Math.min(rect.top - top, rect.bottom - bottom + 12)));
        }
      };
    });
    const active = main.querySelector('.chips .active');
    if (active) active.parentElement.scrollLeft = active.offsetLeft - active.parentElement.offsetLeft - 12;
    renderMath(main);
  }

  // ==================== 1. HOME ====================
  const route = [31,45,33,27,46,47,48,49,50,51,52,53,55,54,3,16,19,26];
  const theoryId = l => 'th-' + String(l.theory).padStart(2,'0');
  const lessons = () => route.map(n => state.data.facecontrol.find(c => c.id === 'fc-' + String(n).padStart(2,'0')));
  const due = c => (state.progress.review[c.id] ?? Infinity) <= Date.now();

  function record(card, grade) {
    const p = state.progress;
    const repeated = p.fc[card.id] === 3 && due(card);
    p.fc[card.id] = grade;
    p.review[card.id] = Date.now() + (grade === 3 ? repeated ? 1440 : 360 : 10) * 60000;
    bumpActivity();
  }

  function nextLesson() {
    const cards = lessons();
    return cards.find(due) || cards.find(c => !state.progress.review[c.id] && state.progress.fc[c.id] !== 3)
      || cards.sort((a,b) => (state.progress.review[a.id] || 0) - (state.progress.review[b.id] || 0))[0];
  }

  function lessonButton(c) {
    return `<button class="line" data-learn="${c.id}"><span>${c.lesson.title}</span>
      <small>${due(c) ? 'Повторить' : state.progress.fc[c.id] === 3 ? '✓ Знаю' : 'Разобрать'} →</small></button>`;
  }

  const studyCards = () => [...state.data.facecontrol, ...state.data.geometry.cards];
  const linkedLessons = () => [...lessons(), ...state.data.geometry.cards];
  function geometryButton() {
    return `<button class="card exam-entry" data-geo>
      <span><b>Аналитическая геометрия</b><small>Школково · 12 тем для подготовки</small></span>
      <span aria-hidden="true">→</span></button>`;
  }

  function geometryLinks(card) {
    if (!card.tickets?.length) return '';
    return `<div class="card stack"><b>Задание 2 · Перейти к билету</b>
      <div class="row" style="flex-wrap:wrap">${card.tickets.map(n=>`<button class="chip" data-task2="${n}">№ ${n}${state.progress.solvedTasks[n+'-2']?' ✓':''}</button>`).join('')}</div></div>`;
  }

  function renderGeometry(el) {
    const cards = state.data.geometry.cards;
    const core = cards.filter(c=>c.tickets.length);
    const extra = cards.filter(c=>!c.tickets.length);
    const known = core.filter(c=>state.progress.fc[c.id]===3).length;
    el.innerHTML = `<span class="card-sub">По материалам Школково · 25 страниц</span>
      <h1>Аналитическая геометрия</h1>
      <div class="card stack"><b>Задание 2 во всех 30 билетах</b>
        <div>Выбери тему или найди свой билет. В каждом задании есть подсказка для первого шага.</div>
        <select class="search-input" id="geom-num" aria-label="Выбрать билет"><option value="">Найти задание по номеру билета</option>
        ${state.data.tickets.map(t=>`<option value="${t.num}">Билет № ${t.num}</option>`).join('')}</select>
        <button class="btn btn-primary" id="geo-drill">Ответить устно · 3 вопроса</button>
      </div>
      <div class="row-between"><h2>В первую очередь</h2><small>Знаю ${known} / ${core.length}</small></div>
      <div class="card lines">${core.map(lessonButton).join('')}</div>
      <h2>Если останется время</h2>
      <div class="card-sub">Эти темы есть в PDF. В 30 билетах отдельных заданий по ним нет.</div>
      <div class="card lines">${extra.map(lessonButton).join('')}</div>`;
    el.querySelector('#geom-num').onchange = e => {
      if (!e.target.value) return;
      const num = Number(e.target.value);
      pushView({type:'ticketSim',num});
      el.querySelector('[data-sim-check="p2"]').closest('.card').scrollIntoView();
    };
    el.querySelector('#geo-drill').onclick = () => {
      const pool = [...core];
      const batch = Array.from({length:3},()=>pool.splice(Math.floor(Math.random()*pool.length),1)[0]);
      pushView({type:'blitz5',cards:batch,idx:0,score:0,revealed:false});
    };
  }

  function renderHome(el) {
    const bars = getStats();
    const next = nextLesson();
    const reviews = studyCards().filter(due);
    el.innerHTML = `
      <div class="deadline"><span>Чт, 24 декабря · 09:00 МСК</span><strong id="countdown">${getCountdownText()}</strong></div>
      <section class="hero">
        <svg viewBox="0 0 180 180" aria-hidden="true">
          <defs><pattern id="grid" width="18" height="18" patternUnits="userSpaceOnUse"><path d="M0 18V0H18" fill="none" stroke="#c2caff" opacity=".42"/></pattern></defs>
          <rect width="180" height="180" fill="url(#grid)"/>
          <path d="M0 126H180M72 0V180" stroke="#cbd5ff" opacity=".65"/>
          <path d="M0 18Q72 234 144 18" fill="none" stroke="#ffda92" stroke-width="3"/>
          <path d="M54 180L174 0" stroke="white" stroke-dasharray="5 4"/>
          <circle cx="108" cy="99" r="6" fill="#ffda92" stroke="#2c3273" stroke-width="2"/>
        </svg>
        <div class="eyebrow">${due(next) ? 'Повторение' : 'Короткий урок'} · 3 шага</div>
        <h1>${next.lesson.title}</h1>
        <p>Разбери пример, реши задачу и ответь вслух.</p>
        <button class="btn" data-learn="${next.id}">${due(next) ? 'Повторить' : 'Начать урок'} <span>→</span></button>
      </section>
      ${reviews.length ? `<button class="line review" id="review" data-count="${reviews.length}">Пора повторить <b>${reviews.length} →</b></button>` : ''}
      <button class="card exam-entry" id="exam-start">
        <span><b>Пробный экзамен</b><small>Фейсконтроль · 2–3 вопроса → билет</small></span>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>
      </button>
      ${geometryButton()}
      <div class="row-between"><h2>Темы с нуля</h2><button class="chip" id="catalog">Все ${route.length} →</button></div>
      <section class="card lines">${lessons().filter(c=>c!==next).slice(0,3).map(lessonButton).join('')}</section>
      <h2>Мой прогресс</h2>
      <div class="card lines">${bars.map(([tab,name,n,total])=>`<button class="line" data-go="${tab}">${name}<progress max="${total}" value="${n}"></progress><small>${n} / ${total}</small></button>`).join('')}</div>
      <div class="grid-2"><button class="btn btn-secondary" id="btn-blitz5">Блиц · 10 карт</button><button class="btn btn-secondary" id="btn-morning">Перед экзаменом</button></div>
      <div class="card stack"><b>Цель на экзамене</b>
        <div class="grid-3">${[3,4,5].map(m=>`<button class="chip ${state.progress.mode===m?'active':''}" data-set-mode="${m}">На ${m}</button>`).join('')}</div>
        <div class="card-sub">Цель меняет глубину теории и набор типов задач в прогрессе.</div>
      </div>
      <button class="btn btn-secondary" id="btn-sync">Перенести прогресс</button>`;
    el.querySelector('#exam-start').onclick = startExam;
    el.querySelector('#catalog').onclick = () => pushView({type:'catalog'});
    el.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>{
      let tab = b.dataset.go;
      if (tab === 'oral' || tab === 'original') {
        state.fcCat = tab;
        state.fcIndex = 0;
        state.fcRevealed = false;
        tab = 'facecontrol';
      }
      document.querySelector(`[data-tab="${tab}"]`).click();
    });
    el.querySelector('#review')?.addEventListener('click',()=>pushView({type:'blitz5',cards:reviews,idx:0,score:0,revealed:false}));
    el.querySelectorAll('[data-set-mode]').forEach(b=>b.onclick=()=>{
      state.progress.mode = Number(b.dataset.setMode);
      saveProgress();
      render();
    });
    el.querySelector('#btn-blitz5').onclick = () => {
      const cards = [...state.data.facecontrol].sort(()=>Math.random()-.5)
        .sort((a,b)=>Number(due(b))-Number(due(a)) || (state.progress.fc[a.id]||0)-(state.progress.fc[b.id]||0)).slice(0,10);
      pushView({type:'blitz5',cards,idx:0,score:0,revealed:false});
    };
    el.querySelector('#btn-morning').onclick = () => pushView({type:'morning'});
    el.querySelector('#btn-sync').onclick = openSyncModal;
  }

  function renderLesson(el, v) {
    const c = v.card, l = c.lesson;
    const advance = step => { v.step = step; render(); window.scrollTo(0,0); };
    const header = `${c.pages ? `<div class="card-sub">Школково · с. ${c.pages}</div>` : ""}<div class="row-between"><span class="badge badge-blue">${['1 · Разберись','2 · Проверь себя','3 · Вспомни','Итог'][v.step]}</span>
      <progress max="3" value="${Math.min(3,v.step+1)}"></progress></div><h1>${l.title}</h1>`;
    if (v.step === 0) {
      el.innerHTML = header + `<section class="card study">${l.idea}</section><section class="card study example"><b>На примере</b>${l.example}</section>
        <details class="card study"><summary>Показать ответ для экзамена</summary>${answerBlock(c)}</details>
        <button class="btn btn-primary" id="try">Попробовать самому →</button>${geometryLinks(c)}`;
      el.querySelector('#try').onclick=()=>advance(1);
    } else if (v.step === 1) {
      const answered = v.pick !== undefined;
      el.innerHTML = header + `<div class="card study">${l.test}</div>
        ${v.order.map(i=>`<button class="btn option ${answered ? i===0?'correct':i===v.pick?'wrong':'':''}" data-answer="${i}" ${answered?'disabled':''}>${l.choices[i]} ${answered && i===0?'✓':''}</button>`).join('')}
        ${answered ? `<section class="card study example"><b>${v.pick===0?'Верно':'Разберём ответ'}</b>${l.why}</section>
        <button class="btn btn-primary" id="recall">Ответить вслух →</button>` : ''}`;
      el.querySelectorAll('[data-answer]').forEach(b=>b.onclick=()=>{
        v.pick=Number(b.dataset.answer);
        if(v.pick!==0) record(c,1);
        advance(1);
      });
      el.querySelector('#recall')?.addEventListener('click',()=>advance(2));
    } else if (v.step === 2) {
      el.innerHTML = header + `<section class="card study"><b>${formatRich(c.q)}</b>Скажи своими словами. Какие условия важно назвать?</section>
        ${v.open ? `<section class="card study">${answerBlock(c)}</section>
        <div class="grid-2"><button class="btn btn-secondary" data-grade="1">Пока сложно</button><button class="btn btn-primary" data-grade="3">Вспомнил</button></div>` :
        `<details class="card study"><summary>Подсказка</summary>${l.idea}</details><button id="check" class="btn btn-primary">Сверить ответ</button>`}`;
      el.querySelector('#check')?.addEventListener('click',()=>{v.open=true;advance(2)});
      el.querySelector('details')?.addEventListener('toggle',()=>{v.hint=true});
      el.querySelectorAll('[data-grade]').forEach(b=>b.onclick=()=>{
        v.grade = v.pick===0 && !v.hint ? Number(b.dataset.grade) : 1;
        record(c,v.grade);
        v.interval = state.progress.review[c.id] - Date.now();
        advance(3);
      });
    } else {
      const group = state.data.geometry.cards.filter(x=>!!x.tickets.length===!!c.tickets?.length);
      const next = c.pages ? group[(group.indexOf(c)+1)%group.length] : nextLesson();
      el.innerHTML = header + `<div class="card study example"><b>${v.grade===3?'Вспомнил без подсказки':'Урок пройден'}</b>
        ${v.grade===3?'Закрепи ответ позже.':'После ошибки или подсказки полезно вспомнить ответ ещё раз.'}
        Повторение появится на главной через ${v.interval < 3600000 ? '10 минут' : v.interval < 43200000 ? '6 часов' : 'сутки'}.</div>
        <button class="btn btn-primary" id="next">Дальше · ${next.lesson.title} →</button>
        ${l.practice?'<button class="btn btn-secondary" id="solve">Задачи из билетов</button>':''}
        ${geometryLinks(c)}
        ${l.theory ? '<button class="btn btn-secondary" id="read">Открыть теорию</button>' : ''}`;
      el.querySelector('#read')?.addEventListener('click',()=>pushView({type:'theoryDetail',id:theoryId(l)}));
      el.querySelector('#solve')?.addEventListener('click',()=>pushView({type:'practiceDetail',id:l.practice}));
      el.querySelector('#next').onclick=()=>{ state.viewStack.pop(); startLesson(next); };
    }
  }

  function startLesson(card) {
    pushView({type:'lesson',card,step:0,order:[0,1,2].sort(()=>Math.random()-.5)});
  }

  function openSyncModal() {
    const code = btoa(unescape(encodeURIComponent(JSON.stringify(state.progress))));
    openModal('Перенос прогресса', `
      <div class="card-sub">Скопируй этот код, чтобы перенести прогресс на другой телефон или браузер:</div>
      <textarea class="code-box" id="sync-export" readonly>${code}</textarea>
      <button class="btn btn-primary" id="btn-copy-code">Скопировать код</button>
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
        if (![3,4,5].includes(obj.mode) || !['fc','practice','theory','solvedTasks'].every(k=>obj[k] && typeof obj[k]==='object')) throw Error();
        state.progress = { ...defaultProgress(), ...obj, review: obj.review || {} };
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
  function mainQuestions() {
    return state.data.facecontrol.filter(c => c.mainOrder).sort((a,b) => a.mainOrder - b.mainOrder);
  }

  function getFilteredFC() {
    const all = state.data.facecontrol;
    if (state.fcCat === 'main') return mainQuestions();
    if (state.fcCat === 'core') return lessons();
    if (state.fcCat === 'original') return all.filter(c=>!c.theoryId);
    if (state.fcCat === 'notes') return all.filter((c) => c.fromNotes);
    if (state.fcCat === 'exam') return all.filter((c) => !!c.examMark);
    if (state.fcCat === 'all') return all;
    return all.filter((c) => c.cat === state.fcCat);
  }

  function renderFacecontrol(el) {
    const list = getFilteredFC();
    if (state.fcIndex >= list.length) state.fcIndex = 0;
    const card = list[state.fcIndex];
    const showExamRibbon = state.fcCat === 'main' && card?.askedOnExam;
    const doneCount = list.filter((c) => state.progress.fc[c.id] === 3).length;

    el.innerHTML = `
      <h1>Фейсконтроль</h1>
      <div class="card stack">
        <b>Устный допуск</b>
        <div class="card-sub">Ответь на 2–3 вопроса из карточек и теории билетов. Вопросы, которые звучали на зачёте, попадаются чаще. Если все ответы верны, вытянешь билет с двумя вопросами и четырьмя задачами.</div>
        <button class="btn btn-primary" id="btn-start-fc-exam">Пройти фейсконтроль →</button>
      </div>
      <h2>Тренировка по карточкам</h2>
      <select class="search-input" id="fc-find" aria-label="Перейти к вопросу"><option value="">Найти вопрос среди всех карточек</option>
      ${state.data.facecontrol.map(c=>`<option value="${c.id}">${escHtml(c.q)}</option>`).join('')}</select>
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
      <div class="card flashcard${showExamRibbon ? ' has-exam-ribbon' : ''}">
        ${showExamRibbon ? '<span class="exam-ribbon">Было на экзамене</span>' : ''}
        <div class="row-between">
          <div class="row" style="gap:6px;flex-wrap:wrap;">
            ${card.examMark ? `<span class="badge badge-red">★ ${escHtml(card.examMark)}</span>` : ''}
            ${card.fromNotes ? `<span class="badge badge-blue">Конспект${card.photo ? ' · ' + escHtml(card.photo) : ''}</span>` : `<span class="badge">${FC_CATS[card.cat] || 'Доп.'}</span>`}
          </div>
          <span class="dot dot-${state.progress.fc[card.id] || 0}"></span>
        </div>
        <div class="fc-question">${formatRich(card.q)}</div>
        ${state.fcRevealed ? `
          <div class="fc-answer">${answerBlock(card)}</div>
        ` : `
          <div class="card-sub" style="padding-top:10px;">Проговори ответ про себя, затем открой проверку.</div>
        `}
      </div>

      ${card.lesson?`<button class="btn btn-secondary" data-learn="${card.id}">Разобрать на примере →</button>`:''}
      ${!state.fcRevealed ? `
        <button class="btn btn-primary" id="btn-fc-reveal">Показать ответ</button>
      ` : `
        <div class="grid-2">
          <button class="btn btn-soft-red" id="btn-fc-no">Не знал</button>
          <button class="btn btn-green" id="btn-fc-yes">Знал</button>
        </div>
      `}
      <div class="row-between">
        <button class="btn btn-secondary btn-sm" id="btn-fc-prev">← Пред.</button>
        <button class="btn btn-secondary btn-sm" id="btn-fc-shuffle">Случайная</button>
        <button class="btn btn-secondary btn-sm" id="btn-fc-next">След. →</button>
      </div>
      ` : '<div class="card">Нет карточек в этой категории.</div>'}
    `;

    el.querySelector('#fc-find').onchange = e => {
      if (!e.target.value) return;
      state.fcCat = 'all';
      state.fcIndex = state.data.facecontrol.findIndex(c=>c.id===e.target.value);
      state.fcRevealed = false;
      render();
    };
    el.querySelector('#btn-start-fc-exam').onclick = startExam;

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
      if (rev) rev.onclick = () => {
        state.fcRevealed = true;
        haptic('light');
        render();
        el.querySelector('.flashcard').scrollIntoView({ block:'start' });
      };
      const no = el.querySelector('#btn-fc-no');
      if (no) no.onclick = () => {
        record(card, 1);
        haptic('warning');
        state.fcIndex = (state.fcIndex + 1) % list.length;
        state.fcRevealed = false;
        render();
      };
      const yes = el.querySelector('#btn-fc-yes');
      if (yes) yes.onclick = () => {
        record(card, 3);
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
        state.fcIndex = (state.fcIndex + 1 + Math.floor(Math.random() * (list.length - 1))) % list.length;
        state.fcRevealed = false;
        showToast('Случайная карточка');
        render();
      };
    }
  }

  function pick(list) {
    return list[Math.floor(Math.random() * list.length)];
  }

  function sameExamTopic(a,b) {
    return a.id === b.id ||
      !!(a.examTopic && a.examTopic === b.examTopic) ||
      !!a.related?.includes(b.id) || !!b.related?.includes(a.id);
  }

  function pickExamQuestion(pool) {
    const main = pool.filter(c => c.mainOrder);
    if (!main.length || Math.random() >= 0.85) return pick(pool);
    // В основной подборке у подтверждённых вопросов двойной вес.
    return pick([...main, ...main.filter(c => c.askedOnExam)]);
  }

  function buildExam() {
    const original = state.data.facecontrol.filter(c => !c.theoryId);
    const oral = state.data.facecontrol.filter(c => c.theoryId);
    const first = pickExamQuestion(original);
    const second = pick(oral.filter(c => !sameExamTopic(c, first)));
    const cards = [first, second];
    if (Math.random() < 0.5) {
      const geometry = state.data.geometry.cards.filter(c =>
        c.tickets.length && theoryId(c.lesson) !== second.theoryId &&
        !c.related.includes(first.id)
      );
      const remaining = original.filter(c => cards.every(previous => !sameExamTopic(c, previous)));
      cards.push(geometry.length && Math.random() < 0.2 ? pick(geometry) : pickExamQuestion(remaining));
    }
    for (let i = cards.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [cards[i], cards[j]] = [cards[j], cards[i]];
    }
    return { type:'exam', cards, idx:0, wrong:[], revealed:false };
  }

  function startExam() {
    haptic('medium');
    pushView(buildExam());
  }

  function renderFacecontrolExam(el, ex) {
    const redraw = () => {
      render();
      window.scrollTo(0,0);
    };
    const total = ex.cards.length;
    if (ex.idx === total) {
      const passed = !ex.wrong.length;
      el.innerHTML = `
        <div class="card stack">
          <span class="card-sub">Этап 1 из 2 · Верно ${total - ex.wrong.length} из ${total}</span>
          <h1>${passed ? 'Фейсконтроль пройден' : 'Разберём ошибки'}</h1>
          <div>${passed ? 'Теперь вытяни один из 30 билетов. В нём два вопроса по теории и четыре задачи.' : 'Сверь ответы ниже и попробуй снова. Эти вопросы вернутся на главную через 10 минут.'}</div>
          ${passed ? '<button class="btn btn-primary" id="draw-ticket">Вытянуть билет →</button>' : ''}
          <button class="btn btn-secondary" id="btn-ex-retry">Новый фейсконтроль</button>
          <button class="chip" id="btn-ex-exit">Выйти из тренировки</button>
        </div>
        ${ex.wrong.map(c => `<section class="card stack">
          <b>${formatRich(c.q)}</b><div class="fc-answer">${answerBlock(c)}</div>
          ${c.lesson ? lessonButton(c) : ''}
          ${c.theoryId ? `<button class="btn btn-secondary" data-detail="${c.theoryId}">Разобрать теорию</button>` : ''}
        </section>`).join('')}`;
      el.querySelectorAll('[data-detail]').forEach(b => b.onclick = () => pushView({type:'theoryDetail',id:b.dataset.detail}));
      el.querySelector('#btn-ex-exit').onclick = goBack;
      el.querySelector('#btn-ex-retry').onclick = () => {
        state.viewStack.pop();
        startExam();
      };
      const draw = el.querySelector('#draw-ticket');
      if (draw) draw.onclick = () => {
        state.viewStack.pop();
        state.tab = 'tickets';
        pushView({type:'ticketSim', num:pick(state.data.tickets).num, fresh:true});
      };
      return;
    }
    const card = ex.cards[ex.idx];
    const topic = card.theoryId && state.data.theory.find(t=>t.id===card.theoryId);
    el.innerHTML = `
      <div class="row-between"><b>Фейсконтроль</b><button class="chip" id="btn-ex-cancel">Выйти</button></div>
      <div class="row-between"><span class="card-sub">Этап 1 из 2 · Вопрос ${ex.idx+1} из ${total}</span>
        <progress value="${ex.idx+1}" max="${total}"></progress></div>
      <section class="card flashcard">
        <div class="fc-question">${formatRich(card.q)}</div>
        ${ex.revealed ? `<div class="fc-answer">${answerBlock(card)}</div>
          <div class="card-sub">${topic ? 'Теория · Билеты № ' + topic.tickets.join(', ') : card.pages ? 'Школково · с. ' + card.pages : 'Карточка фейсконтроля'}</div>`
          : '<div class="card-sub">Ответь вслух, как преподавателю. Потом сверь формулировку и условия.</div>'}
      </section>
      ${ex.revealed ? `<div class="grid-2">
        <button class="btn btn-secondary" id="btn-ex-no">Нужно повторить</button>
        <button class="btn btn-primary" id="btn-ex-yes">Ответил верно</button>
      </div>` : '<button class="btn btn-primary" id="btn-ex-rev">Сверить ответ</button>'}`;
    el.querySelector('#btn-ex-cancel').onclick = goBack;
    if (!ex.revealed) {
      el.querySelector('#btn-ex-rev').onclick = () => { ex.revealed = true; redraw(); };
      return;
    }
    function grade(ok) {
      if (!ok) ex.wrong.push(card);
      record(card,ok ? 3 : 1);
      haptic(ok ? 'success' : 'light');
      ex.idx++;
      ex.revealed = false;
      redraw();
    }
    el.querySelector('#btn-ex-no').onclick = () => grade(false);
    el.querySelector('#btn-ex-yes').onclick = () => grade(true);
  }


  // ==================== 3. THEORY ====================
  function renderTheoryList(el) {
    const q = state.theorySearch.toLowerCase().trim();
    const list = state.data.theory.filter((item) => {
      if (state.theoryFilter !== 'all' && item.topic !== state.theoryFilter) return false;
      if (state.theoryOnlyUnlearned && state.progress.theory[item.id] === 3) return false;
      if (q && !item.title.toLowerCase().includes(q) && !item.quick.toLowerCase().includes(q) && !state.data.spoken[item.id]?.text.toLowerCase().includes(q)) return false;
      return true;
    });

    el.innerHTML = `
      <input class="search-input" id="th-search" placeholder="Поиск по 55 вопросам теории…" value="${escHtml(state.theorySearch)}" />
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
          const tInfo = TOPICS[item.topic] || { icon: '', name: '' };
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
          <button class="btn btn-secondary btn-sm" id="btn-speak">Расскажи вслух</button>
        </div>
        <div class="card-title" style="font-size:17px;margin:0;">${escHtml(item.title)}</div>
        <div class="row" style="flex-wrap:wrap;gap:6px;">
          ${item.tickets.map((bn) => `<button class="btn btn-secondary btn-sm" data-jump-ticket="${bn}">Весь билет №${bn}</button>`).join('')}
        </div>
        <div id="speak-box" class="hidden card" style="background:var(--surface-2);text-align:center;">
          <div class="card-sub">Дай определение, назови условия и приведи пример.</div>
          <div style="font-size:28px;font-weight:800;margin:6px 0;" id="speak-clock">02:00</div>
          <button class="btn btn-primary btn-sm" id="btn-speak-stop">Показать ответ и свериться</button>
        </div>
      </div>

      <div id="th-answer-area" class="stack">
        <div class="card">${answerBlock(item)}</div>
        ${linkedLessons().filter(c=>theoryId(c.lesson)===id).map(lessonButton).join('')}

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
          ${prevItem ? `<button class="btn btn-secondary btn-sm" id="btn-th-prev">← Пред.</button>` : `<button class="btn btn-secondary btn-sm" id="btn-report">Ошибка</button>`}
          ${prevItem ? `<button class="btn btn-secondary btn-sm" id="btn-report">Ошибка</button>` : ''}
          ${nextItem ? `<button class="btn btn-primary btn-sm" id="btn-th-next">Следующий →</button>` : ''}
        </div>
      </div>
    `;

    // Keep the short answer visible while the longer sections open independently.
    el.querySelectorAll('#th-answer-area > .layer-box:not(.layer-quick):not(.hidden)').forEach(box => {
      const section = document.createElement('details');
      section.className = box.className;
      section.open = false;
      const title = document.createElement('summary');
      title.textContent = box.querySelector('.layer-head span').textContent.replace('● ', '');
      box.querySelector('.layer-head span').remove();
      section.append(title, ...box.childNodes);
      box.replaceWith(section);
    });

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
        <div class="card-title" style="margin:0 0 4px;">Практика по типам задач</div>
        <div class="card-sub">Всего 23 типа закрывают все 120 задач из 30 билетов. Внутри каждого типа — алгоритм, ошибки и реальные задачи с решениями.</div>
      </div>

      ${geometryButton()}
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
        ${lessons().filter(c=>c.lesson.practice===typeId).map(lessonButton).join('')}
        <div class="formula-box">${formatRich(pt.formula)}</div>
      </div>

      <div class="card stack">
        <div class="card-title" style="margin:0;">Алгоритм решения</div><div class="card-sub">Попробуй назвать следующий шаг до того, как откроешь его.</div>
        ${pt.algorithm.map((step, i) => `
          <div class="step-item"><strong>${i + 1}.</strong> ${formatRich(step)}</div>
        `).join('')}
        ${pt.mistakes.length ? `
          <div class="mistake-box">
            <strong>Типичные ошибки:</strong><br/>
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

      <div class="card-title" style="padding:4px 2px 0;">Задачи из билетов (${tasks.length})</div>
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
              <button class="btn btn-secondary btn-sm" data-toggle-sol="${key}">Показать решение</button>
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

    const steps = [...el.querySelectorAll('.step-item')];
    if (steps.length > 1) {
      const next = document.createElement('button');
      next.className = 'btn btn-secondary';
      let shown = 1;
      const reveal = () => {
        steps.forEach((step,i) => step.hidden = i >= shown);
        next.textContent = shown === steps.length ? 'Начать заново' : `Сверить шаг ${shown+1} из ${steps.length}`;
      };
      next.onclick = () => { shown = shown % steps.length + 1; reveal(); };
      steps.at(-1).after(next);
      reveal();
    }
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
        b.textContent = hidden ? 'Показать решение' : 'Скрыть решение';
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
            <div class="card-sub">Готов: ${readyHigh} · Частично: ${readyMid} · ⚪ Осталось: ${30 - readyHigh - readyMid}</div>
          </div>
        </div>
        <button class="btn btn-primary" id="btn-rand-ticket">Вытянуть случайный билет</button>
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

  function renderTicketSim(el, num, fresh = false) {
    const ticket = state.data.tickets.find((t) => t.num === num);
    if (!ticket) return goBack();
    const checks = {};
    let elapsed = 0;

    const theoryObjs = ticket.theoryIds.map((id) => state.data.theory.find((x) => x.id === id)).filter(Boolean);

    el.innerHTML = `
      ${fresh ? '<div class="card-sub">Этап 2 из 2 · Новая попытка</div>' : ''}
      <div class="card row-between">
        <div>
          <div class="card-title" style="margin:0;">Экзаменационный билет №${num}</div>
          <div class="card-sub">2 теории + 4 практики · Отмечай, что решил</div>
        </div>
        <div class="timer-pill" id="ticket-clock">00:00</div>
      </div>

      <div class="card-title" style="padding:2px 2px 0;">Теория</div>
      ${theoryObjs.map((q, idx) => `
        <div class="card stack">
          <div class="row-between">
            <span class="badge badge-blue">Теория ${idx + 1}</span>
            <label class="row" style="gap:6px;font-size:13px;font-weight:600;cursor:pointer;">
              <input type="checkbox" data-sim-check="t${idx}" /> Знаю
            </label>
          </div>
          <div style="font-weight:700;">${escHtml(q.title)}</div>
          <button class="btn btn-secondary btn-sm" data-sim-th="${idx}">Показать ответ</button>
          <div id="sim-th-${idx}" class="hidden stack" style="border-top:1px dashed var(--border);padding-top:10px;">
            ${answerBlock(q)}
            <details><summary>Полный ответ по билету</summary>
              ${q.full.map((p) => `<p class="para">${formatRich(p)}</p>`).join('')}
            </details>
          </div>
        </div>
      `).join('')}

      <div class="card-title" style="padding:4px 2px 0;">Практика</div>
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
            ${tk.num===2 ? `<details class="first-step"><summary>С чего начать?</summary>
              <p>${state.data.geometry.hints[num]}</p>
              ${!fresh ? state.data.geometry.cards.filter(c=>c.tickets.includes(num)).map(lessonButton).join('') : ''}
            </details>` : ''}
            <div class="row" style="flex-wrap:wrap;">
              ${pt ? `<button class="btn btn-secondary btn-sm" data-sim-hint="${tk.num}">Алгоритм</button>` : ''}
              <button class="btn btn-secondary btn-sm" data-sim-sol="${tk.num}">Решение</button>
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
        <div class="card-sub">Самопроверка по билету №${num}</div>
        <div style="font-size:28px;font-weight:800;" id="sim-grade">Отметь выполненные пункты</div>
        <button class="btn btn-primary" id="btn-another-ticket">Другой случайный билет</button>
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
      document.getElementById('sim-grade').textContent = `${total} из 6 выполнено`;
    }

    el.querySelectorAll('[data-sim-check]').forEach((cb) => {
      const id = cb.dataset.simCheck;
      const isTheory = id.startsWith('t');
      const key = isTheory ? ticket.theoryIds[Number(id.slice(1))] : num + '-' + id.slice(1);
      const saved = isTheory ? state.progress.theory[key] : state.progress.solvedTasks[key];
      cb.checked = checks[id] = !fresh && (isTheory ? saved === 3 : !!saved);
      cb.onchange = () => {
        checks[id] = cb.checked;
        if (fresh && !cb.checked) {
          const marks = isTheory ? state.progress.theory : state.progress.solvedTasks;
          if (saved === undefined) delete marks[key];
          else marks[key] = saved;
        } else if (isTheory) state.progress.theory[key] = cb.checked ? 3 : 2;
        else state.progress.solvedTasks[key] = cb.checked;
        bumpActivity();
        haptic('light');
        updateGrade();
      };
    });

    updateGrade();
    el.querySelectorAll('[data-sim-th]').forEach((b) => {
      b.onclick = () => {
        const box = document.getElementById(`sim-th-${b.dataset.simTh}`);
        const h = box.classList.toggle('hidden');
        b.textContent = h ? 'Показать ответ' : 'Скрыть ответ';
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
        b.textContent = h ? 'Решение' : 'Скрыть решение';
        if (!h) renderMath(box);
      };
    });

    el.querySelector('#btn-another-ticket').onclick = () => {
      const nextNum = pick(state.data.tickets.filter(t=>t.num!==num)).num;
      state.viewStack[state.viewStack.length - 1] = { type: 'ticketSim', num: nextNum, fresh };
      render();
      window.scrollTo({ top: 0, behavior: 'instant' });
    };
  }

  // ==================== SPECIAL MODES: BLITZ 5 MIN & MORNING ====================
  function renderBlitz5(el, view) {
    if (view.idx >= view.cards.length) {
      el.innerHTML = `
        <div class="card stack" style="text-align:center;padding:24px 16px;">
          <div class="card-title" style="font-size:20px;">Повторение завершено</div>
          <div class="card-sub">Знал: <strong>${view.score} из ${view.cards.length}</strong></div>
          <button class="btn btn-primary" id="btn-b5-done">Вернуться</button>
        </div>
      `;
      el.querySelector('#btn-b5-done').onclick = () => goBack();
      return;
    }
    const card = view.cards[view.idx];
    el.innerHTML = `
      <div class="row-between">
        <span class="badge badge-blue">Повторение · ${view.idx + 1}/${view.cards.length}</span>
        <span class="badge badge-green">Знал: ${view.score}</span>
      </div>
      <div class="card flashcard">
        <div class="fc-question">${formatRich(card.q)}</div>
        ${view.revealed ? `<div class="fc-answer">${answerBlock(card)}</div>` : `<div class="card-sub">Вспомни ответ и нажми кнопку ниже</div>`}
      </div>
      ${!view.revealed ? `
        <button class="btn btn-primary" id="b5-rev">Показать ответ</button>
      ` : `
        <div class="grid-2">
          <button class="btn btn-soft-red" id="b5-no">Не знал</button>
          <button class="btn btn-green" id="b5-yes">Знал</button>
        </div>
      `}
    `;
    const rev = el.querySelector('#b5-rev');
    if (rev) rev.onclick = () => { view.revealed = true; render(); };
    const no = el.querySelector('#b5-no');
    if (no) no.onclick = () => { record(card, 1); view.idx++; view.revealed = false; render(); };
    const yes = el.querySelector('#b5-yes');
    if (yes) yes.onclick = () => { record(card, 3); view.score++; view.idx++; view.revealed = false; render(); };
  }

  function renderMorningMode(el) {
    el.innerHTML = `
      <div class="card" style="background:var(--accent-soft);border-color:rgba(37,99,235,.25);">
        <div class="card-title" style="margin:0 0 4px;">Режим «Утро перед экзаменом»</div>
        <div class="card-sub">Короткие устные ответы на 55 вопросов. Формулы и подробности открываются под ответом.</div>
      </div>
      <div class="stack">
        ${state.data.theory.map((q) => `
          <div class="card stack" style="gap:6px;">
            <div class="row-between">
              <span class="badge">Бил. ${q.tickets.join(', ')}</span>
              <span class="dot dot-${state.progress.theory[q.id] || 0}"></span>
            </div>
            <div style="font-weight:700;font-size:14.5px;">${escHtml(q.title)}</div>
            ${answerBlock(q)}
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
      <input class="search-input" id="cs-search" placeholder="Найти формулу (например: синус, Лопиталь, Крамер)…" />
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
    setInterval(updateClock, 30000);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && state.tab === 'home' && !state.viewStack.length && state.data.facecontrol.length) render();
    });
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
        syncBackButton();
        haptic('light');
        render();
        window.scrollTo({ top: 0, behavior: 'instant' });
      };
    });

    try {
      const [theory, tickets, practiceTypes, facecontrol, geometry, spoken, cheatsheet] = await Promise.all([
        fetch('data/theory.json').then((r) => r.json()),
        fetch('data/tickets.json').then((r) => r.json()),
        fetch('data/practice_types.json').then((r) => r.json()),
        fetch('data/facecontrol.json?v=12').then((r) => r.json()),
        fetch('data/geometry.json?v=7').then(r=>r.json()),
        fetch('data/spoken.json?v=8').then(r=>r.json()),
        fetch('data/cheatsheet.json').then((r) => r.json()),
      ]);
      state.data = { theory, tickets, practiceTypes, facecontrol, geometry, spoken, cheatsheet };
      updateClock();
      render();
    } catch (err) {
      document.getElementById('main-content').innerHTML = `
        <div class="card">
          <div class="card-title">Ошибка загрузки данных</div>
          <div class="card-sub">Проверь подключение и открой приложение заново. ${escHtml(err.message)}</div>
        </div>
      `;
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
