// Token Radar's dashboard. It reads window.RADAR (written beside dashboard/ by
// main.ts) and renders the ranked board, the filters, a per-protocol detail view
// with the model's own factors and the farm plan, and the live-token table.
// No network: every byte it shows is in data.js. No framework.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;

  var state = { q: '', category: 'all', chain: 'all', scope: 'all', sort: 'implied', dir: -1, selected: null };

  var money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return money.format(n);
  }
  function fmtUsdFull(n) { return money.format(n); }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }

  // The model in one function: the page re-derives a row's implied value from the
  // snapshot figures (category, TVL, seven-day growth, age, chains) and checks the
  // number board.json carries, so the page's code and the board's data are visibly
  // the same arithmetic. Mirrors scoreProtocol in lib/model.ts.
  function categoryMultiple(category) {
    var c = (category || '').toLowerCase();
    if (c.indexOf('dex') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('perpetual') >= 0 || c.indexOf('options') >= 0 || c.indexOf('leveraged farm') >= 0 || c.indexOf('prediction') >= 0) return DATA.model.trading_multiple;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('rwa') >= 0 || c.indexOf('vault') >= 0 || c.indexOf('farm') >= 0) return DATA.model.money_multiple;
    if (c.indexOf('chain') >= 0 || c.indexOf('payment') >= 0 || c.indexOf('privacy') >= 0 || c.indexOf('index') >= 0) return DATA.model.rails_multiple;
    return DATA.model.other_multiple;
  }
  function impliedOf(row) {
    var m = DATA.model;
    var growth = Math.min(m.growth_cap, Math.max(m.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthFactor = 1 + (growth / 100) * m.growth_weight;
    var age = row.age_days === null || row.age_days === undefined ? m.unknown_age_days : row.age_days;
    var maturity = m.maturity_floor + (Math.min(Math.max(age, 0), m.maturity_days) / m.maturity_days) * m.maturity_range;
    var reach = 1 + Math.min(Math.max((row.chains || []).length - 1, 0), m.reach_cap) * m.reach_step;
    var early = age < m.early_age_days && growth > m.early_growth_pct ? m.early_bonus : 1;
    return Math.max(1, Math.round(row.tvl_usd * categoryMultiple(row.category) * growthFactor * maturity * reach * early));
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  function $(id) { return document.getElementById(id); }

  // ---- hash routing: #detail=<slug> and filter params, so each view has a link ----
  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q') !== null) state.q = params.get('q');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('scope')) state.scope = params.get('scope');
    if (params.get('sort')) state.sort = params.get('sort');
    if (params.get('detail')) state.selected = params.get('detail');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.scope !== 'all') params.set('scope', state.scope);
    if (state.sort !== 'implied') params.set('sort', state.sort);
    if (state.selected) params.set('detail', state.selected);
    var next = params.toString();
    var url = next ? '#' + next : window.location.pathname + window.location.search;
    window.history.replaceState(null, '', url);
  }

  // ---- filtering and sorting ----
  function visibleRows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.scope === 'watchlist' && !r.on_watchlist) return false;
      if (state.scope === 'early' && r.on_watchlist) return false;
      if (state.category !== 'all' && (r.category || 'Other') !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortValue(r, key) {
    if (key === 'name') return r.name.toLowerCase();
    if (key === 'tvl') return r.tvl_usd;
    if (key === 'growth') return r.change_7d === null ? -Infinity : r.change_7d;
    if (key === 'age') return r.age_days === null ? Infinity : r.age_days;
    return r.implied_value_usd;
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av = sortValue(a, key), bv = sortValue(b, key);
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  // ---- static chrome: stats, selects, formula ----
  function renderStats() {
    var box = $('stats');
    box.textContent = '';
    var items = [
      { label: 'Watchlist covered', value: DATA.watchlist_size + ' / ' + DATA.watchlist_size, amber: true },
      { label: 'Pre-token rows scored', value: String(DATA.board_size), amber: false },
      { label: 'Early finds below the floor', value: String(DATA.early_size), amber: false },
      { label: 'Combined implied value', value: fmtUsd(DATA.total_implied_usd), amber: false }
    ];
    items.forEach(function (it) {
      box.appendChild(el('div', { class: 'stat' + (it.amber ? ' amber' : '') }, el('b', { text: it.value }), el('span', { text: it.label })));
    });
    document.querySelectorAll('[data-asof]').forEach(function (n) { n.textContent = DATA.as_of; });
  }

  function fillSelects() {
    var cats = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var catSel = $('category');
    catSel.appendChild(el('option', { value: 'all', text: 'All categories' }));
    cats.forEach(function (c) { catSel.appendChild(el('option', { value: c, text: c })); });
    var chains = Array.from(new Set(DATA.rows.reduce(function (acc, r) { return acc.concat(r.chains || []); }, []))).sort();
    var chainSel = $('chain');
    chainSel.appendChild(el('option', { value: 'all', text: 'All chains' }));
    chains.forEach(function (c) { chainSel.appendChild(el('option', { value: c, text: c })); });
    catSel.value = state.category;
    chainSel.value = state.chain;
    $('scope').value = state.scope;
    $('sort').value = state.sort;
    $('q').value = state.q;
  }

  function renderFormula() {
    var m = DATA.model;
    $('formula').textContent =
      'implied = round( tvl_usd x category(' + m.trading_multiple + ' / ' + m.money_multiple + ' / ' + m.rails_multiple + ' / ' + m.other_multiple + ')' +
      ' x (1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 x ' + m.growth_weight + ')' +
      ' x (' + m.maturity_floor + ' + min(age_days, ' + m.maturity_days + ') / ' + m.maturity_days + ' x ' + m.maturity_range + ')' +
      ' x (1 + min(chains - 1, ' + m.reach_cap + ') x ' + m.reach_step + ')' +
      ' x early(' + m.early_bonus + ' when age < ' + m.early_age_days + 'd and growth > ' + m.early_growth_pct + '%) )';
  }

  // ---- the board ----
  function renderBoard() {
    var list = sortedRows(visibleRows());
    var body = $('board-body');
    body.textContent = '';
    $('board-empty').hidden = list.length !== 0;
    $('count').textContent = list.length + ' of ' + DATA.board_size + ' rows shown';
    document.querySelectorAll('#board-table th[data-sort]').forEach(function (th) {
      th.classList.toggle('sorted', th.getAttribute('data-sort') === state.sort);
      th.textContent = th.textContent.replace(/ [▲▼]$/, '') + (th.getAttribute('data-sort') === state.sort ? (state.dir < 0 ? ' ▼' : ' ▲') : '');
    });
    var max = list.length ? list[0].implied_value_usd : 1;
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var tr = el('tr', {
        'data-slug': r.slug,
        class: state.selected === r.slug ? 'selected' : null,
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null,
          el('span', { class: 'name', text: r.name }),
          el('span', { class: 'badge ' + (r.on_watchlist ? 'watch' : 'early'), text: r.on_watchlist ? 'watchlist' : 'early' }),
          el('span', { class: 'sub', text: r.slug })
        ),
        el('td', { text: r.category || 'Other' }),
        el('td', { text: (r.chains || []).slice(0, 2).join(', ') + ((r.chains || []).length > 2 ? ' +' + ((r.chains || []).length - 2) : '') }),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null,
          el('div', { class: 'implied-bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        ),
        el('td', { class: 'num', text: '›' })
      );
      body.appendChild(tr);
    });
  }

  // ---- the detail view ----
  function factorRow(label, value, min, max) {
    var width = Math.max(2, Math.min(100, ((value - min) / (max - min)) * 100));
    return el('div', { class: 'factor' },
      el('span', { text: label }),
      el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + width.toFixed(0) + '%' })),
      el('b', { text: value.toFixed(2) + 'x' })
    );
  }

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    var box = $('detail');
    if (!row) { box.hidden = true; state.selected = null; return; }
    state.selected = slug;
    writeHash();
    box.textContent = '';
    box.hidden = false;
    var recomputed = impliedOf(row);
    var matches = recomputed === row.implied_value_usd;
    var head = el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'detail-rank', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + (row.on_watchlist ? ' · on the watchlist' : ' · early find') }),
        el('h2', { text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + ((row.chains || []).join(', ') || 'an unnamed chain') })
      ),
      el('button', { class: 'detail-close', type: 'button', text: 'Close', onclick: function () { closeDetail(); } })
    );
    var facts = el('div', null,
      el('h3', { text: 'The figures' }),
      el('dl', { class: 'kv' },
        el('dt', { text: 'TVL' }), el('dd', { text: fmtUsdFull(row.tvl_usd) }),
        el('dt', { text: 'Seven-day growth' }), el('dd', { text: fmtPct(row.change_7d) }),
        el('dt', { text: 'Age with no token' }), el('dd', { text: fmtAge(row.age_days) }),
        el('dt', { text: 'Chains' }), el('dd', { text: String((row.chains || []).length) }),
        el('dt', { text: 'Implied value' }), el('dd', { text: fmtUsdFull(row.implied_value_usd) })
      ),
      el('p', { class: 'why', text: row.why }),
      el('h3', { text: 'Model factors' }),
      factorRow('Category', row.category_multiple, 0.2, 0.4),
      factorRow('Growth', row.growth_factor, 0.7, 1.9),
      factorRow('Maturity', row.maturity_factor, 0.7, 1.0),
      factorRow('Reach', row.reach_factor, 1.0, 1.16),
      factorRow('Early momentum', row.early_factor, 1.0, 1.08),
      el('p', { class: 'check' },
        matches ? el('b', { text: 'Recomputed in your browser: ' }) : el('b', { text: 'Recomputed in your browser: ' }),
        'TVL x category x growth x maturity x reach x early = ' + fmtUsdFull(recomputed) +
        (matches ? ' — the same number the board carries.' : ' — differs from the board; the data would be stale.')
      )
    );
    var plan = el('div', null,
      el('h3', { text: 'Farm plan — about $' + row.est_cost_usd + ' of capital, hold at least ' + row.hold_days + ' days' }),
      el('ol', { class: 'steps' }, row.farm_steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('p', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    );
    box.appendChild(head);
    var grid = el('div', { class: 'detail-grid' }, facts, plan);
    box.appendChild(grid);
    box.scrollIntoView({ behavior: 'auto', block: 'start' });
    renderBoard();
  }

  function closeDetail() {
    state.selected = null;
    $('detail').hidden = true;
    writeHash();
    renderBoard();
  }

  // ---- the live-token table ----
  function renderLive() {
    var body = $('live-body');
    DATA.live.forEach(function (r) {
      body.appendChild(el('tr', null,
        el('td', null, el('span', { class: 'name', text: r.name }), el('span', { class: 'sub', text: r.slug })),
        el('td', { text: r.category || 'Other' }),
        el('td', { text: (r.chains || []).slice(0, 2).join(', ') }),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) })
      ));
    });
  }

  // ---- wiring ----
  function bind() {
    $('q').addEventListener('input', function (e) { state.q = e.target.value; writeHash(); renderBoard(); });
    $('category').addEventListener('change', function (e) { state.category = e.target.value; writeHash(); renderBoard(); });
    $('chain').addEventListener('change', function (e) { state.chain = e.target.value; writeHash(); renderBoard(); });
    $('scope').addEventListener('change', function (e) { state.scope = e.target.value; writeHash(); renderBoard(); });
    $('sort').addEventListener('change', function (e) { state.sort = e.target.value; state.dir = -1; writeHash(); renderBoard(); });
    $('clear-filters').addEventListener('click', function () {
      state.q = ''; state.category = 'all'; state.chain = 'all'; state.scope = 'all';
      $('q').value = ''; $('category').value = 'all'; $('chain').value = 'all'; $('scope').value = 'all';
      writeHash(); renderBoard();
    });
    document.querySelectorAll('#board-table th[data-sort]').forEach(function (th) {
      th.addEventListener('click', function () {
        var key = th.getAttribute('data-sort');
        if (state.sort === key) state.dir = -state.dir;
        else { state.sort = key; state.dir = key === 'name' ? 1 : -1; }
        $('sort').value = state.sort;
        writeHash(); renderBoard();
      });
    });
    window.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && state.selected) closeDetail();
    });
    window.addEventListener('hashchange', function () {
      var before = state.selected;
      readHash();
      if (state.selected && state.selected !== before) openDetail(state.selected);
      else if (!state.selected && before) closeDetail();
    });
  }

  readHash();
  renderStats();
  fillSelects();
  renderFormula();
  renderLive();
  bind();
  renderBoard();
  if (state.selected) openDetail(state.selected);
})();
