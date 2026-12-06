(function () {
  var section = document.getElementById('stats');
  if (!section) return;

  var yearEl = document.getElementById('stats-year');
  var tabsEl = document.getElementById('stats-tabs');
  var statusEl = document.getElementById('stats-status');
  var tableEl = document.getElementById('stats-table');
  var glossEl = document.getElementById('stats-glossary');

  var cache = {};
  var state = { year: '2026', group: null, model: null, sortCol: null, sortDir: 1 };

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /* Reads the CSV text, including quoted cells */
  function parseCSV(text) {
    text = text.replace(/^\uFEFF/, '');
    var rows = [], row = [], cell = '', q = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else { q = false; } }
        else { cell += c; }
      } else if (c === '"') { q = true; }
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else { cell += c; }
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }

  /* Row 1 = group names, row 2 = column names, then players, Totals, Glossary */
  function buildModel(rows) {
    var head = rows[1], starts = [];
    rows[0].forEach(function (v, i) { if (v) starts.push({ name: v, start: i }); });
    var groups = {}, order = [];
    starts.forEach(function (g, k) {
      groups[g.name] = { start: g.start, end: k + 1 < starts.length ? starts[k + 1].start : head.length };
      order.push(g.name);
    });
    var players = [], totals = null, gloss = [];
    for (var r = 2; r < rows.length; r++) {
      var row = rows[r];
      if (row[0] === 'Glossary') { gloss = row; break; }
      if (!row[0] && !row[1]) continue;
      if (row[0] === 'Totals') totals = row; else players.push(row);
    }
    return { head: head, groups: groups, order: order, players: players, totals: totals, gloss: gloss };
  }

  function num(v) {
    var n = parseFloat(String(v).replace('%', ''));
    return isNaN(n) ? -Infinity : n;
  }

  function cols(g) {
    var list = [0, 1, 2];
    for (var i = g.start; i < g.end; i++) list.push(i);
    return list;
  }

  function cellClass(i) { return i === 0 ? 'c-num' : i === 1 ? 'c-last' : i === 2 ? 'c-first' : ''; }

  function meaning(m, i) {
    var t = m.gloss[i] || '';
    var k = t.indexOf('=');
    return k > -1 ? t.slice(k + 1) : '';
  }

  function render() {
    var m = state.model, g = m.groups[state.group], list = cols(g);

    var players = m.players.slice();
    if (state.sortCol !== null) {
      var c = state.sortCol, d = state.sortDir, text = c === 1 || c === 2;
      players.sort(function (a, b) {
        var x = text ? String(a[c]).toLowerCase() : num(a[c]);
        var y = text ? String(b[c]).toLowerCase() : num(b[c]);
        return (x < y ? -1 : x > y ? 1 : 0) * d;
      });
    }

    var html = '<table class="stats-table"><thead><tr>';
    list.forEach(function (i) {
      var cls = cellClass(i);
      if (i === state.sortCol) cls += state.sortDir === 1 ? ' asc' : ' desc';
      html += '<th class="' + cls + '" data-col="' + i + '" title="' + esc(meaning(m, i)) + '">' + esc(m.head[i]) + '</th>';
    });
    html += '</tr></thead><tbody>';
    players.forEach(function (row) {
      html += '<tr>';
      list.forEach(function (i) { html += '<td class="' + cellClass(i) + '">' + esc(row[i] || '') + '</td>'; });
      html += '</tr>';
    });
    if (m.totals) {
      html += '<tr class="totals">';
      list.forEach(function (i) { html += '<td class="' + cellClass(i) + '">' + esc(m.totals[i] || '') + '</td>'; });
      html += '</tr>';
    }
    html += '</tbody></table>';
    tableEl.innerHTML = html;

    var dl = '';
    list.slice(3).forEach(function (i) {
      dl += '<dt>' + esc(m.head[i]) + '</dt><dd>' + esc(meaning(m, i)) + '</dd>';
    });
    glossEl.innerHTML = '<details><summary>What do these stats mean?</summary><dl>' + dl + '</dl></details>';
  }

  function renderTabs() {
    var m = state.model;
    tabsEl.innerHTML = m.order.map(function (name) {
      return '<button type="button" role="tab" data-group="' + esc(name) + '" aria-selected="' + (name === state.group) + '">' + esc(name) + '</button>';
    }).join('');
  }

  function showEmpty(year) {
    state.model = null;
    tabsEl.innerHTML = '';
    tableEl.innerHTML = '';
    glossEl.innerHTML = '';
    statusEl.textContent = year + ' stats will be posted here once the season is underway.';
  }

  function show(model) {
    state.model = model;
    if (!model.groups[state.group]) state.group = model.order[0];
    state.sortCol = null;
    statusEl.textContent = '';
    renderTabs();
    render();
  }

  function load(year) {
    state.year = year;
    yearEl.textContent = year;
    if (year in cache) { cache[year] ? show(cache[year]) : showEmpty(year); return; }
    statusEl.textContent = 'Loading ' + year + ' stats...';
    fetch('stats-' + year + '.csv')
      .then(function (r) { if (!r.ok) throw new Error('missing'); return r.text(); })
      .then(function (t) { cache[year] = buildModel(parseCSV(t)); if (state.year === year) show(cache[year]); })
      .catch(function () { cache[year] = null; if (state.year === year) showEmpty(year); });
  }

  /* Click a tab: Batting / Pitching / Fielding */
  tabsEl.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-group]');
    if (!b) return;
    state.group = b.getAttribute('data-group');
    state.sortCol = null;
    renderTabs();
    render();
  });

  /* Click a column heading to sort */
  tableEl.addEventListener('click', function (e) {
    var th = e.target.closest('th[data-col]');
    if (!th) return;
    var c = parseInt(th.getAttribute('data-col'), 10);
    var text = c === 1 || c === 2;
    if (state.sortCol === c) { state.sortDir = -state.sortDir; }
    else { state.sortCol = c; state.sortDir = text ? 1 : -1; }
    render();
  });

  /* Menu: pick a year (also opens on tap for phones) */
  var menu = document.querySelector('.has-menu');
  Array.prototype.forEach.call(document.querySelectorAll('[data-year]'), function (a) {
    a.addEventListener('click', function () {
      load(a.getAttribute('data-year'));
      if (menu) menu.classList.remove('open');
    });
  });
  var parent = document.querySelector('.menu-parent');
  if (parent && menu) {
    parent.addEventListener('click', function () { menu.classList.toggle('open'); });
    document.addEventListener('click', function (e) { if (!menu.contains(e.target)) menu.classList.remove('open'); });
  }

  load('2026');
})();
