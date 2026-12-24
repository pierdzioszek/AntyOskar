/* ============================================================
   AntyOskar - twój elektroniczny kompan lurku.
   Wklej do: Ustawienia → Własny JS (jedyny skrypt; zastępuje wszystkie poprzednie).
   Ustawienia panelu zapisują się w localStorage (klucz karabin_filters_v1; nazwa zostaje ze starych czasów, żeby ustawienia nie przepadły).

   Jak dodać nową funkcję: dopisz obiekt do tablicy FEATURES (sekcja niżej):
     id, group ('threads' | 'look'), label, hint
     filter(thread, facts) -> { key, why } | null   (ukrywanie wątków)
     css                   -> string CSS włączany razem z funkcją
     on() / off() / nodes()-> zmiany w DOM (włączenie, wyłączenie, nowe elementy)
   ============================================================ */
(function () {
  'use strict';
  if (window.__klCleanup) { try { window.__klCleanup(); } catch (e) { /* stara instancja */ } }

  const LS_KEY = 'karabin_filters_v1';
  const ID = { panel: 'kl-panel', btn: 'kl-nav-btn', style: 'kl-style' };

  const DEFAULTS = {
    features: {
      poll: true, portrait: true, karalinka: true, words: true, files: true, videos: true, formResize: true,
      botStatus: true, banner: true, globalMsg: true, navNames: true, hideBtn: true, hiddenBoards: true,
      spoilers: false,     // wyjątek: domyślnie wyłączone, użytkownik włącza sam
    },
    ratio: 1.2,          // próg "pionowego" wideo: wysokość / szerokość
    wordsOff: [],        // wpisy z listy wyłączone oczkiem (zostają na liście, ale nie działają)
    words: '',           // lista słów zakazanych, jedno wyrażenie na linię
    wordsWhole: false,   // tylko całe słowa
    wordsFold: true,     // ignoruj polskie znaki (ż = z, ł = l …)
    keys: { addWord: 'Ctrl+Shift+X', panel: '' },   // skróty klawiszowe (pusty = wyłączony)
    openKeys: false,
    openWords: false,    // czy lista słów jest rozwinięta w panelu
    native: true,        // ukrywaj tak jak ręcznie: zapis w ustawieniach strony (lista „Ukryte wątki”, katalog)
    auto: {},            // wątki ukryte przez skrypt: {"b:123": {why, t}}
    ignore: {},          // wątki, które użytkownik sam odkrył: filtr ich nie rusza
    form: { ex: 0, h: 0 }, // rozmiar okna komentarza: dodatkowa szerokość (px, symetrycznie) i wysokość (0 = domyślna)
    openVideos: false,
    videos: [],          // zakazane filmiki: {key, title, author, url, added}
    channels: [],        // zakazane kanały YouTube (nazwy)
    channelsOff: [],     // kanały wyłączone oczkiem (zostają na liście, ale nie działają)
    openFiles: false,    // czy lista plików jest rozwinięta w panelu
    files: [],           // zakazane pliki: {name, info, thumb, added}
    filesName: false,    // czy do dopasowania liczy się też nazwa pliku
    panelOpen: false,
    collapsed: false,
    pos: null,           // {left, top} po ręcznym przesunięciu; null = pod "Obserwowanymi"
  };

  /* ---------- pomocnicze ---------- */
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const clamp = (n, a, b) => Math.min(Math.max(n, a), b);
  const safe = (fn) => { try { return fn(); } catch (e) { console.error('[AntyOskar]', e); } };
  let dead = false;                       // po sprzątaniu stara instancja nic już nie robi
  const timers = [];
  const later = (fn, ms) => { const id = setTimeout(() => { if (!dead) fn(); }, ms); timers.push(id); return id; };
  const isThreadPage = () => !!$('.postingMode');
  const fold = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l');

  const h = (tag, attrs, ...kids) => {
    const e = document.createElement(tag);
    for (const k in (attrs || {})) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    kids.flat().forEach((c) => { if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c)); });
    return e;
  };

  /* ---------- ustawienia ---------- */
  const load = () => {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(LS_KEY) || '{}') || {}; } catch (e) { saved = {}; }
    const out = Object.assign({}, DEFAULTS, saved, { features: Object.assign({}, DEFAULTS.features, saved.features || {}) });
    out.keys = Object.assign({}, DEFAULTS.keys, saved.keys || {});
    out.wordsOff = (Array.isArray(saved.wordsOff) ? saved.wordsOff : []).filter((x) => typeof x === 'string');
    out.form = Object.assign({ ex: 0, h: 0 }, saved.form && typeof saved.form === 'object' ? saved.form : {});
    out.auto = saved.auto && typeof saved.auto === 'object' ? saved.auto : {};
    out.ignore = saved.ignore && typeof saved.ignore === 'object' ? saved.ignore : {};
    out.videos = (Array.isArray(saved.videos) ? saved.videos : []).filter((e) => e && typeof e.key === 'string' && e.key);
    out.channels = (Array.isArray(saved.channels) ? saved.channels : []).filter((c) => typeof c === 'string' && c.trim());
    out.channelsOff = (Array.isArray(saved.channelsOff) ? saved.channelsOff : []).filter((x) => typeof x === 'string');
    out.files = (Array.isArray(saved.files) ? saved.files : []).filter((e) => e && typeof e.info === 'string' && e.info);
    return out;
  };
  const S = load();
  const save = () => { try { localStorage.setItem(LS_KEY, JSON.stringify(S)); } catch (e) { /* brak miejsca / tryb prywatny */ } };

  /* ---------- fakty o wątku (tekst OP, temat, wideo) ---------- */
  const factsCache = new WeakMap();
  const facts = (t) => {
    let f = factsCache.get(t);
    if (f) return f;
    const msg = $('.post.op .postMessage', t);
    let text = '';
    if (!msg && t.classList.contains('catalogCard')) {              // katalog: tylko skrót treści z karty
      f = { text: (($('.teaser', t) || {}).textContent || '').trim(), subject: '', lower: null, folded: null };
      f.all = f.text;
      factsCache.set(t, f);
      return f;
    }
    if (msg) {
      const c = msg.cloneNode(true);
      c.querySelectorAll('br').forEach((b) => b.replaceWith('\n'));  // textContent gubi <br>
      text = c.textContent;
    }
    const subj = $('.opContainer .subject, .post.op .subject', t);
    const subject = subj ? subj.textContent.trim() : '';
    f = { text, subject, all: (subject ? subject + '\n' : '') + text, lower: null, folded: null };
    factsCache.set(t, f);
    return f;
  };

  /* ---------- słowa zakazane ---------- */
  let wordRules = [];
  let wordErrors = [];
  const compileWords = () => {
    wordRules = []; wordErrors = [];
    for (const raw of S.words.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || S.wordsOff.indexOf(line) >= 0) continue;     // wyłączone oczkiem
      try {
        const m = line.match(/^\/(.+)\/([a-z]*)$/i);
        if (m) {
          wordRules.push({ label: line, re: new RegExp(m[1], m[2].indexOf('i') < 0 ? m[2] + 'i' : m[2]), mode: 'raw' });
        } else {
          const term = (S.wordsFold ? fold(line) : line.toLowerCase()).replace(/\s+/g, ' ');   // fraza: spacje = dowolny biały znak
          const esc = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const src = S.wordsWhole ? '(?<![\\p{L}\\p{N}_])' + esc + '(?![\\p{L}\\p{N}_])' : esc;
          wordRules.push({ label: line, re: new RegExp(src, 'u'), mode: S.wordsFold ? 'fold' : 'lower' });
        }
      } catch (e) { wordErrors.push(line); }
    }
  };
  const wordHit = (t) => {
    if (!wordRules.length) return null;
    const f = facts(t);
    if (f.lower == null) { const flat = f.all.replace(/\s+/g, ' '); f.lower = flat.toLowerCase(); f.folded = fold(flat); }
    for (const r of wordRules) {
      const hay = r.mode === 'raw' ? f.all : r.mode === 'fold' ? f.folded : f.lower;
      if (r.re.test(hay)) return r.label;
    }
    return null;
  };

  /* ---------- zakazane pliki ---------- */
  const clip = (str, n) => (str.length > (n || 28) ? str.slice(0, (n || 28) - 1) + '…' : str);
  // plik rozpoznajemy po tekście "(621.75K, 1039x1711)" (rozmiar, wymiary, czas); nazwa opcjonalnie
  const fileKeyOf = (e) => (S.filesName ? (e.name || '').toLowerCase() + '\u0001' : '') + e.info.toLowerCase();
  let fileKeys = new Set();
  const compileFiles = () => { fileKeys = new Set(S.files.map(fileKeyOf)); };
  const fileSig = (f) => {
    const ft = $('.fileText', f);
    if (!ft || $('.fileEmbed', f)) return null;    // embed (np. YouTube) to nie plik
    const m = ft.textContent.replace(/\s+/g, ' ').trim().match(/\(([^()]*)\)$/);
    if (!m) return null;
    const a = $('a', ft);
    const img = $('a.fileThumb img', f);
    return { name: a ? (a.getAttribute('download') || a.textContent).trim() : '', info: m[1].trim(), thumb: img ? img.getAttribute('src') || '' : '' };
  };
  const fileBlocked = (sig) => fileKeys.has(fileKeyOf(sig));
  // ikona przy pliku: czerwona, gdy plik jest na liście; podpowiedź zmieniona na czas działania funkcji
  const decorateFiles = (force) => {
    const on = force == null ? S.features.files : force;
    $$('.file').forEach((f) => {
      const btn = $('.lightboxTriggerBtn', f);
      if (!btn || $('.fileEmbed', f)) return;
      const sig = on ? fileSig(f) : null;
      const blocked = !!sig && fileBlocked(sig);
      f.classList.toggle('kl-fileblocked', blocked);
      if (on) {
        if (btn.dataset.klTitle == null) btn.dataset.klTitle = btn.title;
        btn.title = blocked ? 'Plik jest na liście zakazanych (kliknij, aby usunąć z listy)' : 'Oznacz plik jako niechciany (lista zakazanych plików)';
      } else if (btn.dataset.klTitle != null) { btn.title = btn.dataset.klTitle; delete btn.dataset.klTitle; }
    });
  };

  /* ---------- zakazane filmiki (YouTube) i kanały ---------- */
  const YT = /(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:embed\/|watch\?(?:[^#]*&)?v=|shorts\/|live\/|v\/))([\w-]{11})/i;
  const LB_SVG = '<svg viewBox="0 0 34 14" aria-hidden="true" focusable="false"><rect x="1" y="3.5" width="7" height="7" rx="1" opacity=".55"/><rect x="26" y="3.5" width="7" height="7" rx="1" opacity=".55"/><rect x="10" y="1" width="14" height="12" rx="1.5"/><path d="M12 11l3.5-4 2.5 2.5 1.5-1.5 3 3"/><circle cx="20" cy="4.6" r="1.1" class="lbDot"/></svg>';
  const isEmbedFile = (f) => !!($('.fileEmbed', f) || /^\s*Embed:/.test(($('.fileText', f) || {}).textContent || ''));
  // filmik rozpoznajemy po ID z linku lub odtwarzacza (adres to jedyny pewny identyfikator)
  const videoSig = (f) => {
    if (!isEmbedFile(f)) return null;
    const ifr = $('.fileEmbed iframe', f), a = $('.fileText a', f);
    const src = (ifr && ifr.getAttribute('src')) || '', href = (a && a.getAttribute('href')) || '';
    const m = YT.exec(src) || YT.exec(href);
    const id = m ? m[1] : null;
    const key = id ? 'yt:' + id : (href || src).replace(/^https?:\/\/(www\.)?/i, '').replace(/[?#].*$/, '').toLowerCase();
    if (!key) return null;
    const pm = /^f(\d+)_/.exec(f.id || '');
    return { key, id, title: a ? a.textContent.replace(/\s+/g, ' ').trim() : '', url: href || src, postId: pm ? pm[1] : '' };
  };
  let videoKeys = new Set(), channelSet = new Set();
  const compileVideos = () => {
    videoKeys = new Set(S.videos.map((v) => v.key));
    channelSet = new Set(S.channels.filter((c) => S.channelsOff.indexOf(c) < 0).map((c) => fold(c).replace(/\s+/g, ' ').trim()));
  };
  // cache: ID filmiku -> nazwa kanału (nazwę podaje serwer strony w JSON posta, nie ma jej w HTML)
  const YT_CACHE = 'karabin_ytcache_v1';
  let ytCache = {};
  try { ytCache = JSON.parse(localStorage.getItem(YT_CACHE) || '{}') || {}; } catch (e) { ytCache = {}; }
  const saveYtCache = () => {
    const ks = Object.keys(ytCache);
    if (ks.length > 600) ks.slice(0, ks.length - 500).forEach((k) => delete ytCache[k]);
    try { localStorage.setItem(YT_CACHE, JSON.stringify(ytCache)); } catch (e) { /* ignoruj */ }
  };
  const findAuthor = (j, id, depth) => {
    if (!j || typeof j !== 'object' || (depth || 0) > 6) return '';
    if (typeof j.embed_author === 'string' && j.embed_author && (!j.embed_url || String(j.embed_url).indexOf(id) >= 0)) return j.embed_author;
    for (const k in j) { const r = findAuthor(j[k], id, (depth || 0) + 1); if (r) return r; }
    return '';
  };
  const authorPending = new Set(), authorFailed = new Set(), authorQueue = [];
  let authorBusy = 0;
  const pumpAuthors = () => {
    while (!dead && authorBusy < 2 && authorQueue.length) {
      const job = authorQueue.shift();
      authorBusy++;
      fetch('/' + encodeURIComponent(job.board) + '/post/' + encodeURIComponent(job.post) + '.json', { credentials: 'same-origin' })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((j) => { const a = findAuthor(j, job.id); if (a) { ytCache[job.id] = a; saveYtCache(); } else authorFailed.add(job.id); })
        .catch(() => authorFailed.add(job.id))
        .then(() => { authorBusy--; authorPending.delete(job.id); if (dead) return; syncAuthors(); evaluateAll(); pumpAuthors(); });
    }
  };
  const wantAuthor = (f, sig) => {
    if (!sig.id || ytCache[sig.id] || authorPending.has(sig.id) || authorFailed.has(sig.id) || !sig.postId || typeof fetch !== 'function') return;
    const th = f.closest('.thread');
    const board = (th && th.dataset.board) || (location.pathname.split('/')[1] || 'b');
    authorPending.add(sig.id);
    authorQueue.push({ id: sig.id, board, post: sig.postId });
    pumpAuthors();
  };
  const syncAuthors = () => {                        // dopisz nazwy kanałów do wpisów na liście
    let ch = false;
    S.videos.forEach((v) => { const id = v.key.slice(3); if (v.key.indexOf('yt:') === 0 && !v.author && ytCache[id]) { v.author = ytCache[id]; ch = true; } });
    if (ch) { save(); renderVideos(); }
  };
  // ikona przy embedach: strona nie daje jej filmikom, bo nie ma pliku do Lightboxa – dorabiamy taką samą
  const decorateVideos = (force) => {
    const on = force == null ? S.features.videos : force;
    $$('.file').forEach((f) => {
      if (!isEmbedFile(f)) return;
      const info = $('.fileInfo', f);
      let btn = $('.lightboxTriggerBtn', f);
      if (!on) {
        if (btn && btn.dataset.klAdded) { const prev = btn.previousSibling; btn.remove(); if (prev && prev.nodeType === 3 && !prev.textContent.trim()) prev.remove(); }
        f.classList.remove('kl-fileblocked');
        return;
      }
      if (!btn && info) {
        btn = h('button', { type: 'button', class: 'inlineActionBtn lightboxTriggerBtn', 'data-kl-added': '1', 'aria-label': 'Oznacz filmik jako niechciany' });
        btn.innerHTML = LB_SVG;
        info.append(document.createTextNode(' '), btn);
      }
      const sig = videoSig(f);
      const blocked = !!sig && videoKeys.has(sig.key);
      f.classList.toggle('kl-fileblocked', blocked);
      if (btn && btn.dataset.klAdded) btn.title = blocked ? 'Filmik jest na liście zakazanych (kliknij, aby usunąć z listy)' : 'Oznacz filmik jako niechciany (lista zakazanych filmików)';
    });
  };

  /* ---------- pasek działów: jednolity odstęp ---------- */
  const fixNavGap = () => {
    const menu = document.getElementById('menu');
    if (!menu || !S.features.navNames) return;
    const groups = $$('.navGroup', menu).filter((g) => g.offsetParent !== null);
    if (groups.length < 2) { menu.style.removeProperty('--kl-navfix'); return; }
    menu.style.setProperty('--kl-navfix', '0px');
    const links = (g) => $$('a[data-short]', g).filter((a) => a.offsetParent !== null).map((a) => a.getBoundingClientRect());
    const sameLine = (a, b) => Math.abs(a.top - b.top) < Math.max(4, a.height / 2);
    let inner = null;
    for (const g of groups) {
      const l = links(g);
      for (let i = 0; i + 1 < l.length && inner == null; i++) if (sameLine(l[i], l[i + 1])) inner = l[i + 1].left - l[i].right;
      if (inner != null) break;
    }
    if (inner == null) return;
    const gaps = [];
    for (let i = 0; i + 1 < groups.length; i++) {
      const a = links(groups[i]), b = links(groups[i + 1]);
      if (a.length && b.length && sameLine(a[a.length - 1], b[0])) gaps.push(b[0].left - a[a.length - 1].right);
    }
    if (!gaps.length) return;
    const avg = gaps.reduce((x, y) => x + y, 0) / gaps.length;
    menu.style.setProperty('--kl-navfix', (Math.round((inner - avg) * 10) / 10) + 'px');
  };

  /* ---------- rozciągane okno komentarza (jak na starym silniku) ---------- */
  let formGrip = null, formTa = null, formTd = null, formRO = null, formPrev = null, formOrig = null;
  // oryginalne style inline (np. width ustawione przez stronę) – wracamy do nich zamiast je kasować
  const stash = (el) => { const o = {}; ['width', 'max-width', 'height'].forEach((k) => { o[k] = [el.style.getPropertyValue(k), el.style.getPropertyPriority(k)]; }); return o; };
  const unstash = (el, o, keys) => keys.forEach((k) => { if (o && o[k][0]) el.style.setProperty(k, o[k][0], o[k][1]); else el.style.removeProperty(k); });
  const formTable = () => $('#postform table.postForm, #postform .postForm, #postForm');
  const gripPlace = () => {
    if (!formGrip || !formTa || !formTa.isConnected) return;
    formGrip.style.left = (formTa.offsetLeft + formTa.offsetWidth - 16) + 'px';
    formGrip.style.top = (formTa.offsetTop + formTa.offsetHeight - 16) + 'px';
  };
  const maxExtra = (t0) => Math.max(0, document.documentElement.clientWidth - 24 - t0);
  // wymiary „naturalne” (bez naszych nadpisań), potem nakładamy zapisany rozmiar
  const natural = () => {
    const tb = formTable();
    unstash(tb, formOrig && formOrig.tb, ['width', 'max-width']); unstash(formTa, formOrig && formOrig.ta, ['width', 'max-width']);
    return { t0: tb.getBoundingClientRect().width, a0: formTa.getBoundingClientRect().width };
  };
  const setFormSize = (t0, a0, ex, h) => {
    const tb = formTable();
    if (ex > 0) {
      tb.style.setProperty('width', (t0 + ex) + 'px', 'important'); tb.style.setProperty('max-width', 'none', 'important');
      formTa.style.setProperty('width', (a0 + ex) + 'px', 'important'); formTa.style.setProperty('max-width', 'none', 'important');
    } else { unstash(tb, formOrig && formOrig.tb, ['width', 'max-width']); unstash(formTa, formOrig && formOrig.ta, ['width', 'max-width']); }
    if (h > 0) formTa.style.setProperty('height', h + 'px', 'important'); else unstash(formTa, formOrig && formOrig.ta, ['height']);
    gripPlace();
  };
  const applyFormSize = () => {
    if (!formTa || !formTa.isConnected || !formTable()) return;
    const { t0, a0 } = natural();
    S.form.ex = clamp(S.form.ex, 0, maxExtra(t0));
    setFormSize(t0, a0, S.form.ex, S.form.h);
  };
  const mountForm = () => {
    const ta = $('#postform textarea[name="com"]');
    const tb = formTable();
    if (!ta || !tb) return;
    if (formTa === ta && formGrip && formGrip.isConnected) return;
    unmountForm();
    formTa = ta; formTd = ta.parentElement;
    formOrig = { tb: stash(tb), ta: stash(ta) };
    formPrev = { resize: ta.style.resize, tdPos: formTd.style.position };
    ta.style.setProperty('resize', 'none', 'important');
    if (getComputedStyle(formTd).position === 'static') formTd.style.position = 'relative';
    formGrip = h('div', { class: 'kl-grip', title: 'Przeciągnij: okno rośnie na boki (równo z obu stron) i w dół. Dwuklik: rozmiar domyślny.' });
    formTd.appendChild(formGrip);
    if (window.ResizeObserver) { formRO = new ResizeObserver(gripPlace); formRO.observe(ta); }
    formGrip.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const tbl = formTable();
      const curEx = S.form.ex;
      const tw = tbl.getBoundingClientRect().width, aw = ta.getBoundingClientRect().width, ah = ta.getBoundingClientRect().height;
      const t0 = tw - curEx, a0 = aw - curEx, max = maxExtra(t0);
      const sx = e.clientX, sy = e.clientY;
      formGrip.setPointerCapture(e.pointerId);
      const move = (ev) => {
        // tabela jest wyśrodkowana, więc dodajemy 2 × przesunięcie: uchwyt zostaje pod kursorem, a okno rośnie na obie strony
        S.form.ex = clamp(Math.round(curEx + 2 * (ev.clientX - sx)), 0, max);
        S.form.h = Math.max(60, Math.round(ah + (ev.clientY - sy)));
        setFormSize(t0, a0, S.form.ex, S.form.h);
      };
      const up = () => { formGrip.removeEventListener('pointermove', move); formGrip.removeEventListener('pointerup', up); formGrip.removeEventListener('pointercancel', up); save(); };
      formGrip.addEventListener('pointermove', move); formGrip.addEventListener('pointerup', up); formGrip.addEventListener('pointercancel', up);
    });
    formGrip.addEventListener('dblclick', () => { S.form = { ex: 0, h: 0 }; save(); applyFormSize(); });
    applyFormSize();
  };
  const unmountForm = () => {
    formRO && formRO.disconnect(); formRO = null;
    if (formGrip) formGrip.remove();
    if (formTa) {
      unstash(formTa, formOrig && formOrig.ta, ['width', 'max-width', 'height']);
      if (formPrev && formPrev.resize) formTa.style.resize = formPrev.resize; else formTa.style.removeProperty('resize');
    }
    const tb = formTable();
    if (tb && formOrig) unstash(tb, formOrig.tb, ['width', 'max-width']);
    if (formTd && formPrev) formTd.style.position = formPrev.tdPos;
    formGrip = formTa = formTd = formPrev = formOrig = null;
  };

  /* ---------- ukryte deski na końcu paska ---------- */
  const HIDDEN_BOARDS = [
    { short: 'элита', path: '/%D1%8D%D0%BB%D0%B8%D1%82%D0%B0/', title: 'Элита' },
    { short: 'test', path: '/test/', title: 'Test' },
    { short: 'wykop', path: '/wykop/', title: 'Wykop' },
  ];
  const addBoards = () => {
    const menu = document.getElementById('menu');
    if (!menu) return;
    const groups = $$('.navGroup', menu);
    const grp = groups[groups.length - 1];
    if (!grp) return;
    const existing = $$('a[data-short]', menu).map((a) => (a.getAttribute('href') || '').toLowerCase());
    let anchor = null, last = null;
    $$('a[data-kl-board]', menu).forEach((a) => { last = a; });
    const closing = $$('.navBrackets', grp).pop();       // zamykający „]”
    HIDDEN_BOARDS.forEach((b) => {
      if (menu.querySelector('a[data-kl-board="' + b.short + '"]')) return;
      const lower = b.path.toLowerCase();
      if (existing.some((x) => x === lower || x === decodeURIComponent(lower))) return;   // strona sama już ją pokazuje
      const a = h('a', { href: b.path, title: b.title + ' (ukryta deska)', 'data-short': b.short, 'data-linktype': '2', 'data-kl-board': b.short }, b.short);
      const ref = closing && closing.parentNode === grp ? closing : null;
      const nb = $$('a[data-short]', grp).filter((x) => !x.dataset.klBoard).pop();       // odstęp robimy tak samo jak między linkami strony
      const gap = !nb || (nb.nextSibling && nb.nextSibling.nodeType === 3 && !nb.nextSibling.textContent.trim() && nb.nextSibling.textContent.length > 0);
      if (gap) { const sp = document.createTextNode(' '); sp.klBoard = true; grp.insertBefore(sp, ref); }
      grp.insertBefore(a, ref);
    });
    fixNavGap();
  };
  const removeBoards = () => {
    $$('#menu a[data-kl-board]').forEach((a) => {
      const prev = a.previousSibling;
      if (prev && prev.nodeType === 3 && prev.klBoard) prev.remove();
      a.remove();
    });
    fixNavGap();
  };

  /* ---------- zmiany w DOM: [-] zamiast [Ukryj], banner ---------- */
  const hbMarkers = new WeakMap();
  const moveHideBtns = () => {
    $$('.post.op .postInfo .hideEntryBtn:not([data-kl-moved])').forEach((btn) => {
      const info = btn.closest('.postInfo');
      if (!info) return;
      const marker = document.createComment('kl');
      btn.before(marker);
      hbMarkers.set(btn, { marker, text: btn.textContent });
      btn.dataset.klMoved = '1';
      if (btn.textContent.trim() === '[Ukryj]') btn.textContent = '[-]';
      info.append(document.createTextNode(' '), btn);
    });
  };
  const restoreHideBtns = () => {
    $$('.hideEntryBtn[data-kl-moved]').forEach((btn) => {
      const m = hbMarkers.get(btn);
      if (m && m.marker.isConnected) { m.marker.before(btn); m.marker.remove(); }
      if (m) btn.textContent = m.text;
      delete btn.dataset.klMoved;
    });
  };

  const bannerStash = [];
  const bannerOn = () => {
    $$('img.boardBannerImg').forEach((img) => {
      bannerStash.push({ parent: img.parentNode, next: img.nextSibling, html: img.outerHTML });
      img.removeAttribute('src');   // przerywa pobieranie, jeśli jeszcze trwa
      img.remove();
    });
  };
  const bannerOff = () => {
    while (bannerStash.length) {
      const s = bannerStash.pop();
      const tpl = document.createElement('template');
      tpl.innerHTML = s.html;
      if (s.parent && s.parent.isConnected && tpl.content.firstChild) {
        s.parent.insertBefore(tpl.content.firstChild, s.next && s.next.parentNode === s.parent ? s.next : null);
      }
    }
  };

  /* ============================================================
     FUNKCJE – tu dopisujemy kolejne
     ============================================================ */
  // miniatura w katalogu może się doczytać już po pierwszej ocenie: oceniamy wątek ponownie, gdy się załaduje
  const thumbWatch = new WeakSet();
  const watchThumb = (t, img) => {
    if (thumbWatch.has(img)) return;
    thumbWatch.add(img);
    img.addEventListener('load', () => { thumbWatch.delete(img); if (dead) return; evaluate([t]); updateInfo(); }, { once: true });
  };
  const START_KARALINKA = /^\s*@karalinka\b/i;
  const FEATURES = [
    {
      id: 'poll', group: 'threads', label: 'Wątki z ankietą',
      hint: 'ukrywa tematy, które zaczynają się od ankiety',
      filter: (t) => ($('.post.op .pollBox', t) ? { key: 'poll', why: 'ankieta' } : null),
    },
    {
      id: 'portrait', group: 'threads', label: 'Pionowe wideo (typu TikTok)',
      hint: 'wideo w pierwszym poście, wyższe niż szersze (w katalogu: po proporcjach miniatury)',
      filter: (t) => {
        if (t.classList.contains('catalogCard')) {      // katalog nie podaje wymiarów wideo: oceniamy po proporcjach miniatury (zachowuje proporcje filmu)
          const img = $('.catalogThumbLink.video img', t);
          if (!img) return null;
          if (!(img.complete && img.naturalWidth > 0)) { watchThumb(t, img); return null; }
          return img.naturalHeight / img.naturalWidth >= S.ratio ? { key: 'portrait', why: 'pionowe wideo (miniatura ' + img.naturalWidth + 'x' + img.naturalHeight + ')' } : null;
        }
        for (const f of $$('.post.op .file', t)) {
          if (!$('a.fileThumb.video', f)) continue;
          const info = $('.fileText', f);
          const m = (info ? info.textContent : '').trim().match(/(\d+)x(\d+)[^()]*\)\s*$/);
          if (m && +m[2] / +m[1] >= S.ratio) return { key: 'portrait', why: 'pionowe wideo ' + m[1] + 'x' + m[2] };
        }
        return null;
      },
    },
    {
      id: 'karalinka', group: 'threads', label: 'Wątki zaczynające się od @karalinka',
      filter: (t) => (START_KARALINKA.test(facts(t).text) ? { key: 'karalinka', why: '@karalinka' } : null),
    },
    {
      id: 'words', group: 'threads', label: 'Słowa zakazane',
      hint: 'szuka w treści i temacie pierwszego posta',
      filter: (t) => { const w = wordHit(t); return w ? { key: 'words', why: 'słowo „' + (w.length > 28 ? w.slice(0, 27) + '…' : w) + '”' } : null; },
    },
    {
      id: 'files', group: 'threads', label: 'Zakazane pliki',
      hint: 'ikona obrazka przy pliku (zamiast Lightboxa) dodaje go do listy; wątki z takim plikiem znikają',
      css: '.kl-fileblocked .lightboxTriggerBtn{color:#e5604f !important;opacity:1 !important}',
      filter: (t) => {
        if (!fileKeys.size) return null;
        for (const f of $$('.post.op .file', t)) {
          const sig = fileSig(f);
          if (sig && fileBlocked(sig)) return { key: 'files', why: 'zakazany plik „' + clip(sig.name || sig.info) + '”' };
        }
        return null;
      },
      on: () => decorateFiles(true), off: () => decorateFiles(false), nodes: () => decorateFiles(true),
    },
    {
      id: 'videos', group: 'threads', label: 'Zakazane filmiki (YouTube)',
      hint: 'ikona obrazka przy filmiku dodaje go do listy; można też blokować całe kanały',
      css: '.kl-fileblocked .lightboxTriggerBtn{color:#e5604f !important;opacity:1 !important}',
      filter: (t) => {
        if (!videoKeys.size && !channelSet.size) return null;
        for (const f of $$('.post.op .file', t)) {
          const sig = videoSig(f);
          if (!sig) continue;
          if (videoKeys.has(sig.key)) return { key: 'videos', why: 'zakazany filmik „' + clip(sig.title || sig.key, 30) + '”' };
          if (channelSet.size && sig.id) {
            const a = ytCache[sig.id];
            if (a) { if (channelSet.has(fold(a).replace(/\s+/g, ' ').trim())) return { key: 'videos', why: 'zakazany kanał „' + clip(a, 30) + '”' }; }
            else wantAuthor(f, sig);
          }
        }
        return null;
      },
      on: () => decorateVideos(true), off: () => decorateVideos(false), nodes: () => decorateVideos(true),
    },
    {
      id: 'botStatus', group: 'look', label: 'Znacznik „Karalinka: online”',
      css: '#mutsuba-bot-status{display:none !important}',
    },
    {
      id: 'globalMsg', group: 'look', label: 'Komunikat administracji na górze',
      css: '#globalMessage,.globalMessage,#globalMessage + hr,.globalMessage + hr{display:none !important}',
    },
    {
      id: 'banner', group: 'look', label: 'Banner na górze',
      css: '.boardBannerImgWrap{display:none !important}.boardBanner + hr{display:none !important}',
      on: bannerOn, off: bannerOff,
    },
    {
      id: 'hiddenBoards', group: 'look', label: 'Ukryte deski na pasku',
      hint: 'dodaje /элита/, /test/ i /wykop/ na końcu listy desek',
      on: addBoards, off: removeBoards, nodes: addBoards,
    },
    {
      id: 'navNames', group: 'look', label: 'Pasek działów: same nazwy',
      hint: 'bez „Ogólne:”, „Tematyczne:” i nawiasów',
      // po ukryciu nazw zostaje przerwa między grupami (odstępy strony + spacje); poniżej mierzymy ją i wyrównujemy do odstępu między linkami
      css: '#menu .navGroupTitle,#menu .navBrackets{display:none !important}#menu .navGroup ~ .navGroup{margin-left:var(--kl-navfix,0px) !important}',
      on: () => fixNavGap(), off: () => { const m = document.getElementById('menu'); m && m.style.removeProperty('--kl-navfix'); }, nodes: () => fixNavGap(),
    },
    {
      id: 'hideBtn', group: 'look', label: '„[-]” zamiast „[Ukryj]” na końcu',
      hint: 'przycisk ukrywania wątku przeniesiony za [Odpowiedz]',
      on: moveHideBtns, off: restoreHideBtns, nodes: moveHideBtns,
    },
    {
      id: 'formResize', group: 'look', label: 'Rozciągane okno komentarza',
      hint: 'róg okna pisania: poszerza na boki (równo z obu stron) i w dół; dwuklik w uchwyt = reset',
      on: () => mountForm(), off: () => unmountForm(), nodes: () => mountForm(),
    },
    {
      id: 'spoilers', group: 'look', label: 'Spoilery zawsze odkryte',
      hint: 'tekst w spoilerach jest widoczny cały czas, jakby najechała na niego mysz',
      css: () => spoilerCss(),
    },
  ];
  const GROUPS = { threads: 'Ukrywanie wątków', look: 'Wygląd strony' };

  /* ---------- spoilery zawsze odkryte ---------- */
  // Wygląd „po najechaniu” bierzemy wprost z reguł :hover aktualnego motywu (spoiler to <s>), więc pasuje do każdego stylu.
  const SPOILER_SEL = /(^|[\s>+~])(s|\.spoiler)(?![\w-])/i;
  const spoilerCss = () => {
    const out = [];
    const walk = (rules) => {
      for (const r of Array.from(rules || [])) {
        if (r.cssRules && !r.selectorText) { walk(r.cssRules); continue; }
        if (!r.selectorText || r.selectorText.indexOf(':hover') < 0 || !r.style) continue;
        const sels = r.selectorText.split(',').map((x) => x.trim()).filter((x) => x.indexOf(':hover') >= 0 && SPOILER_SEL.test(x.replace(/:hover/g, '')));
        if (!sels.length) continue;
        const decl = [];
        for (let i = 0; i < r.style.length; i++) { const k = r.style[i]; decl.push(k + ':' + r.style.getPropertyValue(k) + ' !important'); }
        if (decl.length) out.push(sels.map((x) => x.replace(/:hover/g, '')).join(',') + '{' + decl.join(';') + '}');
      }
    };
    for (const sh of Array.from(document.styleSheets)) { try { walk(sh.cssRules); } catch (e) { /* arkusz z innej domeny */ } }
    if (out.length) return out.join('\n');
    return '.postMessage s{color:inherit !important;background:rgba(128,128,128,.28) !important;text-decoration:none !important;text-shadow:none !important}';
  };

  /* ---------- CSS ---------- */
  const BASE_CSS = `
html:not(.kl-reveal) .kl-hide{display:none !important}
.kl-grip{position:absolute;width:16px;height:16px;cursor:nwse-resize;touch-action:none;z-index:2;opacity:.75;
  background:linear-gradient(135deg,transparent 0 45%,currentColor 45% 52%,transparent 52% 62%,currentColor 62% 69%,transparent 69% 79%,currentColor 79% 86%,transparent 86%)}
.kl-grip:hover{opacity:1}
html.kl-reveal .thread.kl-hide{opacity:.5;outline:1px dashed var(--klp-acc,var(--link-color,currentColor));outline-offset:-1px}
html.kl-reveal .thread.kl-hide::before{content:"Ukryte filtrem: " attr(data-kl-why);display:block;font-size:.85em;padding:2px 6px;opacity:.85}
html.kl-reveal hr.kl-hide{opacity:.5}
#${ID.panel}{position:fixed;z-index:1000;box-sizing:border-box;display:flex;flex-direction:column;overflow:hidden;
  width:300px;max-width:calc(100vw - 8px);
  background:var(--klp-bg,var(--bg-post,#222));color:var(--klp-fg,var(--text-color,var(--text-main,inherit)));
  border:var(--klp-bw,1px) solid var(--klp-bd,var(--border-color,var(--box-border,#888)));
  border-radius:var(--klp-r,4px);box-shadow:var(--klp-sh,0 4px 16px rgba(0,0,0,.35));
  font-size:var(--klp-fs,9.5pt);line-height:1.35}
#${ID.panel}[hidden]{display:none}
#${ID.panel} *{box-sizing:border-box}
#${ID.panel} .klp-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;
  font-weight:700;cursor:move;user-select:none;touch-action:none;
  background:var(--klp-hbg,var(--box-header-bg,rgba(128,128,128,.16)));color:var(--klp-hfg,var(--box-header-text,inherit));
  border-bottom:1px solid var(--klp-bd,var(--border-color,var(--box-border,#888)))}
#${ID.panel} .klp-actions button{background:none;border:0;padding:0 4px;margin-left:2px;color:inherit;cursor:pointer;font:inherit;opacity:.8}
#${ID.panel} .klp-actions button:hover{opacity:1;color:var(--link-hover,inherit)}
#${ID.panel} .klp-body{overflow:auto;padding:4px 10px 8px;flex:1 1 auto}
#${ID.panel}.klp-collapsed .klp-body,#${ID.panel}.klp-collapsed .klp-foot{display:none}
#${ID.panel} .klp-sec{margin:10px 0 3px;font-size:.85em;opacity:.65;letter-spacing:.02em}
#${ID.panel} .klp-sec:first-child{margin-top:4px}
#${ID.panel} .klp-row{display:flex;gap:8px;align-items:flex-start;padding:3px 0;cursor:pointer}
#${ID.panel} .klp-row input{margin:2px 0 0;flex:none;accent-color:var(--klp-acc,var(--link-color,currentColor))}
#${ID.panel} .klp-hint{display:block;font-size:.85em;opacity:.65}
#${ID.panel} .klp-sub{margin:0 0 4px 22px;font-size:.92em}
#${ID.panel} .klp-sub[data-off]{opacity:.45}
#${ID.panel} .klp-sub label{display:inline-flex;align-items:center;gap:5px;margin-right:10px;cursor:pointer}
#${ID.panel} .klp-sub input[type=number]{width:3.8em;font:inherit;color:inherit;background:rgba(128,128,128,.14);
  border:1px solid var(--klp-bd,var(--border-color,#888));border-radius:3px;padding:1px 3px}
#${ID.panel} textarea{display:block;width:100%;min-height:82px;margin:4px 0;resize:vertical;font:inherit;color:inherit;
  background:rgba(128,128,128,.14);border:1px solid var(--klp-bd,var(--border-color,#888));border-radius:3px;padding:5px 6px}
#${ID.panel} .klp-note{margin:2px 0 0;font-size:.88em;opacity:.75}
#${ID.panel} .klp-note.err{opacity:1;color:#e5604f}
#${ID.panel} .klp-fold{display:flex;align-items:center;gap:5px;margin:0 0 2px;font-size:1.02em}
#${ID.panel} .klp-fold::before{content:'▸';display:inline-block;width:1em;transition:transform .12s}
#${ID.panel} .klp-fold[aria-expanded=true]::before{transform:rotate(90deg)}
#${ID.panel} .klp-fold-body[hidden]{display:none}
#${ID.panel} .klp-text{flex:1;min-width:0;font:inherit;color:inherit;background:rgba(128,128,128,.14);border:1px solid var(--klp-bd,var(--border-color,#888));border-radius:3px;padding:2px 5px}
#${ID.panel} .klp-addrow{display:flex;gap:6px;align-items:center;margin:2px 0 4px}
#${ID.panel} .klp-plus{flex:none;width:26px;height:24px;padding:0;font:inherit;font-weight:700;line-height:1;cursor:pointer;color:inherit;
  background:rgba(128,128,128,.18);border:1px solid var(--klp-bd,var(--border-color,#888));border-radius:3px}
#${ID.panel} .klp-plus:hover:not(:disabled){color:var(--link-hover,inherit);border-color:var(--klp-acc,var(--link-color,currentColor))}
#${ID.panel} .klp-plus:disabled,#${ID.panel} .klp-text:disabled{opacity:.5}
#${ID.panel} .klp-wrow{display:flex;align-items:center;gap:5px;padding:1px 6px;line-height:1.25;border-bottom:1px solid rgba(128,128,128,.2)}
#${ID.panel} .klp-wrow:last-child{border-bottom:0}
#${ID.panel} .klp-wtext{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#${ID.panel} .klp-wtext.bad{color:#e5604f}
#${ID.panel} .klp-wtext.off{opacity:.45;text-decoration:line-through}
#${ID.panel} .klp-bad{color:#e5604f}
#${ID.panel} .klp-mini{flex:none;display:inline-flex;align-items:center;justify-content:center;width:15px;height:15px;padding:0;margin:0;
  font:inherit;font-size:.85em;line-height:1;color:inherit;opacity:.7;background:none;border:0;cursor:pointer}
#${ID.panel} .klp-mini:hover{opacity:1;color:var(--link-hover,inherit)}
#${ID.panel} .klp-mini svg{width:13px;height:13px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
#${ID.panel} .klp-keyrow{display:flex;flex-direction:column;gap:3px;padding:4px 0;border-bottom:1px solid rgba(128,128,128,.2)}
#${ID.panel} .klp-keyctl{display:flex;align-items:center;gap:10px}
#${ID.panel} .klp-keybtn{font:inherit;color:inherit;cursor:pointer;padding:2px 8px;background:rgba(128,128,128,.18);
  border:1px solid var(--klp-bd,var(--border-color,#888));border-radius:3px;text-align:left}
#${ID.panel} .klp-keybtn:hover,#${ID.panel} .klp-keybtn[data-rec]{color:var(--link-hover,inherit);border-color:var(--klp-acc,var(--link-color,currentColor))}
#${ID.panel} .klp-files{max-height:132px;overflow:auto;margin:4px 0;border:1px solid var(--klp-bd,var(--border-color,#888));border-radius:3px}
#${ID.panel} .klp-files .klp-note{padding:5px 6px;margin:0}
#${ID.panel} .klp-file{display:flex;align-items:center;gap:6px;padding:3px 6px;border-bottom:1px solid rgba(128,128,128,.2)}
#${ID.panel} .klp-file:last-child{border-bottom:0}
#${ID.panel} .klp-eye{width:26px;height:26px;flex:none;padding:0;display:flex;align-items:center;justify-content:center;overflow:hidden;cursor:pointer;
  color:inherit;background:rgba(128,128,128,.2);border:1px solid var(--klp-bd,var(--border-color,#888));border-radius:3px}
#${ID.panel} .klp-eye:hover{color:var(--link-hover,inherit)}
#${ID.panel} .klp-eye svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
#${ID.panel} .klp-eye img{width:100%;height:100%;object-fit:cover;display:block}
#${ID.panel} .klp-fname{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#${ID.panel} .klp-fname small{display:block;opacity:.65}
#kl-toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:10050;max-width:min(560px,calc(100vw - 32px));
  padding:10px 16px;border-radius:6px;border:1px solid var(--border-color,#888);background:var(--bg-post,#222);
  color:var(--text-color,inherit);box-shadow:0 4px 16px rgba(0,0,0,.35);font-size:10pt;cursor:pointer}
#${ID.panel} .klp-foot{padding:6px 10px;border-top:1px solid var(--klp-bd,var(--border-color,var(--box-border,#888)));font-size:.9em}
#${ID.panel} .klp-foot .klp-links{display:flex;gap:12px;margin-top:4px}
#${ID.panel} .klp-link{background:none;border:0;padding:0;color:var(--klp-acc,var(--link-color,inherit));cursor:pointer;font:inherit}
#${ID.panel} .klp-hint[hidden]{display:none}
#${ID.panel} .klp-infolink{text-align:left}
#${ID.panel} .klp-infolink:disabled{color:inherit;cursor:default;text-decoration:none;opacity:.8}
.kl-eyebtn{display:inline-flex;align-items:center;justify-content:center;vertical-align:middle;width:14px;height:14px;padding:0;margin:0 0 0 4px;
  background:none;border:0;cursor:pointer;color:inherit;opacity:.7}
.kl-eyebtn:hover{opacity:1}
.kl-eyebtn.on{opacity:1;color:var(--klp-acc,var(--link-color,currentColor))}
.kl-eyebtn svg{width:13px;height:13px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
#${ID.panel} .klp-link:hover{color:var(--link-hover,inherit);text-decoration:underline}
`;

  const styleEl = h('style', { id: ID.style });
  document.head.appendChild(styleEl);
  const rebuildCss = () => {
    styleEl.textContent = BASE_CSS + FEATURES.filter((f) => f.css && S.features[f.id]).map((f) => (typeof f.css === 'function' ? safe(f.css) || '' : f.css)).join('\n');
  };

  /* ---------- filtrowanie wątków ---------- */
  const reasonFor = (t) => {
    for (const f of FEATURES) {
      if (!f.filter || !S.features[f.id]) continue;
      const r = safe(() => f.filter(t));
      if (r) return r;
    }
    return null;
  };
  /* ---------- ukrywanie „jak ręcznie”: zapis w ustawieniach strony (mutsuba_prefs) ---------- */
  const NATIVE_KEY = 'mutsuba_prefs';
  const readNative = () => { try { const j = JSON.parse(localStorage.getItem(NATIVE_KEY) || 'null'); return j && typeof j === 'object' ? j : null; } catch (e) { return null; } };
  // działa tylko, gdy strona ma zapisane ustawienia i nie wyłączono w nich ukrywania wątków
  const nativeActive = () => { if (!S.native) return false; const n = readNative(); return !!n && n.enableHiddenThreads !== false; };
  const threadKey = (t) => {
    const board = t.dataset.board;
    const m = /^(?:thread-|t)(\d+)$/.exec(t.id || '');
    const id = t.dataset.threadId || (m && m[1]);
    return board && id ? board + ':' + id : '';
  };
  // tytuł na liście „Ukryte wątki” – taki sam kształt jak przy ręcznym ukryciu (temat — treść, do 80 znaków)
  const teaserOf = (t, key) => {
    let c;
    if (t.classList.contains('catalogCard')) c = (facts(t).text || '').replace(/\s+/g, ' ').replace(/^(.*?):\s/, '$1 — ').trim();
    else { const f = facts(t); c = [f.subject, f.text.replace(/\s+/g, ' ').trim()].filter(Boolean).join(' — ').replace(/\s+/g, ' '); }
    if (!c) return 'Wątek #' + key.slice(key.lastIndexOf(':') + 1);
    return c.length > 80 ? c.slice(0, 77) + '...' : c;
  };
  const nativeApply = (adds, dels) => {
    if (!adds.length && !dels.length) return;
    const raw = readNative();
    if (!raw) return;
    const ht = Object.assign({}, raw.hiddenThreads), tt = Object.assign({}, raw.hiddenThreadTitles);
    adds.forEach((a) => { ht[a.key] = true; tt[a.key] = a.title; });
    dels.forEach((k) => { delete ht[k]; delete tt[k]; });
    raw.hiddenThreads = ht; raw.hiddenThreadTitles = tt;
    try { localStorage.setItem(NATIVE_KEY, JSON.stringify(raw)); } catch (e) { return; }
    // strona sama przerysowuje ukryte wątki, listę w ustawieniach i katalog po tym zdarzeniu
    window.dispatchEvent(new CustomEvent('mutsuba:prefs-changed', { detail: raw }));
  };
  const revertAllAuto = () => {
    const keys = Object.keys(S.auto);
    const n = (readNative() || {}).hiddenThreads || {};
    nativeApply([], keys.filter((k) => n[k]));
    S.auto = {};
  };
  const pruneOld = () => {
    const now = Date.now();
    [S.auto, S.ignore].forEach((m) => Object.keys(m).forEach((k) => {
      const v = m[k]; const tm = typeof v === 'number' ? v : v && v.t;
      const lim = now - (v && v.w ? 180 : 30) * 864e5;          // wyjątki ustawione okiem trzymamy pół roku
      if (!tm || tm < lim) delete m[k];
    }));
  };

  // local = ukrycie wyłącznie w widoku (klasa kl-hide); w trybie „jak ręcznie” znaczniki są tylko do statystyk
  const mark = (t, r, local) => {
    const hr = t.nextElementSibling && t.nextElementSibling.tagName === 'HR' ? t.nextElementSibling : null;  // kreska należy do wątku przed nią
    t.dataset.klDone = '1';
    if (r) {
      t.dataset.klWhy = r.why; t.dataset.klKey = r.key;
      t.classList.toggle('kl-hide', !!local);
      if (hr) hr.classList.toggle('kl-hide', !!local);
    } else {
      t.classList.remove('kl-hide'); delete t.dataset.klWhy; delete t.dataset.klKey;
      if (hr) hr.classList.remove('kl-hide');
    }
  };
  let revealOn = false;
  const evaluate = (list) => {
    if (isThreadPage()) return;
    const useNative = nativeActive();
    const nat = useNative ? ((readNative() || {}).hiddenThreads || {}) : {};
    const adds = [], dels = [];
    let dirty = false;
    list.forEach((t) => {
      let r = reasonFor(t);
      const tk = threadKey(t);
      if (r && tk && S.ignore[tk]) { r = null; t.dataset.klExc = '1'; }   // wyjątek: nie ukrywamy (znacznik potrzebny okowi)
      else delete t.dataset.klExc;
      const key = useNative ? tk : '';
      if (revealOn) { mark(t, r, true); return; }                    // pokazujemy tymczasowo: z ramką i powodem, bez zmian w ustawieniach strony
      if (!key) { mark(t, r, true); return; }
      const owned = !!S.auto[key];
      if (r) {
        if (S.ignore[key]) r = null;                                   // użytkownik sam odkrył ten wątek
        else if (!nat[key]) {
          if (owned) { delete S.auto[key]; S.ignore[key] = Date.now(); dirty = true; r = null; }   // odkryty ręcznie po naszym ukryciu
          else { adds.push({ key, title: teaserOf(t, key) }); nat[key] = true; S.auto[key] = { why: r.why, t: Date.now() }; dirty = true; }
        }
      } else if (owned) {                                              // filtr już nie pasuje: cofamy nasze ukrycie
        if (nat[key]) { dels.push(key); delete nat[key]; }
        delete S.auto[key]; dirty = true;
      }
      mark(t, r, false);
    });
    if (dirty) { pruneOld(); save(); }
    nativeApply(adds, dels);
  };
  const evaluateAll = () => {
    if (isThreadPage()) {
      $$('.thread.kl-hide, hr.kl-hide').forEach((e) => { e.classList.remove('kl-hide'); delete e.dataset.klWhy; delete e.dataset.klKey; });
    } else evaluate($$('.thread'));
    updateInfo();
  };
  const evaluateNew = () => { evaluate($$('.thread:not([data-kl-done])')); };


  /* ---------- tymczasowe odkrycie ukrytych wątków + wyjątki (oko) ---------- */
  const EYE_SVG_ON = '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>';
  const EYE_SVG_OFF = '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" opacity=".45"/><circle cx="12" cy="12" r="3" opacity=".45"/><path d="M3 3l18 18"/>';
  const paintEye = (btn, on) => {
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-pressed', String(on));
    btn.title = on ? 'Wyjątek: ten wątek nie będzie ukrywany przez AntyOskara (kliknij, aby cofnąć)' : 'Kliknij, aby ten wątek nie był ukrywany (wyjątek)';
    btn.firstChild.innerHTML = on ? EYE_SVG_ON : EYE_SVG_OFF;
  };
  const decorateEyes = () => {
    $$('.thread').forEach((t) => {
      let eye = $('.kl-eyebtn', t);
      const info = $('.post.op .postInfo', t);
      const key = threadKey(t);
      if (!(revealOn && (t.dataset.klKey || t.dataset.klExc) && info && key && !isThreadPage())) { if (eye) eye.remove(); return; }
      if (!eye) {
        eye = h('button', { type: 'button', class: 'kl-eyebtn', 'aria-label': 'Wyjątek od filtrów AntyOskara' });
        eye.append(document.createElementNS('http://www.w3.org/2000/svg', 'svg'));
        eye.firstChild.setAttribute('viewBox', '0 0 24 24'); eye.firstChild.setAttribute('aria-hidden', 'true');
        eye.addEventListener('click', (e) => {
          e.preventDefault(); e.stopPropagation();
          const k = threadKey(t);
          if (!k) return;
          if (S.ignore[k]) delete S.ignore[k]; else { S.ignore[k] = { t: Date.now(), w: 1 }; delete S.auto[k]; }
          save(); paintEye(eye, !!S.ignore[k]);
        });
        paintEye(eye, !!S.ignore[key]);
      }
      const hb = $('.hideEntryBtn', info);
      if (hb) { if (hb.nextSibling !== eye) hb.after(eye); } else if (eye.parentNode !== info) info.append(' ', eye);
    });
  };
  const startReveal = () => {
    if (revealOn) return;
    if (nativeActive()) {                  // wątki ukryte przez nas wyciągamy z listy strony na czas odkrycia
      const nat = (readNative() || {}).hiddenThreads || {};
      const keys = $$('.thread[data-kl-key]').map(threadKey).filter((k) => k && nat[k] && S.auto[k]);
      keys.forEach((k) => { delete S.auto[k]; });
      save(); nativeApply([], keys);
    }
    revealOn = true; rootEl.classList.add('kl-reveal');
    evaluateAll(); decorateEyes(); updateInfo();
  };
  const stopReveal = () => {
    if (!revealOn) return;
    revealOn = false; rootEl.classList.remove('kl-reveal');
    decorateEyes();                       // usuwa oczy
    evaluateAll();                        // ukrywa ponownie wszystko poza wyjątkami
    updateInfo();
  };

  /* ---------- panel ---------- */
  let panel = null, nav = null;
  const ui = { folds: {}, checks: {}, subs: {}, ratio: null, words: null, whole: null, fold: null, wordsNote: null, info: null, reveal: null, collapse: null };

  const updateInfo = () => {
    if (!panel) return;
    foldLabels();
    const hidden = $$('.thread[data-kl-key]');
    const byKey = {};
    hidden.forEach((t) => { byKey[t.dataset.klKey] = (byKey[t.dataset.klKey] || 0) + 1; });
    const names = { poll: 'ankiety', portrait: 'wideo', karalinka: '@karalinka', words: 'słowa', files: 'pliki', videos: 'filmiki' };
    const parts = Object.keys(byKey).map((k) => (names[k] || k) + ' ' + byKey[k]);
    const detail = hidden.length + (parts.length ? ' (' + parts.join(', ') + ')' : '');
    const txt = isThreadPage()
      ? 'W otwartym wątku filtry nie działają.'
      : revealOn ? 'Pokazano tymczasowo: ' + detail + ' · ukryj ponownie' : 'Ukryto na tej stronie: ' + detail;
    const clickable = !isThreadPage() && (hidden.length > 0 || revealOn);
    if (ui.infoBtn.textContent !== txt) ui.infoBtn.textContent = txt;
    ui.infoBtn.disabled = !clickable;
    ui.infoBtn.title = clickable ? (revealOn ? 'Kliknij, aby ukryć wątki z powrotem (poza wyjątkami)' : 'Kliknij, aby tymczasowo pokazać ukryte wątki') : '';
    ui.infoBtn.setAttribute('aria-pressed', String(revealOn));
    ui.infoNote.hidden = !revealOn;
    if (ui.wordsNote) {
      const n = byKey.words || 0;
      const msg = wordErrors.length
        ? 'Błędne wyrażenie: ' + wordErrors.join(' , ')
        : 'Aktywnych: ' + wordRules.length + (S.wordsOff.length ? ', wyłączonych: ' + S.wordsOff.length : '') + (isThreadPage() ? '' : ' · trafień na stronie: ' + n);
      ui.wordsNote.classList.toggle('err', wordErrors.length > 0);
      if (ui.wordsNote.textContent !== msg) ui.wordsNote.textContent = msg;
    }
  };

  const foldLabels = () => {
    const set = (k, n) => { const f = ui.folds[k]; if (f) { const t = n == null ? f.label : f.label + ' (' + n + ')'; if (f.btn.textContent !== t) f.btn.textContent = t; } };
    set('openWords', wordLines().length);
    set('openFiles', S.files.length);
    set('openVideos', S.videos.length + S.channels.length);
    set('openKeys');
  };
  const syncUI = () => {
    if (!panel) return;
    foldLabels();
    FEATURES.forEach((f) => { if (ui.checks[f.id]) ui.checks[f.id].checked = !!S.features[f.id]; });
    ui.ratio.value = S.ratio;
    ui.subs.portrait.toggleAttribute('data-off', !S.features.portrait); ui.ratio.disabled = !S.features.portrait;
    ui.subs.words.toggleAttribute('data-off', !S.features.words);
    [ui.wordInput, ui.wordAdd, ui.whole, ui.fold].forEach((e) => { e.disabled = !S.features.words; });
    renderWords();
    ui.whole.checked = S.wordsWhole; ui.fold.checked = S.wordsFold;
    if (ui.native) ui.native.checked = !!S.native;
    ui.subs.files.toggleAttribute('data-off', !S.features.files);
    ui.subs.videos.toggleAttribute('data-off', !S.features.videos);
    ui.fname.checked = S.filesName; ui.fname.disabled = !S.features.files;
    panel.classList.toggle('klp-collapsed', !!S.collapsed);
    ui.collapse.textContent = S.collapsed ? '+' : '−';
    refreshKeys();
    updateInfo();
  };

  const setFeature = (id, on) => {
    const f = FEATURES.find((x) => x.id === id);
    S.features[id] = !!on; save(); rebuildCss();
    if (f) safe(() => { if (on) { f.on && f.on(); } else { f.off && f.off(); } });
    if (f && f.filter) evaluateAll();
    syncUI();
  };

  const buildPanel = () => {
    // zwijana sekcja: przycisk z licznikiem + treść ukryta, dopóki ktoś jej nie rozwinie
    const mkFold = (key, label, ...kids) => {
      const btn = h('button', { type: 'button', class: 'klp-link klp-fold' });
      const bodyEl = h('div', { class: 'klp-fold-body' }, ...kids);
      const apply = () => { btn.setAttribute('aria-expanded', String(!!S[key])); bodyEl.hidden = !S[key]; };
      btn.addEventListener('click', () => { S[key] = !S[key]; save(); apply(); place(); });
      ui.folds[key] = { btn, label, apply };
      apply();
      return [btn, bodyEl];
    };
    const mkFeature = (f) => {
      const input = h('input', { type: 'checkbox' });
      input.addEventListener('change', () => setFeature(f.id, input.checked));
      ui.checks[f.id] = input;
      const wrap = h('div', null,
        h('label', { class: 'klp-row' }, input, h('span', null, f.label, f.hint ? h('small', { class: 'klp-hint' }, f.hint) : null)));
      if (f.id === 'portrait') {
        ui.ratio = h('input', { type: 'number', min: '1', max: '3', step: '0.1' });
        ui.ratio.addEventListener('input', () => {
          const v = parseFloat(ui.ratio.value);
          if (!(v >= 1 && v <= 3)) return;
          S.ratio = v; save(); evaluateAll();
        });
        ui.subs.portrait = h('div', { class: 'klp-sub' }, h('label', null, 'próg proporcji (wys./szer.) ≥', ui.ratio));
        wrap.append(ui.subs.portrait);
      }
      if (f.id === 'words') {
        ui.wordInput = h('input', { type: 'text', class: 'klp-text', placeholder: 'słowo, fraza albo /regex/i', spellcheck: 'false', autocomplete: 'off' });
        ui.wordAdd = h('button', { type: 'button', class: 'klp-plus', title: 'Dodaj do listy', 'aria-label': 'Dodaj do listy' }, '+');
        ui.wordAdd.addEventListener('click', () => addWordManual());
        ui.wordInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addWordManual(); } });
        ui.wordList = h('div', { class: 'klp-files klp-words' });
        ui.whole = h('input', { type: 'checkbox' });
        ui.fold = h('input', { type: 'checkbox' });
        const optChange = () => { S.wordsWhole = ui.whole.checked; S.wordsFold = ui.fold.checked; save(); compileWords(); evaluateAll(); };
        ui.whole.addEventListener('change', optChange);
        ui.fold.addEventListener('change', optChange);
        ui.wordsNote = h('div', { class: 'klp-note' });
        ui.subs.words = h('div', { class: 'klp-sub' }, ...mkFold('openWords', 'Lista słów', h('div', { class: 'klp-addrow' }, ui.wordInput, ui.wordAdd), ui.wordList,
          h('label', null, ui.whole, 'całe słowa'), h('label', null, ui.fold, 'ignoruj polskie znaki'), ui.wordsNote,
          h('div', { class: 'klp-note' }, 'Fraza ze spacjami liczy się jako całość. Wyrażenie regularne zapisz tak: /wzór/i. Oczko wyłącza słowo na chwilę, bez usuwania go z listy.'), (ui.keyHint = h('div', { class: 'klp-note' }))));
        wrap.append(ui.subs.words);
      }
      if (f.id === 'files') {
        ui.fname = h('input', { type: 'checkbox' });
        ui.fname.addEventListener('change', () => { S.filesName = ui.fname.checked; save(); compileFiles(); decorateFiles(); evaluateAll(); });
        ui.fileList = h('div', { class: 'klp-files' });
        const clear = h('button', { type: 'button', class: 'klp-link' }, '[Wyczyść listę]');
        clear.addEventListener('click', () => {
          if (!S.files.length || !confirm('Usunąć wszystkie zakazane pliki z listy?')) return;
          S.files = []; filesChanged();
        });
        ui.subs.files = h('div', { class: 'klp-sub' }, ...mkFold('openFiles', 'Lista plików', h('label', null, ui.fname, 'uwzględniaj nazwę pliku'), ui.fileList, clear));
        wrap.append(ui.subs.files);
      }
      if (f.id === 'videos') {
        ui.videoList = h('div', { class: 'klp-files' });
        ui.chanList = h('div', { class: 'klp-files' });
        ui.chanInput = h('input', { type: 'text', class: 'klp-text', placeholder: 'nazwa kanału', spellcheck: 'false' });
        const addCh = h('button', { type: 'button', class: 'klp-link' }, '[Dodaj kanał]');
        const doAdd = () => { addChannel(ui.chanInput.value); ui.chanInput.value = ''; };
        addCh.addEventListener('click', doAdd);
        ui.chanInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); doAdd(); } });
        const clear = h('button', { type: 'button', class: 'klp-link' }, '[Wyczyść listy]');
        clear.addEventListener('click', () => {
          if (!(S.videos.length || S.channels.length) || !confirm('Usunąć wszystkie zakazane filmiki i kanały z list?')) return;
          S.videos = []; S.channels = []; S.channelsOff = []; videosChanged();
        });
        ui.subs.videos = h('div', { class: 'klp-sub' }, ...mkFold('openVideos', 'Lista filmików',
          ui.videoList, h('div', { class: 'klp-sec', style: 'margin:6px 0 2px' }, 'Zakazane kanały'), ui.chanList,
          h('div', { class: 'klp-keyctl' }, ui.chanInput, addCh),
          h('div', { class: 'klp-note' }, 'Kanał rozpoznajemy po nazwie, którą podaje serwer strony (pobieramy ją raz na filmik, gdy lista kanałów nie jest pusta). Nazwa musi być identyczna.'),
          clear));
        wrap.append(ui.subs.videos);
      }
      return wrap;
    };

    const body = h('div', { class: 'klp-body' });
    Object.keys(GROUPS).forEach((g) => {
      body.append(h('div', { class: 'klp-sec' }, GROUPS[g]));
      if (g === 'threads') {
        ui.native = h('input', { type: 'checkbox' });
        ui.native.addEventListener('change', () => {
          if (!ui.native.checked) revertAllAuto();             // wyłączenie: cofnij wszystko, co skrypt ukrył w ustawieniach strony
          S.native = ui.native.checked; save(); evaluateAll(); syncUI();
        });
        body.append(h('label', { class: 'klp-row' }, ui.native, h('span', null, 'Ukrywaj jak ręcznie',
          h('small', { class: 'klp-hint' }, 'wątki z filtrów trafiają do listy „Ukryte wątki” w ustawieniach strony i znikają też z katalogu; wymaga włączonego ukrywania wątków na stronie'))));
      }
      FEATURES.filter((f) => f.group === g).forEach((f) => body.append(mkFeature(f)));
    });

    ui.keyBtns = {}; ui.keyNote = h('div', { class: 'klp-note' });
    const keyRows = KEYS.map((k) => {
      const btn = h('button', { type: 'button', class: 'klp-keybtn', title: 'Kliknij, a potem naciśnij nowy skrót' });
      btn.addEventListener('click', () => recordKey(k, btn));
      ui.keyBtns[k.id] = btn;
      const def = h('button', { type: 'button', class: 'klp-link', title: 'Przywróć domyślny skrót' }, '[domyślny]');
      def.addEventListener('click', () => {
        if (recording) return;
        const v = DEFAULTS.keys[k.id];
        const other = KEYS.find((x) => x.id !== k.id && v && S.keys[x.id] === v);
        if (other) { ui.keyNote.textContent = 'Ten skrót ma już funkcja: ' + other.label + '.'; return; }
        S.keys[k.id] = v; save(); ui.keyNote.textContent = ''; refreshKeys();
      });
      return h('div', { class: 'klp-keyrow' }, h('span', null, k.label), h('span', { class: 'klp-keyctl' }, btn, def));
    });
    body.append(h('div', { class: 'klp-sec' }, 'Skróty klawiszowe'), h('div', { class: 'klp-sub', style: 'margin-left:0' }, ...mkFold('openKeys', 'Zmień skróty', ...keyRows, ui.keyNote)));
    ui.infoBtn = h('button', { type: 'button', class: 'klp-link klp-infolink', 'aria-pressed': 'false' });
    ui.infoBtn.addEventListener('click', () => { if (revealOn) stopReveal(); else startReveal(); });
    ui.infoNote = h('small', { class: 'klp-hint', hidden: true }, 'Kliknij oko przy wątku (obok [-]), aby dodać go do wyjątków: nie będzie ukrywany.');
    ui.info = h('div', { role: 'status' }, ui.infoBtn, ui.infoNote);
    const reset = h('button', { type: 'button', class: 'klp-link' }, '[Przywróć domyślne]');
    reset.addEventListener('click', () => {
      if (!confirm('Przywrócić ustawienia domyślne? Listy słów, plików, filmików i kanałów zostaną wyczyszczone.')) return;
      if (revealOn) { revealOn = false; rootEl.classList.remove('kl-reveal'); decorateEyes(); }
      revertAllAuto();
      FEATURES.forEach((f) => { if (S.features[f.id] && f.off) safe(f.off); });
      const keep = { panelOpen: S.panelOpen };
      Object.assign(S, JSON.parse(JSON.stringify(DEFAULTS)), keep);
      save(); rebuildCss(); compileWords(); compileFiles(); compileVideos();
      FEATURES.forEach((f) => { if (S.features[f.id] && f.on) safe(f.on); });
      evaluateAll(); syncUI(); renderFiles(); renderVideos(); place();
    });
    const foot = h('div', { class: 'klp-foot' }, ui.info, h('div', { class: 'klp-links' }, reset));

    ui.collapse = h('button', { type: 'button', title: 'Zwiń / Rozwiń' }, '−');
    ui.collapse.addEventListener('click', () => { S.collapsed = !S.collapsed; save(); syncUI(); place(); });
    const close = h('button', { type: 'button', title: 'Ukryj panel' }, '✕');
    close.addEventListener('click', () => togglePanel(false));
    const head = h('div', { class: 'klp-head', title: 'Przeciągnij, aby przesunąć (dwuklik: wróć pod „Obserwowane”)' },
      h('span', null, 'AntyOskar'), h('span', { class: 'klp-actions' }, ui.collapse, close));

    panel = h('aside', { id: ID.panel, hidden: true }, head, body, foot);
    document.body.appendChild(panel);
    makeDraggable(head);
    syncUI();
    refreshKeys();
    renderFiles();
    renderVideos();
  };

  /* ---------- lista plików: widok, zmiany, powiadomienie ---------- */
  const renderFiles = () => {
    if (!ui.fileList) return;
    foldLabels();
    ui.fileList.textContent = '';
    if (!S.files.length) {
      ui.fileList.append(h('div', { class: 'klp-note' }, 'Lista pusta. Kliknij ikonę obrazka przy pliku, aby go dodać.'));
      return;
    }
    S.files.slice().reverse().forEach((e) => {
      // miniatura jest zasłonięta ikoną oka i w ogóle się nie pobiera, dopóki ktoś w nią nie kliknie
      let eye = null;
      if (e.thumb) {
        const SVGNS = 'http://www.w3.org/2000/svg';
        const eyeIcon = () => {
          const svg = document.createElementNS(SVGNS, 'svg');
          svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
          svg.innerHTML = '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>';
          return svg;
        };
        eye = h('button', { type: 'button', class: 'klp-eye', title: 'Pokaż podgląd pliku', 'aria-label': 'Pokaż podgląd pliku' });
        eye.append(eyeIcon());
        let shown = false;
        eye.addEventListener('click', () => {
          shown = !shown;
          eye.textContent = '';
          if (shown) {
            const img = h('img', { src: e.thumb, alt: '' });
            img.addEventListener('error', () => { eye.textContent = ''; eye.append(eyeIcon()); shown = false; eye.title = 'Podgląd niedostępny'; });
            eye.append(img); eye.title = 'Zasłoń podgląd';
          } else { eye.append(eyeIcon()); eye.title = 'Pokaż podgląd pliku'; }
        });
      }
      const rm = h('button', { type: 'button', title: 'Usuń z listy', class: 'klp-link' }, '✕');
      rm.addEventListener('click', () => { const k = fileKeyOf(e); S.files = S.files.filter((x) => fileKeyOf(x) !== k); filesChanged(); });
      ui.fileList.append(h('div', { class: 'klp-file' }, eye,
        h('span', { class: 'klp-fname', title: (e.name || '') + ' (' + e.info + ')' }, e.name || '(bez nazwy)', h('small', null, e.info)), rm));
    });
  };
  const filesChanged = () => { save(); compileFiles(); decorateFiles(); evaluateAll(); renderFiles(); };

  let toastEl = null;
  const toast = (msg, onClick) => {
    if (toastEl) toastEl.remove();
    const el = h('div', { id: 'kl-toast', role: 'status' }, msg);
    toastEl = el;
    el.addEventListener('click', () => { el.remove(); if (toastEl === el) toastEl = null; onClick && onClick(); });
    document.body.appendChild(el);
    later(() => { el.remove(); if (toastEl === el) toastEl = null; }, 6000);
  };
  const toggleFile = (sig, quiet) => {
    const key = fileKeyOf(sig);
    const had = fileKeys.has(key);
    if (had) S.files = S.files.filter((e) => fileKeyOf(e) !== key);
    else { S.files.push({ name: sig.name, info: sig.info, thumb: sig.thumb, added: Date.now() }); if (S.files.length > 500) S.files.shift(); }
    filesChanged();
    if (!quiet) toast((had ? 'Usunięto z zakazanych: ' : 'Dodano do zakazanych plików: ') + clip(sig.name || sig.info, 40) + ' (' + sig.info + '). Kliknij, aby cofnąć.', () => toggleFile(sig, true));
  };
  /* filmiki i kanały: widok listy i zmiany */
  const renderVideos = () => {
    if (!ui.videoList) return;
    foldLabels();
    ui.videoList.textContent = '';
    if (!S.videos.length) ui.videoList.append(h('div', { class: 'klp-note' }, 'Lista pusta. Kliknij ikonę obrazka przy filmiku, aby go dodać.'));
    S.videos.slice().reverse().forEach((v) => {
      const rm = h('button', { type: 'button', title: 'Usuń z listy', class: 'klp-link' }, '✕');
      rm.addEventListener('click', () => { S.videos = S.videos.filter((x) => x.key !== v.key); videosChanged(); });
      const known = v.author && !S.channels.some((c) => fold(c) === fold(v.author));
      const ch = known ? h('button', { type: 'button', class: 'klp-link', title: 'Blokuj wszystkie filmiki tego kanału' }, '[+ kanał]') : null;
      if (ch) ch.addEventListener('click', () => addChannel(v.author));
      ui.videoList.append(h('div', { class: 'klp-file' },
        h('span', { class: 'klp-fname', title: (v.title || v.key) + (v.author ? ' · ' + v.author : '') }, v.title || v.key, h('small', null, v.author || 'kanał nieznany')), ch, rm));
    });
    ui.chanList.textContent = '';
    if (!S.channels.length) ui.chanList.append(h('div', { class: 'klp-note' }, 'Brak zakazanych kanałów.'));
    S.channels.forEach((c) => {
      const off = S.channelsOff.indexOf(c) >= 0;
      const txt = h('span', { class: 'klp-wtext' + (off ? ' off' : ''), title: c }, c);
      const eye = eyeButton(off, () => {
        S.channelsOff = off ? S.channelsOff.filter((x) => x !== c) : S.channelsOff.concat(c);
        videosChanged();
      }, 'kanał');
      const rm = h('button', { type: 'button', class: 'klp-mini klp-x', title: 'Usuń z listy', 'aria-label': 'Usuń z listy' }, '✕');
      rm.addEventListener('click', () => { S.channels = S.channels.filter((x) => x !== c); S.channelsOff = S.channelsOff.filter((x) => x !== c); videosChanged(); });
      ui.chanList.append(h('div', { class: 'klp-wrow' }, txt, eye, rm));
    });
  };
  const videosChanged = () => { save(); compileVideos(); decorateVideos(); evaluateAll(); renderVideos(); };
  const addChannel = (name) => {
    name = String(name || '').replace(/\s+/g, ' ').trim();
    if (!name) return;
    if (S.channels.some((c) => fold(c) === fold(name))) { toast('Kanał „' + clip(name, 30) + '” jest już na liście.'); return; }
    S.channels.push(name);
    if (!S.features.videos) setFeature('videos', true);
    videosChanged();
    toast('Dodano kanał: „' + clip(name, 30) + '”. Kliknij, aby cofnąć.', () => { S.channels = S.channels.filter((c) => c !== name); S.channelsOff = S.channelsOff.filter((c) => c !== name); videosChanged(); });
  };
  const toggleVideo = (sig, quiet) => {
    const had = videoKeys.has(sig.key);
    if (had) S.videos = S.videos.filter((v) => v.key !== sig.key);
    else { S.videos.push({ key: sig.key, title: sig.title, author: sig.id ? ytCache[sig.id] || '' : '', url: sig.url, added: Date.now() }); if (S.videos.length > 500) S.videos.shift(); }
    videosChanged();
    if (!had && sig.id && !ytCache[sig.id]) {          // dociągnij nazwę kanału, żeby dało się go zablokować z panelu
      const f = document.getElementById('f' + sig.postId + '_0');
      if (f) wantAuthor(f, sig);
    }
    if (!quiet) toast((had ? 'Usunięto z zakazanych filmików: ' : 'Dodano do zakazanych filmików: ') + clip(sig.title || sig.key, 40) + '. Kliknij, aby cofnąć.', () => toggleVideo(sig, true));
  };
  // przechwytujemy kliknięcie ikony Lightboxa, zanim zrobi to strona
  const onFileBtn = (e) => {
    if (!e.target || !e.target.closest) return;
    const btn = e.target.closest('.lightboxTriggerBtn');
    const f = btn && btn.closest('.file');
    if (!f) return;
    const vsig = S.features.videos ? videoSig(f) : null;
    if (vsig) { e.preventDefault(); e.stopImmediatePropagation(); toggleVideo(vsig); return; }
    if (!S.features.files) return;
    const sig = fileSig(f);
    if (!sig) return;                        // nie rozpoznano pliku: zostaje zwykły Lightbox
    e.preventDefault(); e.stopImmediatePropagation();
    toggleFile(sig);
  };

  /* ---------- skróty klawiszowe i dodawanie zaznaczenia do słów ---------- */
  const MODS = ['Control', 'Shift', 'Alt', 'Meta', 'AltGraph'];
  const comboOf = (e) => {
    if (!e.key || MODS.indexOf(e.key) >= 0) return null;
    if (e.getModifierState && e.getModifierState('AltGraph')) return null;   // AltGr = polskie znaki
    const k = /^(Key|Digit)/.test(e.code || '') ? e.code.replace(/^(Key|Digit)/, '') : (e.key.length === 1 ? e.key.toUpperCase() : e.key);
    const m = [];
    if (e.ctrlKey) m.push('Ctrl'); if (e.altKey) m.push('Alt'); if (e.shiftKey) m.push('Shift'); if (e.metaKey) m.push('Meta');
    m.push(k === ' ' ? 'Space' : k);
    return m.join('+');
  };
  // skróty zajęte przez przeglądarki (Chrome / Edge / Firefox, Windows i Linux) – tylko ostrzeżenie
  const RESERVED = new RegExp('^(Ctrl\\+[ABCDEFGHIJKLMNOPRSTUVWXYZ]|Ctrl\\+Shift\\+[BCDEGIJKLMNOPRTUVWY]|Alt\\+(F4|Left|Right|Home)|Ctrl\\+(Tab|PageUp|PageDown)|Ctrl\\+Shift\\+(Tab|PageUp|PageDown))$');
  const KEY_DEFAULT_NOTE = 'Zaznacz tekst i naciśnij skrót, a trafi na listę słów zakazanych.';
  const keyLabel = (c) => c || 'brak';
  const KEYS = [
    { id: 'addWord', label: 'Dodaj zaznaczony tekst do słów zakazanych', run: () => addSelectionToWords() },
    { id: 'panel', label: 'Otwórz / zamknij panel filtrów', run: () => togglePanel() },
  ];

  const selectedPhrase = () => {
    const a = document.activeElement;
    let raw = '';
    if (a && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && /^(text|search)$/.test(a.type))) && !(panel && panel.contains(a)) && typeof a.selectionStart === 'number' && a.selectionEnd > a.selectionStart) {
      raw = a.value.slice(a.selectionStart, a.selectionEnd);
    } else {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || (panel && sel.anchorNode && panel.contains(sel.anchorNode))) return '';
      raw = sel.toString();
    }
    return raw.replace(/\s+/g, ' ').trim().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');   // bez spacji i znaków na brzegach
  };
  const sameWord = (a, b) => (S.wordsFold ? fold(a) : a.toLowerCase()).replace(/\s+/g, ' ') === (S.wordsFold ? fold(b) : b.toLowerCase()).replace(/\s+/g, ' ');
  const wordLines = () => S.words.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const EYE_ON = '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>';
  const EYE_OFF = '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" opacity=".45"/><circle cx="12" cy="12" r="3" opacity=".45"/><path d="M3 3l18 18"/>';
  const eyeButton = (off, onClick, what) => {
    const eye = h('button', { type: 'button', class: 'klp-mini', 'aria-pressed': String(!off),
      title: off ? 'Wyłączone: kliknij, aby włączyć z powrotem' : 'Włączone: kliknij, aby wyłączyć na chwilę (' + what + ' zostaje na liście)', 'aria-label': off ? 'Włącz' : 'Wyłącz' });
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); svg.innerHTML = off ? EYE_OFF : EYE_ON;
    eye.append(svg);
    eye.addEventListener('click', onClick);
    return eye;
  };
  const renderWords = () => {
    if (!ui.wordList) return;
    ui.wordList.textContent = '';
    const lines = wordLines();
    if (!lines.length) { ui.wordList.append(h('div', { class: 'klp-note' }, 'Lista pusta. Wpisz słowo i kliknij +.')); return; }
    lines.forEach((line, idx) => {
      const bad = wordErrors.indexOf(line) >= 0, off = S.wordsOff.indexOf(line) >= 0;
      const txt = h('span', { class: 'klp-wtext' + (bad ? ' bad' : '') + (off ? ' off' : ''), title: line }, line);
      const eye = eyeButton(off, () => {
        S.wordsOff = off ? S.wordsOff.filter((x) => x !== line) : S.wordsOff.concat(line);
        setWords(S.words);
      }, 'słowo');
      const rm = h('button', { type: 'button', class: 'klp-mini klp-x', title: 'Usuń z listy', 'aria-label': 'Usuń z listy' }, '✕');
      rm.addEventListener('click', () => {
        S.wordsOff = S.wordsOff.filter((x) => x !== line);
        setWords(lines.filter((_, i) => i !== idx).join('\n'));
      });
      ui.wordList.append(h('div', { class: 'klp-wrow' }, txt, bad ? h('small', { class: 'klp-bad' }, 'błąd') : null, eye, rm));
    });
  };
  const appendWord = (phrase) => setWords((S.words && !/\n$/.test(S.words) ? S.words + '\n' : S.words) + phrase);
  const addWordManual = () => {
    const v = ui.wordInput.value.replace(/\s+/g, ' ').trim();
    if (!v) return;
    if (v.length > 200) { toast('Wpis jest za długi (maks. 200 znaków).'); return; }
    const dupM = wordLines().find((l) => sameWord(l, v));
    if (dupM) {
      ui.wordInput.value = '';
      if (S.wordsOff.indexOf(dupM) >= 0) { S.wordsOff = S.wordsOff.filter((x) => x !== dupM); setWords(S.words); toast('To wyrażenie było wyłączone. Włączono je z powrotem.'); }
      else toast('To wyrażenie jest już na liście.');
      return;
    }
    appendWord(v);
    ui.wordInput.value = '';
    ui.wordInput.focus();
  };
  const setWords = (text) => {
    S.words = text; save();
    compileWords(); evaluateAll(); syncUI();
  };
  const addSelectionToWords = () => {
    const phrase = selectedPhrase();
    if (phrase.length < 2) { toast('Najpierw zaznacz tekst, który ma trafić na listę słów zakazanych.'); return; }
    if (phrase.length > 200) { toast('Zaznaczenie jest za długie (maks. 200 znaków).'); return; }
    const lines = S.words.split(/\r?\n/);
    const dup = lines.find((l) => l.trim() && sameWord(l.trim(), phrase));
    if (dup) {
      if (S.wordsOff.indexOf(dup.trim()) >= 0) { S.wordsOff = S.wordsOff.filter((x) => x !== dup.trim()); setWords(S.words); toast('„' + clip(phrase, 40) + '” było wyłączone. Włączono je z powrotem.'); }
      else toast('„' + clip(phrase, 40) + '” jest już na liście słów zakazanych.');
      return;
    }
    const was = S.features.words;
    if (!was) setFeature('words', true);
    appendWord(phrase);
    toast('Dodano do słów zakazanych: „' + clip(phrase, 40) + '”.' + (was ? '' : ' Włączono filtr słów.') + (isThreadPage() ? ' Ukrywa tematy na liście tematów.' : '') + ' Kliknij, aby cofnąć.', () => {
      const ls = S.words.split(/\r?\n/); let i = ls.length - 1;
      while (i >= 0 && ls[i].trim() !== phrase) i--;
      if (i >= 0) { ls.splice(i, 1); setWords(ls.join('\n')); }
      if (!was) setFeature('words', false);
    });
  };

  let recording = null;
  const onKey = (e) => {
    if (recording || e.repeat) return;
    const c = comboOf(e);
    if (!c) return;
    const k = KEYS.find((x) => S.keys[x.id] && S.keys[x.id] === c);
    if (!k) return;
    e.preventDefault(); e.stopPropagation();
    safe(k.run);
  };
  const refreshKeys = () => {
    KEYS.forEach((k) => { const b = ui.keyBtns && ui.keyBtns[k.id]; if (b && !b.dataset.rec) b.textContent = keyLabel(S.keys[k.id]); });
    if (ui.keyHint) ui.keyHint.textContent = S.keys.addWord ? 'Zaznacz tekst i naciśnij ' + S.keys.addWord + ', aby dodać go do listy.' : KEY_DEFAULT_NOTE + ' (skrót wyłączony)';
  };
  const recordKey = (k, btn) => {
    if (recording) return;
    recording = k.id; btn.dataset.rec = '1'; btn.textContent = 'naciśnij skrót… (Esc: anuluj, Backspace: wyłącz)';
    const finish = (msg) => {
      document.removeEventListener('keydown', handler, true);
      delete btn.dataset.rec; recording = null; refreshKeys();
      if (ui.keyNote) ui.keyNote.textContent = msg || '';
    };
    const handler = (e) => {
      if (dead) return finish('');
      if (e.key === 'Shift' || e.key === 'Control' || e.key === 'Alt' || e.key === 'Meta') return;   // czekamy na właściwy klawisz
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.key === 'Escape') return finish('');
      if (e.key === 'Backspace' || e.key === 'Delete') { S.keys[k.id] = ''; save(); return finish('Skrót wyłączony.'); }
      const c = comboOf(e);
      if (!c) return finish('Tego skrótu nie da się użyć (AltGr).');
      if (!(e.ctrlKey || e.altKey || e.metaKey)) return finish('Skrót musi zawierać Ctrl, Alt lub Meta (inaczej przeszkadzałby w pisaniu).');
      const other = KEYS.find((x) => x.id !== k.id && S.keys[x.id] === c);
      if (other) return finish('Ten skrót ma już funkcja: ' + other.label + '.');
      S.keys[k.id] = c; save();
      finish(RESERVED.test(c) ? c + ' to zwykle skrót przeglądarki (strona go przejmie, ale coś może przestać działać).' : '');
    };
    document.addEventListener('keydown', handler, true);
    keyStop = () => finish('');
  };
  let keyStop = null;

  /* ---------- przeciąganie ---------- */
  const makeDraggable = (head) => {
    head.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('button')) return;
      const r = panel.getBoundingClientRect();
      const dx = e.clientX - r.left, dy = e.clientY - r.top;
      let pos = null;
      head.setPointerCapture(e.pointerId);
      const move = (ev) => {
        pos = {
          left: clamp(ev.clientX - dx, 4, document.documentElement.clientWidth - r.width - 4),
          top: clamp(ev.clientY - dy, 4, window.innerHeight - 40),
        };
        panel.style.right = 'auto'; panel.style.left = pos.left + 'px'; panel.style.top = pos.top + 'px';
      };
      const up = () => {
        head.removeEventListener('pointermove', move); head.removeEventListener('pointerup', up);
        if (pos) { S.pos = pos; save(); }
      };
      head.addEventListener('pointermove', move); head.addEventListener('pointerup', up);
    });
    head.addEventListener('dblclick', (e) => {
      if (e.target.closest('button')) return;
      S.pos = null; save(); place();
    });
  };

  /* ---------- położenie: pod panelem „Obserwowane” ---------- */
  const visibleWatcher = () => {
    const w = document.getElementById('thread-watcher');
    const root = document.documentElement.classList;
    if (!w || root.contains('watcher-hidden') || root.contains('watcher-panel-hidden')) return null;
    const cs = getComputedStyle(w);
    if (cs.display === 'none' || cs.visibility === 'hidden') return null;
    const r = w.getBoundingClientRect();
    return r.width > 0 ? r : null;
  };
  const place = () => {
    if (!panel || panel.hidden) return;
    const vw = document.documentElement.clientWidth;
    if (S.pos) {
      const r = panel.getBoundingClientRect();
      panel.style.right = 'auto';
      panel.style.left = clamp(S.pos.left, 4, Math.max(4, vw - r.width - 4)) + 'px';
      panel.style.top = clamp(S.pos.top, 4, Math.max(4, window.innerHeight - 40)) + 'px';
      panel.style.maxHeight = Math.max(160, window.innerHeight - parseFloat(panel.style.top) - 8) + 'px';
      return;
    }
    const wr = vw >= 700 ? visibleWatcher() : null;
    const menu = document.getElementById('menu');
    const minTop = (menu ? Math.max(0, menu.getBoundingClientRect().bottom) : 0) + 8;
    const top = wr ? Math.max(wr.bottom + 12, minTop) : minTop;
    panel.style.width = (wr ? clamp(Math.round(wr.width), 260, 360) : 300) + 'px';
    panel.style.left = 'auto';
    panel.style.right = (wr ? Math.max(8, vw - wr.right) : 14) + 'px';
    panel.style.top = top + 'px';
    panel.style.maxHeight = Math.max(160, window.innerHeight - top - 12) + 'px';
  };
  let raf = 0;
  const placeSoon = () => { if (!raf && !dead) raf = requestAnimationFrame(() => { raf = 0; if (!dead) place(); }); };

  /* ---------- kolory z motywu strony ---------- */
  const solid = (c) => c && c !== 'transparent' && !/rgba\(\s*0,\s*0,\s*0,\s*0\s*\)/.test(c);
  const syncTheme = () => {
    if (!panel) return;
    const set = (k, v) => { if (v) panel.style.setProperty(k, v); else panel.style.removeProperty(k); };
    const w = document.getElementById('thread-watcher');
    if (w) {
      const cs = getComputedStyle(w);
      const hd = $('.watcherHeader', w);
      const hcs = hd ? getComputedStyle(hd) : null;
      set('--klp-bg', solid(cs.backgroundColor) ? cs.backgroundColor : '');
      set('--klp-fg', cs.color);
      set('--klp-bd', cs.borderTopColor);
      set('--klp-bw', parseFloat(cs.borderTopWidth) > 0 ? cs.borderTopWidth : '');
      set('--klp-r', cs.borderTopLeftRadius);
      set('--klp-sh', cs.boxShadow !== 'none' ? cs.boxShadow : '');
      set('--klp-fs', cs.fontSize);
      set('--klp-hbg', hcs && solid(hcs.backgroundColor) ? hcs.backgroundColor : '');
      set('--klp-hfg', hcs ? hcs.color : '');
    }
    const icon = $('#menu .navIconBtn:not(#' + ID.btn + ')');
    if (icon) set('--klp-acc', getComputedStyle(icon).color);
  };

  /* ---------- ikona na górnym pasku ---------- */
  const ICON = '<line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/>' +
    '<line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/>' +
    '<line x1="14" x2="14" y1="2" y2="6"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="16" x2="16" y1="18" y2="22"/>';
  let navHost = null, navMO = null, navFights = 0;
  const mountNav = () => {
    if (dead) return false;
    const host = $('#menu .navUtility') || document.getElementById('menu');
    if (!host) return false;
    if (!nav) {
      nav = h('a', { href: '#kl-panel', id: ID.btn, class: 'navIconBtn', title: 'AntyOskar (panel filtrów i funkcji)', 'aria-label': 'AntyOskar', 'aria-expanded': 'false' });
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('class', 'navIcon'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
      svg.innerHTML = ICON;
      nav.append(svg, h('span', { class: 'navIconLabel' }, 'AntyOskar'));
      nav.addEventListener('click', (e) => { e.preventDefault(); togglePanel(); });
    }
    if (host.lastElementChild !== nav) host.appendChild(nav);   // pierwsza od prawej
    if (navHost !== host) {
      navMO && navMO.disconnect();
      navHost = host;
      navMO = new MutationObserver(() => {                       // inne skrypty dodają ikony później
        if (host.lastElementChild !== nav && navFights++ < 12) host.appendChild(nav);
      });
      navMO.observe(host, { childList: true });
    }
    syncTheme();
    return true;
  };

  const togglePanel = (force) => {
    const open = force == null ? panel.hidden : force;
    panel.hidden = !open;
    S.panelOpen = open; save();
    if (nav) nav.setAttribute('aria-expanded', String(open));
    if (open) { syncTheme(); syncUI(); place(); later(place, 120); }
  };

  /* ---------- obserwatorzy i zdarzenia ---------- */
  let watcherEl = null, watcherRO = null, watcherMO = null;
  const attachWatcher = () => {
    const w = document.getElementById('thread-watcher');
    if (!w || w === watcherEl) return;
    watcherEl = w;
    watcherRO && watcherRO.disconnect(); watcherMO && watcherMO.disconnect();
    if (window.ResizeObserver) { watcherRO = new ResizeObserver(placeSoon); watcherRO.observe(w); }
    watcherMO = new MutationObserver(placeSoon);
    watcherMO.observe(w, { attributes: true, attributeFilter: ['style', 'class'] });
    syncTheme(); placeSoon();
  };

  let debounce = 0;
  const applyDom = () => {
    FEATURES.forEach((f) => { if (f.nodes && S.features[f.id]) safe(f.nodes); });
    evaluateNew();
    if (revealOn) decorateEyes();
    updateInfo();
  };
  const refreshSoon = () => { clearTimeout(debounce); debounce = later(applyDom, 100); };
  const domMO = new MutationObserver((records) => {
    if (panel && records.every((r) => panel.contains(r.target))) return;   // własne zmiany panelu
    refreshSoon(); attachWatcher();
  });
  const EVENTS = ['mutsuba:posts-added', 'mutsuba:chunk-restored', 'mutsuba:prefs-changed'];
  const onEvent = () => { refreshSoon(); placeSoon(); };
  let winTimer = 0;
  const onWinResize = () => {          // tylko przy zmianie rozmiaru okna (nie przy przewijaniu): pasek działów i okno komentarza
    clearTimeout(winTimer);
    winTimer = later(() => { if (S.features.navNames) safe(fixNavGap); if (formTa) safe(applyFormSize); }, 150);
  };
  const onResize = () => placeSoon();
  const themeLink = document.getElementById('theme-css');
  const onTheme = () => later(() => { syncTheme(); placeSoon(); if (S.features.navNames) safe(fixNavGap); if (S.features.spoilers) rebuildCss(); }, 50);

  /* ---------- start ---------- */
  const rootEl = document.documentElement;
  compileWords();
  compileFiles();
  compileVideos();
  rebuildCss();
  buildPanel();
  FEATURES.forEach((f) => { if (S.features[f.id] && f.on) safe(f.on); });
  evaluateAll();
  if (!mountNav()) { [300, 1200, 3000].forEach((ms) => later(() => { if (!nav || !nav.isConnected) mountNav(); }, ms)); }
  attachWatcher();
  domMO.observe(document.body, { childList: true, subtree: true });
  EVENTS.forEach((e) => window.addEventListener(e, onEvent));
  window.addEventListener('resize', onResize);
  window.addEventListener('resize', onWinResize);
  window.addEventListener('scroll', onResize, { passive: true });
  document.addEventListener('click', onFileBtn, true);
  document.addEventListener('keydown', onKey, true);
  themeLink && themeLink.addEventListener('load', onTheme);
  if (S.features.spoilers) later(rebuildCss, 800);                 // arkusze motywu mogą dojść po starcie skryptu
  [0, 250, 1000, 3000].forEach((ms) => later(() => { applyDom(); mountNav(); attachWatcher(); syncTheme(); placeSoon(); }, ms));
  if (S.panelOpen) togglePanel(true);

  window.__klCleanup = () => {
    dead = true; timers.forEach(clearTimeout); if (raf) cancelAnimationFrame(raf);
    domMO.disconnect(); navMO && navMO.disconnect(); watcherRO && watcherRO.disconnect(); watcherMO && watcherMO.disconnect();
    EVENTS.forEach((e) => window.removeEventListener(e, onEvent));
    window.removeEventListener('resize', onResize); window.removeEventListener('resize', onWinResize); window.removeEventListener('scroll', onResize);
    document.removeEventListener('click', onFileBtn, true);
    document.removeEventListener('keydown', onKey, true); keyStop && keyStop();
    toastEl && toastEl.remove();
    themeLink && themeLink.removeEventListener('load', onTheme);
    FEATURES.forEach((f) => { if (S.features[f.id] && f.off) safe(f.off); });
    $$('.kl-hide').forEach((e) => e.classList.remove('kl-hide'));
    $$('[data-kl-done]').forEach((e) => { delete e.dataset.klDone; delete e.dataset.klWhy; delete e.dataset.klKey; delete e.dataset.klExc; });
    revealOn = false; $$('.kl-eyebtn').forEach((e) => e.remove());
    rootEl.classList.remove('kl-reveal');
    panel && panel.remove(); nav && nav.remove(); styleEl.remove();
    delete window.__klCleanup;
  };
})();
