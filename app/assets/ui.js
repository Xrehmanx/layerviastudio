/* Layervia portal: shared UI helpers (escaping, formatting, theme, header, footer). */
(function () {
  window.LV = window.LV || {};
  var LV = window.LV;

  LV.qs = function (s, c) { return (c || document).querySelector(s); };
  LV.qsa = function (s, c) { return [].slice.call((c || document).querySelectorAll(s)); };
  LV.esc = function (t) {
    return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  LV.e = LV.esc;

  LV.money = function (amount, currency) {
    var n = Number(amount) || 0;
    var s = n.toLocaleString('en-US', { minimumFractionDigits: Math.round(n * 100) % 100 === 0 ? 0 : 2, maximumFractionDigits: 2 });
    return currency === 'USD' ? '$' + s : 'Rs ' + s;
  };
  LV.date = function (v) {
    if (!v) return '—';
    var d = new Date(typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v + 'T00:00:00' : v);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  };
  LV.dateTime = function (v) {
    if (!v) return '—';
    var d = new Date(v);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  };
  LV.size = function (bytes) {
    var n = Number(bytes) || 0;
    if (n >= 1048576) return (n / 1048576).toFixed(2) + ' MB';
    if (n >= 1024) return Math.round(n / 1024) + ' KB';
    return n + ' B';
  };
  LV.initials = function (name) {
    var parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return 'L';
    return (parts[0][0] + (parts[1] ? parts[1][0] : '')).toUpperCase();
  };

  LV.PROJECT_STATUS = { brief: 'Brief', quoted: 'Quoted', design: 'Design', build: 'Build', review: 'Review', launched: 'Launched', cancelled: 'Cancelled' };
  LV.PROJECT_STEPS = ['brief', 'quoted', 'design', 'build', 'review', 'launched'];
  LV.MILESTONE_STATUS = { pending: 'Pending', in_progress: 'In progress', done: 'Done' };
  LV.INVOICE_STATUS = { unpaid: 'Unpaid', proof_submitted: 'Under review', paid: 'Paid', rejected: 'Needs attention' };
  LV.LEAD_STATUS = { new: 'New', contacted: 'Contacted', quoted: 'Quoted', won: 'Won', lost: 'Lost' };
  LV.ROLE = { client: 'Client', admin: 'Admin' };
  LV.PAY_METHODS = ['JazzCash', 'Easypaisa', 'Bank transfer', 'Wise', 'Payoneer'];
  LV.SERVICES = [
    'Layervia Studio Web Works', 'Layervia Studio Commerce Works', 'Layervia Studio Design Works',
    'Layervia Studio Growth Lab', 'Layervia Studio Automation Labs', 'Layervia Studio Mobile Lab',
    'Brand + Web + Campaign bundle', 'Something else'
  ];
  LV.WA_URL = 'https://wa.me/923176226556';

  LV.badge = function (map, status) {
    return '<span class="badge b-' + LV.esc(status) + '">' + LV.esc(map[status] || status || '—') + '</span>';
  };
  LV.options = function (map, current) {
    return Object.keys(map).map(function (k) {
      return '<option value="' + LV.esc(k) + '"' + (k === current ? ' selected' : '') + '>' + LV.esc(map[k]) + '</option>';
    }).join('');
  };

  LV.safeNext = function (raw) {
    if (!raw) return '/app/';
    try {
      var v = String(raw);
      if (v.charAt(0) !== '/' || v.indexOf('//') === 0 || v.indexOf('\\') !== -1 || /[\r\n]/.test(v)) return '/app/';
      return v;
    } catch (e) { return '/app/'; }
  };
  LV.next = function () {
    try { return LV.safeNext(new URLSearchParams(location.search).get('next')); } catch (e) { return '/app/'; }
  };
  LV.qa = function (key) {
    try { return new URLSearchParams(location.search).get(key) || ''; } catch (e) { return ''; }
  };

  LV.alert = function (el, kind, html) {
    if (!el) return;
    el.className = 'alert show ' + kind;
    el.innerHTML = html;
  };
  LV.clearAlert = function (el) {
    if (!el) return;
    el.className = 'alert';
    el.innerHTML = '';
  };
  LV.setBusy = function (btn, busy, text) {
    if (!btn) return;
    if (busy) {
      if (!btn.dataset.original) btn.dataset.original = btn.innerHTML;
      btn.disabled = true;
      btn.setAttribute('aria-busy', 'true');
      btn.textContent = text || 'Please wait...';
    } else {
      btn.disabled = false;
      btn.removeAttribute('aria-busy');
      if (btn.dataset.original) btn.innerHTML = btn.dataset.original;
    }
  };
  LV.errText = function (err, fallback) {
    if (err) console.error(err);
    var msg = err && err.message ? String(err.message) : '';
    if (!msg || /failed to fetch|networkerror|load failed/i.test(msg)) return fallback || 'Could not reach the server. Check your connection and try again.';
    if (/jwt expired|invalid jwt|not authenticated/i.test(msg)) return 'Your session expired. Please log in again.';
    return msg;
  };
  LV.state = function (container, kind, html, retryLabel) {
    if (!container) return;
    var extra = kind === 'err' ? '<div class="p-mt-sm"><button class="btn small" type="button" data-retry>' + LV.esc(retryLabel || 'Try again') + '</button></div>' : '';
    container.innerHTML = '<div class="state ' + (kind === 'err' ? 'err' : '') + '">' + html + extra + '</div>';
  };
  LV.loading = function (container, text) {
    if (!container) return;
    container.innerHTML = '<div class="state"><span class="spinner" aria-hidden="true"></span>' + LV.esc(text || 'Loading...') + '</div>';
  };

  // ---------- theme ----------
  LV.applyTheme = function (theme) {
    document.documentElement.setAttribute('data-theme', theme === 'light' ? 'light' : 'dark');
    try { localStorage.setItem('lv_theme', theme === 'light' ? 'light' : 'dark'); } catch (e) {}
    LV.syncThemeButtons();
  };
  LV.syncThemeButtons = function () {
    var light = document.documentElement.getAttribute('data-theme') === 'light';
    LV.qsa('[data-theme-btn]').forEach(function (b) {
      b.textContent = light ? '\u263E Dark' : '\u2600 Light';
      b.setAttribute('aria-label', 'Switch to ' + (light ? 'dark' : 'light') + ' mode');
    });
  };
  LV.initTheme = function () {
    var th = null;
    try { th = localStorage.getItem('lv_theme'); } catch (e) {}
    if (th !== 'light' && th !== 'dark') th = (window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches) ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', th);
  };
  LV.bindTheme = function (root) {
    LV.qsa('[data-theme-btn]', root || document).forEach(function (b) {
      if (b.dataset.themeReady) return;
      b.dataset.themeReady = '1';
      b.addEventListener('click', function () {
        LV.applyTheme(document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light');
      });
    });
    LV.syncThemeButtons();
  };
  LV.initTheme();

  // ---------- header + footer ----------
  LV.mountHeader = function (opts) {
    opts = opts || {};
    var host = LV.qs('[data-portal-head]');
    if (!host) return;
    var active = opts.active || '';
    var profile = opts.profile || null;
    var links = '';
    if (!opts.minimal) {
      links += '<a href="/app/"' + (active === 'dashboard' || active === 'project' ? ' class="active"' : '') + '>Dashboard</a>';
      links += '<a href="/app/invoices/"' + (active === 'invoices' ? ' class="active"' : '') + '>Invoices</a>';
      links += '<a href="/app/profile/"' + (active === 'profile' ? ' class="active"' : '') + '>Profile</a>';
      if (profile && profile.role === 'admin') links += '<a href="/app/admin/"' + (active === 'admin' ? ' class="active"' : '') + '>Admin</a>';
      links += '<a href="/">Website</a>';
    }
    host.innerHTML =
      '<header class="p-head"><div class="p-wrap p-bar">' +
        '<a class="p-brand" href="' + (opts.minimal ? '/' : '/app/') + '">Layervia Studio <small>' + (opts.minimal ? 'Client portal' : 'Portal') + '</small></a>' +
        '<nav class="p-nav" aria-label="Portal">' + links +
          '<button class="tbtn" type="button" data-theme-btn>Light / Dark</button>' +
          (opts.minimal ? '' : '<button class="p-link" type="button" data-signout>Sign out</button>') +
        '</nav>' +
      '</div></header>';
    LV.bindTheme(host);
    LV.qsa('[data-signout]', host).forEach(function (b) {
      b.addEventListener('click', function () { LV.signOut(); });
    });
  };

  LV.mountFooter = function () {
    var host = LV.qs('[data-portal-foot]');
    if (!host) return;
    host.innerHTML =
      '<footer class="p-foot"><div class="p-wrap p-row">' +
        '<span>&copy; ' + new Date().getFullYear() + ' Layervia Studio. All rights reserved.</span>' +
        '<span><a href="/founder">CEO &amp; Founder</a><a href="/privacy">Privacy</a><a href="/terms/">Terms</a><a href="/contact">Contact</a></span>' +
      '</div></footer>';
  };
})();
