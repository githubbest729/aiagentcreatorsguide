/* ==========================================================
   AI Agent Creator's Guide — app controller (vanilla ES6, zero deps)
   Search · filters · tracker · bookmarks · export/import · drawer
   PWA lifecycle: install UX, SW updates, online pill, theme
   ========================================================== */
(function () {
  'use strict';

  var RULES = window.GUIDE_DATA || [];
  var CATS = window.GUIDE_CATEGORIES || [];
  var VERSION = window.GUIDE_VERSION || '1.0.0';
  var STORE_KEY = 'aag.state.v1';
  var THEME_KEY = 'aag.theme';
  var PRIORITIES = ['Critical', 'High', 'Recommended'];
  var LAYERS = ['Hallucination', 'Frontend', 'Backend', 'MCP', 'Security', 'Ops'];

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var byId = {};
  RULES.forEach(function (r, i) {
    r._i = i;
    r._hay = (r.id + ' ' + r.title + ' ' + r.instruction + ' ' + r.verification).toLowerCase();
    byId[r.id] = r;
  });

  /* ---------- Safe storage ---------- */
  var mem = {};
  function sGet(k) { try { return localStorage.getItem(k); } catch (e) { return mem[k] || null; } }
  function sSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { mem[k] = v; } }

  /* ---------- State ---------- */
  var done = Object.create(null);
  var marks = Object.create(null);
  var filters = { q: '', cat: '', priority: '', layer: '', status: 'All' };
  var visible = [];

  function loadState() {
    try {
      var s = JSON.parse(sGet(STORE_KEY) || '{}');
      (s.done || []).forEach(function (id) { if (byId[id]) done[id] = 1; });
      (s.bookmarks || []).forEach(function (id) { if (byId[id]) marks[id] = 1; });
    } catch (e) { /* ignore corrupt state */ }
  }
  function saveState() {
    sSet(STORE_KEY, JSON.stringify({ done: Object.keys(done), bookmarks: Object.keys(marks), updated: new Date().toISOString() }));
  }

  /* ---------- Utils ---------- */
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function catName(key) { var c = CATS.filter(function (x) { return x.key === key; })[0]; return c ? c.name : key; }
  function announce(msg) { var el = $('#sr-live'); el.textContent = ''; setTimeout(function () { el.textContent = msg; }, 30); }
  function debounce(fn, ms) { var t; return function () { var a = arguments, c = this; clearTimeout(t); t = setTimeout(function () { fn.apply(c, a); }, ms); }; }

  function toast(msg, opts) {
    opts = opts || {};
    var box = $('#toasts');
    var el = document.createElement('div');
    el.className = 'toast';
    el.setAttribute('role', opts.sticky ? 'alert' : 'status');
    var sp = document.createElement('span'); sp.textContent = msg; el.appendChild(sp);
    (opts.actions || []).forEach(function (a) {
      var b = document.createElement('button'); b.type = 'button'; b.textContent = a.label;
      if (a.ghost) b.className = 'ghost';
      b.addEventListener('click', function () { el.remove(); a.fn && a.fn(); });
      el.appendChild(b);
    });
    box.appendChild(el);
    if (!opts.sticky) setTimeout(function () { el.remove(); }, opts.ms || 2600);
    return el;
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    return new Promise(function (res, rej) {
      var ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy') ? res() : rej(new Error('copy failed')); } catch (e) { rej(e); }
      ta.remove();
    });
  }

  function download(name, text, type) {
    var blob = new Blob([text], { type: type });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  function ruleMarkdown(r) {
    return '### #' + r.id + ' — ' + r.title + '\n' +
      '**Domain:** ' + catName(r.category) + ' · **Priority:** ' + r.priority + ' · **Layer:** ' + r.layer + '\n\n' +
      r.instruction + '\n\n' +
      '**Verify:** ' + r.verification + '\n';
  }

  /* ---------- Overlay manager ---------- */
  var stack = [];
  var FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])';
  function lockScroll() { document.body.style.overflow = stack.length ? 'hidden' : ''; }
  function openOverlay(o) {
    if (stack.indexOf(o) > -1) return;
    o.last = document.activeElement;
    stack.push(o);
    o.show();
    lockScroll();
    var f = $$(FOCUSABLE, o.el).filter(function (n) { return !n.hidden && n.offsetParent !== null; })[0];
    setTimeout(function () { (o.focus ? o.focus() : f || o.el).focus && (o.focus ? o.focus() : f || o.el).focus(); }, 30);
  }
  function closeOverlay(o, restore) {
    var i = stack.indexOf(o); if (i < 0) return;
    stack.splice(i, 1);
    o.hide();
    lockScroll();
    if (restore !== false && o.last && o.last.focus) { try { o.last.focus(); } catch (e) {} }
  }
  function mkOverlay(elSel, scrimSel, extra) {
    var el = $(elSel), sc = $(scrimSel);
    var o = {
      el: el,
      show: function () { el.hidden = false; sc.hidden = false; el.classList.add('open'); extra && extra.onShow && extra.onShow(); },
      hide: function () { el.hidden = true; sc.hidden = true; el.classList.remove('open'); extra && extra.onHide && extra.onHide(); }
    };
    if (extra && extra.sidebar) {
      o.show = function () { el.classList.add('open'); sc.hidden = false; $('#bb-filters').setAttribute('aria-expanded', 'true'); };
      o.hide = function () { el.classList.remove('open'); sc.hidden = true; $('#bb-filters').setAttribute('aria-expanded', 'false'); };
    }
    sc.addEventListener('click', function () { closeOverlay(o); });
    return o;
  }
  document.addEventListener('keydown', function (e) {
    var top = stack[stack.length - 1];
    if (!top) return;
    if (e.key === 'Escape') { e.preventDefault(); closeOverlay(top); return; }
    if (e.key === 'Tab') {
      var f = $$(FOCUSABLE, top.el).filter(function (n) { return !n.hidden && n.offsetParent !== null; });
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  var drawerO, menuO, modalO, sideO;

  /* ---------- Filtering ---------- */
  function tokens(q) { return q.toLowerCase().split(/\s+/).filter(Boolean); }
  function applyFilters() {
    var toks = tokens(filters.q);
    visible = RULES.filter(function (r) {
      if (filters.cat && r.category !== filters.cat) return false;
      if (filters.priority && r.priority !== filters.priority) return false;
      if (filters.layer && r.layer !== filters.layer) return false;
      if (filters.status === 'Completed' && !done[r.id]) return false;
      if (filters.status === 'Remaining' && done[r.id]) return false;
      if (filters.status === 'Bookmarked' && !marks[r.id]) return false;
      for (var i = 0; i < toks.length; i++) {
        var t = toks[i];
        if (t.charAt(0) === '#') t = t.slice(1);
        if (r._hay.indexOf(t) < 0) return false;
      }
      return true;
    });
  }

  /* ---------- Rendering ---------- */
  var ICON_STAR = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/></svg>';
  var ICON_COPY = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>';
  var ICON_OPEN = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6m0-6-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';

  function cardHTML(r) {
    var d = !!done[r.id], m = !!marks[r.id];
    return '<article class="rule' + (d ? ' done' : '') + '" id="rule-' + r.id + '" data-id="' + r.id + '" data-p="' + r.priority + '" role="listitem">' +
      '<div class="rule-top">' +
        '<a class="rule-id" href="#rule-' + r.id + '" aria-label="Rule ' + r.id + ', open details">#' + r.id + '</a>' +
        '<span class="badge p-' + r.priority + '">' + r.priority + '</span>' +
        '<span class="badge layer">' + r.layer + '</span>' +
        '<span class="rule-cat">' + esc(catName(r.category)) + '</span>' +
      '</div>' +
      '<h3 class="rule-title"><button type="button" data-act="open">' + esc(r.title) + '</button></h3>' +
      '<p class="rule-text">' + esc(r.instruction) + '</p>' +
      '<p class="rule-verify"><b>Verify</b>' + esc(r.verification) + '</p>' +
      '<div class="rule-actions">' +
        '<label class="check"><input type="checkbox" data-act="done"' + (d ? ' checked' : '') + ' aria-label="Mark rule ' + r.id + ' as implemented and verified"><span>' + (d ? 'Verified' : 'Mark done') + '</span></label>' +
        '<span class="spacer"></span>' +
        '<button type="button" class="tool' + (m ? ' on' : '') + '" data-act="mark" aria-pressed="' + m + '" aria-label="' + (m ? 'Remove bookmark from' : 'Bookmark') + ' rule ' + r.id + '" title="Bookmark">' + ICON_STAR + '</button>' +
        '<button type="button" class="tool" data-act="copy" aria-label="Copy rule ' + r.id + ' as Markdown" title="Copy Rule">' + ICON_COPY + '</button>' +
        '<button type="button" class="tool" data-act="open" aria-label="Open details for rule ' + r.id + '" title="Details">' + ICON_OPEN + '</button>' +
      '</div></article>';
  }

  function renderList() {
    applyFilters();
    var box = $('#rules');
    box.innerHTML = visible.map(cardHTML).join('');
    $('#empty').hidden = visible.length > 0;
    $('#result-count').textContent = 'Showing ' + visible.length + ' of ' + RULES.length + ' rules';
    renderChips();
  }

  function renderChips() {
    var chips = [];
    if (filters.q) chips.push(['q', '“' + filters.q + '”']);
    if (filters.cat) chips.push(['cat', catName(filters.cat)]);
    if (filters.priority) chips.push(['priority', filters.priority]);
    if (filters.layer) chips.push(['layer', filters.layer]);
    if (filters.status !== 'All') chips.push(['status', filters.status]);
    $('#active-chips').innerHTML = chips.map(function (c) {
      return '<button type="button" class="chip" data-clear="' + c[0] + '" aria-label="Remove filter ' + esc(c[1]) + '">' + esc(c[1]) + '</button>';
    }).join('');
  }

  function stats() {
    var per = {}, total = 0, d = 0;
    CATS.forEach(function (c) { per[c.key] = { done: 0, total: 0 }; });
    RULES.forEach(function (r) {
      per[r.category].total++; total++;
      if (done[r.id]) { per[r.category].done++; d++; }
    });
    return { per: per, total: total, done: d, pct: total ? Math.round(d / total * 100) : 0 };
  }

  function renderProgress() {
    var s = stats();
    $('#ov-done').textContent = s.done;
    $('#ov-total').textContent = s.total;
    $('#ring').style.setProperty('--p', s.total ? (s.done / s.total * 100) : 0);
    $('#ring').setAttribute('aria-label', 'Overall progress ' + s.pct + ' percent');
    $('#ring-text').textContent = s.pct + '%';
    $('#ov-bar').style.width = s.pct + '%';
    $('#bb-pct').textContent = s.pct + '%';
    CATS.forEach(function (c) {
      var p = s.per[c.key], w = p.total ? Math.round(p.done / p.total * 100) : 0;
      var li = $('[data-cat="' + c.key + '"]');
      if (li) { $('.cat-row span:last-child', li).textContent = p.done + '/' + p.total; $('.bar i', li).style.width = w + '%'; }
    });
    $('#menu-prog').innerHTML = CATS.map(function (c) {
      var p = s.per[c.key], w = p.total ? Math.round(p.done / p.total * 100) : 0;
      return '<li><div class="cat-row"><span>' + esc(c.name) + '</span><span>' + p.done + '/' + p.total + ' · ' + w + '%</span></div><div class="bar"><i style="width:' + w + '%"></i></div></li>';
    }).join('');
  }

  function buildSidebar() {
    $('#cat-list').innerHTML = CATS.map(function (c) {
      return '<li><button type="button" class="cat-item" data-cat="' + c.key + '" aria-pressed="false">' +
        '<span class="cat-row"><span>' + esc(c.name) + '</span><span>0/' + c.count + '</span></span><span class="bar"><i></i></span></button></li>';
    }).join('');
    var sel = $('#f-layer');
    LAYERS.forEach(function (l) { var o = document.createElement('option'); o.value = l; o.textContent = l; sel.appendChild(o); });
  }

  function syncControls() {
    $('#search').value = filters.q;
    $$('#f-priority button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.v === filters.priority)); });
    $$('#f-status button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.v === filters.status)); });
    $('#f-layer').value = filters.layer;
    $$('.cat-item').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.cat === filters.cat)); });
  }

  function refresh(opts) {
    renderList(); syncControls(); renderProgress();
    if (!(opts && opts.quiet)) announce('Showing ' + visible.length + ' of ' + RULES.length + ' rules');
    syncUrlFilters();
  }

  function syncUrlFilters() {
    try {
      var p = new URLSearchParams();
      if (filters.priority) p.set('priority', filters.priority);
      if (filters.status !== 'All') p.set('status', filters.status);
      if (filters.layer) p.set('layer', filters.layer);
      if (filters.cat) p.set('cat', filters.cat);
      var qs = p.toString();
      history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash);
    } catch (e) {}
  }
  function readUrlFilters() {
    try {
      var p = new URLSearchParams(location.search);
      if (PRIORITIES.indexOf(p.get('priority')) > -1) filters.priority = p.get('priority');
      if (['Completed', 'Remaining', 'Bookmarked'].indexOf(p.get('status')) > -1) filters.status = p.get('status');
      if (LAYERS.indexOf(p.get('layer')) > -1) filters.layer = p.get('layer');
      var c = p.get('cat'); if (c && CATS.some(function (x) { return x.key === c; })) filters.cat = c;
    } catch (e) {}
  }

  /* ---------- Rule actions ---------- */
  function toggleDone(id, val) {
    if (val) done[id] = 1; else delete done[id];
    saveState();
    announce('Rule ' + id + (val ? ' marked verified' : ' marked not done'));
    var needsRerender = filters.status === 'Completed' || filters.status === 'Remaining';
    if (needsRerender) { refresh({ quiet: true }); } else {
      var card = document.getElementById('rule-' + id);
      if (card) {
        card.classList.toggle('done', !!val);
        var span = $('.check span', card); if (span) span.textContent = val ? 'Verified' : 'Mark done';
        var cb = $('.check input', card); if (cb) cb.checked = !!val;
      }
      renderProgress();
    }
    if (currentId === id) renderDrawer();
  }
  function toggleMark(id) {
    var on = !marks[id];
    if (on) marks[id] = 1; else delete marks[id];
    saveState();
    toast(on ? 'Bookmarked #' + id : 'Bookmark removed');
    if (filters.status === 'Bookmarked') refresh({ quiet: true }); else {
      var b = $('#rule-' + id + ' [data-act="mark"]');
      if (b) { b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); b.setAttribute('aria-label', (on ? 'Remove bookmark from' : 'Bookmark') + ' rule ' + id); }
    }
    if (currentId === id) renderDrawer();
  }
  function copyRule(id) {
    copyText(ruleMarkdown(byId[id])).then(function () { toast('Copied rule #' + id + ' as Markdown'); }, function () { toast('Copy failed — select the text manually'); });
  }

  /* ---------- Drawer ---------- */
  var currentId = null;
  function drawerList() { return visible.some(function (r) { return r.id === currentId; }) ? visible : RULES; }
  function renderDrawer() {
    var r = byId[currentId]; if (!r) return;
    var list = drawerList(), idx = list.indexOf(r);
    $('#dr-pos').textContent = (idx + 1) + ' of ' + list.length;
    $('#dr-prev').disabled = idx <= 0;
    $('#dr-next').disabled = idx >= list.length - 1;
    var d = !!done[r.id], m = !!marks[r.id];
    $('#dr-body').innerHTML =
      '<div class="rule-top"><span class="rule-id">#' + r.id + '</span><span class="badge p-' + r.priority + '">' + r.priority + '</span><span class="badge layer">' + r.layer + '</span></div>' +
      '<h2 id="dr-title">' + esc(r.title) + '</h2>' +
      '<div class="dr-sec"><span class="eyebrow">Domain</span><p>' + esc(catName(r.category)) + '</p></div>' +
      '<div class="dr-sec"><span class="eyebrow">How to implement</span><p>' + esc(r.instruction) + '</p></div>' +
      '<div class="dr-sec"><span class="eyebrow">Verify in production</span><p>' + esc(r.verification) + '</p></div>';
    $('#dr-foot').innerHTML =
      '<label class="check"><input type="checkbox" id="dr-done"' + (d ? ' checked' : '') + '><span>' + (d ? 'Verified' : 'Mark done') + '</span></label><span class="spacer"></span>' +
      '<button type="button" class="btn" id="dr-mark" aria-pressed="' + m + '">' + (m ? '★ Bookmarked' : '☆ Bookmark') + '</button>' +
      '<button type="button" class="btn btn-accent" id="dr-copy">Copy Rule</button>';
    $('#dr-done').onchange = function (e) { toggleDone(currentId, e.target.checked); };
    $('#dr-mark').onclick = function () { toggleMark(currentId); };
    $('#dr-copy').onclick = function () { copyRule(currentId); };
  }
  function openRule(id, pushHash) {
    if (!byId[id]) return;
    currentId = id;
    renderDrawer();
    openOverlay(drawerO);
    if (pushHash !== false && location.hash !== '#rule-' + id) {
      try { history.pushState(null, '', location.pathname + location.search + '#rule-' + id); } catch (e) {}
    }
    announce('Rule ' + id + ': ' + byId[id].title);
  }
  function stepRule(delta) {
    var list = drawerList(), i = list.indexOf(byId[currentId]) + delta;
    if (i < 0 || i >= list.length) return;
    currentId = list[i].id; renderDrawer();
    try { history.replaceState(null, '', location.pathname + location.search + '#rule-' + currentId); } catch (e) {}
    announce('Rule ' + currentId + ': ' + byId[currentId].title);
  }
  function onDrawerClosed() {
    var id = currentId; currentId = null;
    if (/^#rule-/.test(location.hash)) {
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
    }
    var card = id && document.getElementById('rule-' + id);
    if (card) { card.classList.remove('flash'); void card.offsetWidth; card.classList.add('flash'); }
  }
  function handleHash() {
    var m = /^#rule-(\d{3})$/.exec(location.hash);
    if (m && byId[m[1]]) {
      if (filters.q || filters.cat || filters.priority || filters.layer || filters.status !== 'All') {
        if (!visible.some(function (r) { return r.id === m[1]; })) { /* keep filters; drawer falls back to full list */ }
      }
      currentId = m[1]; renderDrawer();
      if (stack.indexOf(drawerO) < 0) openOverlay(drawerO);
      var card = document.getElementById('rule-' + m[1]);
      if (card) card.scrollIntoView({ block: 'center' });
    } else if (stack.indexOf(drawerO) > -1) {
      closeOverlay(drawerO);
    }
  }

  /* ---------- Export / import ---------- */
  function exportJSON() {
    var data = { app: 'aiagentcreatorsguide', version: VERSION, exportedAt: new Date().toISOString(), total: RULES.length, done: Object.keys(done).sort(), bookmarks: Object.keys(marks).sort() };
    download('agent-guide-progress-' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify(data, null, 2), 'application/json');
    toast('Exported progress backup (.json)');
  }
  function exportMD() {
    var s = stats(), L = [];
    L.push('# 2026 AI Agent Production Readiness Audit', '');
    L.push('- **Generated:** ' + new Date().toISOString());
    L.push('- **Overall:** ' + s.done + ' / ' + s.total + ' rules verified (' + s.pct + '%)');
    L.push('- **Critical remaining:** ' + RULES.filter(function (r) { return r.priority === 'Critical' && !done[r.id]; }).length, '');
    L.push('## Summary by domain', '', '| Domain | Done | Total | % |', '|---|---:|---:|---:|');
    CATS.forEach(function (c) { var p = s.per[c.key]; L.push('| ' + c.name + ' | ' + p.done + ' | ' + p.total + ' | ' + Math.round(p.done / p.total * 100) + '% |'); });
    L.push('');
    CATS.forEach(function (c) {
      L.push('## ' + c.name, '');
      RULES.filter(function (r) { return r.category === c.key; }).forEach(function (r) {
        L.push('- [' + (done[r.id] ? 'x' : ' ') + '] **#' + r.id + '** ' + r.title + ' _(' + r.priority + ' · ' + r.layer + ')_' + (marks[r.id] ? ' ★' : ''));
        L.push('  - Verify: ' + r.verification);
      });
      L.push('');
    });
    download('agent-guide-audit-' + new Date().toISOString().slice(0, 10) + '.md', L.join('\n'), 'text/markdown');
    toast('Exported audit report (.md)');
  }
  function importJSON(file) {
    var fr = new FileReader();
    fr.onload = function () {
      try {
        var d = JSON.parse(fr.result);
        if (!d || d.app !== 'aiagentcreatorsguide' || !Array.isArray(d.done)) throw new Error('Not a valid backup file');
        var nd = d.done.filter(function (id) { return byId[id]; }), nb = (d.bookmarks || []).filter(function (id) { return byId[id]; });
        if (!window.confirm('Import ' + nd.length + ' verified rules and ' + nb.length + ' bookmarks? This replaces your current progress.')) return;
        done = Object.create(null); marks = Object.create(null);
        nd.forEach(function (id) { done[id] = 1; }); nb.forEach(function (id) { marks[id] = 1; });
        saveState(); refresh(); toast('Imported ' + nd.length + ' verified rules');
      } catch (err) { toast('Import failed: ' + err.message, { ms: 4000 }); }
    };
    fr.readAsText(file);
  }

  /* ---------- Modal ---------- */
  function showModal(title, html) {
    $('#modal-title').textContent = title;
    $('#modal-body').innerHTML = html;
    openOverlay(modalO);
  }
  function showShortcuts() {
    showModal('Keyboard shortcuts', '<ul><li><kbd>/</kbd> focus search</li><li><kbd>Esc</kbd> close drawer or menu</li><li><kbd>←</kbd> <kbd>→</kbd> previous / next rule in the drawer</li><li><kbd>D</kbd> toggle verified (drawer)</li><li><kbd>B</kbd> toggle bookmark (drawer)</li><li><kbd>C</kbd> copy rule as Markdown (drawer)</li><li><kbd>?</kbd> show this help</li></ul>');
  }
  function showIOS() {
    showModal('Install on iPhone or iPad', '<ol><li>Open this page in <b>Safari</b>.</li><li>Tap the <b>Share</b> button.</li><li>Choose <b>Add to Home Screen</b>.</li><li>Tap <b>Add</b>. The guide now opens full-screen and works offline.</li></ol>');
  }

  /* ---------- Theme ---------- */
  function currentTheme() { return sGet(THEME_KEY) || 'system'; }
  function applyTheme(t) {
    sSet(THEME_KEY, t);
    document.documentElement.setAttribute('data-theme', t);
    var dark = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute('content', dark ? '#0b1020' : '#ffffff');
    var names = { light: 'Light', dark: 'Dark', system: 'System' };
    var b = $('#theme-btn'); b.setAttribute('aria-label', 'Theme: ' + names[t] + '. Activate to change.'); b.title = 'Theme: ' + names[t];
    $$('#menu-theme button').forEach(function (x) { x.setAttribute('aria-pressed', String(x.dataset.v === t)); });
  }
  matchMedia('(prefers-color-scheme: dark)').addEventListener && matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () { if (currentTheme() === 'system') applyTheme('system'); });

  /* ---------- Online pill ---------- */
  function updateNet() {
    var on = navigator.onLine !== false, p = $('#net-pill');
    p.classList.toggle('pill-online', on); p.classList.toggle('pill-offline', !on);
    $('#net-text').textContent = on ? 'Online' : 'Offline';
  }

  /* ---------- PWA: install + SW ---------- */
  var deferredPrompt = null;
  var isStandalone = matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  var isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  function showInstallUI(show) { $('#install-btn').hidden = !show; $('#menu-install').hidden = !show; }
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferredPrompt = e; showInstallUI(true); });
  window.addEventListener('appinstalled', function () { deferredPrompt = null; showInstallUI(false); toast('App installed'); });
  function doInstall() {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    deferredPrompt.userChoice.finally(function () { deferredPrompt = null; showInstallUI(false); });
  }
  if (isIOS && !isStandalone) $('#ios-help').hidden = false;

  var reloading = false;
  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('./sw.js', { scope: './' }).then(function (reg) {
      function promptUpdate(w) {
        toast('New version available', { sticky: true, actions: [
          { label: 'Reload', fn: function () { w.postMessage({ type: 'SKIP_WAITING' }); } },
          { label: 'Later', ghost: true }
        ] });
      }
      if (reg.waiting && navigator.serviceWorker.controller) promptUpdate(reg.waiting);
      reg.addEventListener('updatefound', function () {
        var w = reg.installing; if (!w) return;
        w.addEventListener('statechange', function () {
          if (w.state === 'installed' && navigator.serviceWorker.controller) promptUpdate(w);
          if (w.state === 'installed' && !navigator.serviceWorker.controller) toast('Ready to use offline');
        });
      });
      setInterval(function () { reg.update().catch(function () {}); }, 60 * 60 * 1000);
      document.addEventListener('visibilitychange', function () { if (!document.hidden) reg.update().catch(function () {}); });
    }).catch(function () { /* SW unsupported on file:// etc. */ });
    navigator.serviceWorker.addEventListener('controllerchange', function () { if (reloading) return; reloading = true; location.reload(); });
  }

  /* ---------- Events ---------- */
  function bind() {
    var onSearch = debounce(function (v) { filters.q = v.trim(); refresh({ quiet: false }); }, 90);
    $('#search').addEventListener('input', function (e) { onSearch(e.target.value); });
    $('#search').addEventListener('keydown', function (e) { if (e.key === 'Escape' && e.target.value) { e.target.value = ''; filters.q = ''; refresh(); } });

    $('#f-priority').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; filters.priority = b.dataset.v; refresh(); });
    $('#f-status').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; filters.status = b.dataset.v; refresh(); });
    $('#f-layer').addEventListener('change', function (e) { filters.layer = e.target.value; refresh(); });
    $('#cat-list').addEventListener('click', function (e) { var b = e.target.closest('.cat-item'); if (!b) return; filters.cat = filters.cat === b.dataset.cat ? '' : b.dataset.cat; refresh(); if (sideO && stack.indexOf(sideO) > -1) closeOverlay(sideO, false); });
    function resetAll() { filters = { q: '', cat: '', priority: '', layer: '', status: 'All' }; refresh(); }
    $('#reset-btn').addEventListener('click', resetAll);
    $('#empty-reset').addEventListener('click', resetAll);
    $('#active-chips').addEventListener('click', function (e) {
      var b = e.target.closest('[data-clear]'); if (!b) return;
      var k = b.dataset.clear; filters[k] = k === 'status' ? 'All' : ''; refresh();
    });

    $('#rules').addEventListener('click', function (e) {
      var card = e.target.closest('.rule'); if (!card) return;
      var id = card.dataset.id;
      var a = e.target.closest('[data-act]');
      if (e.target.closest('.rule-id')) { e.preventDefault(); openRule(id); return; }
      if (!a) return;
      var act = a.dataset.act;
      if (act === 'open') openRule(id);
      else if (act === 'mark') toggleMark(id);
      else if (act === 'copy') copyRule(id);
    });
    $('#rules').addEventListener('change', function (e) {
      var cb = e.target.closest('[data-act="done"]'); if (!cb) return;
      toggleDone(e.target.closest('.rule').dataset.id, cb.checked);
    });

    $('#dr-close').addEventListener('click', function () { closeOverlay(drawerO); });
    $('#dr-prev').addEventListener('click', function () { stepRule(-1); });
    $('#dr-next').addEventListener('click', function () { stepRule(1); });
    document.addEventListener('keydown', function (e) {
      var tag = (e.target.tagName || '').toLowerCase();
      var typing = tag === 'input' && e.target.type !== 'checkbox' || tag === 'textarea' || tag === 'select';
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      var drawerOpen = stack[stack.length - 1] === drawerO;
      if (drawerOpen && !typing) {
        if (e.key === 'ArrowRight') { e.preventDefault(); stepRule(1); }
        else if (e.key === 'ArrowLeft') { e.preventDefault(); stepRule(-1); }
        else if (e.key === 'd' || e.key === 'D') { e.preventDefault(); toggleDone(currentId, !done[currentId]); }
        else if (e.key === 'b' || e.key === 'B') { e.preventDefault(); toggleMark(currentId); }
        else if (e.key === 'c' || e.key === 'C') { e.preventDefault(); copyRule(currentId); }
        return;
      }
      if (typing || stack.length) return;
      if (e.key === '/') { e.preventDefault(); $('#search').focus(); $('#search').select(); }
      else if (e.key === '?') { e.preventDefault(); showShortcuts(); }
    });

    $('#theme-btn').addEventListener('click', function () { var o = ['light', 'dark', 'system'], t = o[(o.indexOf(currentTheme()) + 1) % 3]; applyTheme(t); toast('Theme: ' + t); });
    $('#menu-theme').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) applyTheme(b.dataset.v); });

    $('#menu-btn').addEventListener('click', function () { openOverlay(menuO); });
    $('#menu-close').addEventListener('click', function () { closeOverlay(menuO); });
    $('#bb-more').addEventListener('click', function () { openOverlay(menuO); setTimeout(function () { var h = $$('.sheet-body h3')[1]; h && h.scrollIntoView({ block: 'start' }); }, 40); });
    $('#bb-progress').addEventListener('click', function () { openOverlay(menuO); setTimeout(function () { $('.sheet-body').scrollTop = 0; }, 40); });
    $('#bb-rules').addEventListener('click', function () { stack.slice().forEach(function (o) { closeOverlay(o, false); }); window.scrollTo({ top: 0, behavior: 'smooth' }); });
    $('#bb-filters').addEventListener('click', function () { stack.indexOf(sideO) > -1 ? closeOverlay(sideO) : openOverlay(sideO); });

    $('#exp-json').addEventListener('click', exportJSON);
    $('#exp-md').addEventListener('click', exportMD);
    $('#imp-btn').addEventListener('click', function () { $('#imp-file').click(); });
    $('#imp-file').addEventListener('change', function (e) { var f = e.target.files[0]; if (f) importJSON(f); e.target.value = ''; });
    $('#clear-btn').addEventListener('click', function () {
      if (!window.confirm('Reset all progress and bookmarks on this device? Export a backup first if unsure.')) return;
      done = Object.create(null); marks = Object.create(null); saveState(); refresh(); toast('Progress reset');
    });
    $('#kbd-help').addEventListener('click', showShortcuts);
    $('#ios-help').addEventListener('click', showIOS);
    $('#install-btn').addEventListener('click', doInstall);
    $('#menu-install').addEventListener('click', doInstall);
    $('#modal-ok').addEventListener('click', function () { closeOverlay(modalO); });
    $('#modal-scrim').addEventListener('click', function () { closeOverlay(modalO); });

    window.addEventListener('hashchange', handleHash);
    window.addEventListener('online', updateNet);
    window.addEventListener('offline', function () { updateNet(); toast('You are offline — the guide still works'); });
  }

  /* ---------- Init ---------- */
  function init() {
    if (!RULES.length) { $('#rules').innerHTML = '<p class="muted">Guide data failed to load.</p>'; return; }
    drawerO = mkOverlay('#drawer', '#drawer-scrim', { onHide: onDrawerClosed });
    menuO = mkOverlay('#menu', '#menu-scrim');
    modalO = mkOverlay('#modal', '#modal-scrim');
    sideO = mkOverlay('#sidebar', '#sidebar-scrim', { sidebar: true });
    $('#app-version').textContent = 'Guide v' + VERSION + ' · ' + RULES.length + ' rules · stored locally on this device';
    loadState(); readUrlFilters(); buildSidebar();
    applyTheme(currentTheme()); updateNet(); bind();
    refresh({ quiet: true });
    if (isIOS && !isStandalone && !sGet('aag.iosHint')) {
      sSet('aag.iosHint', '1');
      setTimeout(function () { toast('Install on iPhone: Share → Add to Home Screen', { ms: 6000, actions: [{ label: 'How', fn: showIOS }] }); }, 2500);
    }
    handleHash();
    registerSW();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
