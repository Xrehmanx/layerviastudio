(function () {
  var root = LV.qs('#adminRoot');
  LV.mountFooter();
  LV.mountHeader({ minimal: true });

  var sb, user, profile, cfg;
  var cache = { clients: null };
  var currentTab = 'leads';
  var pendingAlert = null;
  var TABS = [['leads', 'Leads'], ['clients', 'Clients'], ['projects', 'Projects'], ['invoices', 'Invoices'], ['payments', 'Payments'], ['settings', 'Settings']];
  var esc = LV.esc;

  // ---------- boot ----------
  (async function () {
    sb = await LV.getClient();
    if (!sb) { LV.notConfigured(root); return; }
    var ctx;
    try {
      ctx = await LV.requireAuth();
    } catch (err) {
      LV.state(root, 'err', 'Could not load your account. ' + esc(LV.errText(err)));
      return;
    }
    if (!ctx) return;
    sb = ctx.sb; user = ctx.user; profile = ctx.profile; cfg = LV.cfg();
    LV.mountHeader({ active: 'admin', profile: profile });

    if (profile.role !== 'admin') {
      root.innerHTML = '<h1 class="p-title">Admin</h1><div class="state err"><strong>Admins only.</strong><br>Your account does not have admin access.' +
        '<div class="p-mt-sm"><a class="btn small" href="/app/">Back to dashboard</a></div></div>';
      return;
    }
    try {
      await checkGate();
    } catch (err) {
      LV.state(root, 'err', 'Could not check two-factor status. ' + esc(LV.errText(err)));
    }
  })();

  // ---------- two-factor gate (TOTP, checked by the admin function) ----------
  async function checkGate() {
    var st = await api('mfa.status');
    if (st.active) { showConsole(); return; }
    if (st.enrolled) renderChallenge();
    else renderEnroll();
  }

  function renderChallenge() {
    root.innerHTML =
      '<div class="auth-wrap" style="margin:0"><div class="p-card">' +
        '<div class="eyebrow" style="color:var(--ac);font-size:.74rem;letter-spacing:.16em;text-transform:uppercase;font-weight:700">Admin</div>' +
        '<h2>Two-factor check</h2>' +
        '<p class="p-muted">Admin actions need the 6-digit code from your authenticator app.</p>' +
        '<div id="mfaAlert" class="alert" role="status" aria-live="polite"></div>' +
        '<form id="mfaForm" novalidate><div class="p-stack">' +
          '<div class="field"><label for="mfaCode">6-digit code</label><input id="mfaCode" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="123456" required></div>' +
          '<button class="btn" type="submit" id="mfaBtn">Verify and open admin</button>' +
        '</div></form>' +
        '<p class="p-small p-mt-sm"><a href="/app/">Back to dashboard</a></p>' +
      '</div></div>';
    LV.qs('#mfaForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var code = LV.qs('#mfaCode').value.replace(/\D/g, '');
      var alertEl = LV.qs('#mfaAlert');
      if (code.length !== 6) { LV.alert(alertEl, 'err', 'Please enter the 6-digit code.'); return; }
      verifyCode(code, alertEl, LV.qs('#mfaBtn'));
    });
  }

  async function verifyCode(code, alertEl, btn) {
    LV.clearAlert(alertEl);
    LV.setBusy(btn, true, 'Checking...');
    try {
      await api('mfa.verify', { code: code });
      location.reload();
    } catch (err) {
      LV.setBusy(btn, false);
      var raw = String((err && err.message) || '');
      LV.alert(alertEl, 'err', esc(/not correct|invalid|incorrect|digit/i.test(raw) ? 'That code is not correct. Check your authenticator app and try again.' : LV.errText(err, 'Could not verify the code. Please try again.')));
    }
  }

  function renderEnroll() {
    root.innerHTML =
      '<div class="auth-wrap" style="margin:0"><div class="p-card">' +
        '<div class="eyebrow" style="color:var(--ac);font-size:.74rem;letter-spacing:.16em;text-transform:uppercase;font-weight:700">Admin</div>' +
        '<h2>Set up two-factor</h2>' +
        '<p class="p-muted">Admin accounts must use an authenticator app (TOTP). The portal and the database both require it.</p>' +
        '<div id="mfaAlert" class="alert" role="status" aria-live="polite"></div>' +
        '<div id="enrollBox"><button class="btn" type="button" id="startEnroll">Set up authenticator app</button></div>' +
        '<p class="p-small p-mt-sm"><a href="/app/">Back to dashboard</a></p>' +
      '</div></div>';

    LV.qs('#startEnroll').addEventListener('click', async function () {
      var alertEl = LV.qs('#mfaAlert');
      LV.clearAlert(alertEl);
      var btn = LV.qs('#startEnroll');
      LV.setBusy(btn, true, 'Preparing...');
      try {
        var res = await api('mfa.enroll');
        LV.qs('#enrollBox').innerHTML =
          '<p style="margin:0 0 8px">1. Scan this QR code with your authenticator app (Google Authenticator, Authy, 1Password...).</p>' +
          '<div class="qr"><img src="' + esc(res.qr) + '" alt="QR code to add Layervia admin to your authenticator app"></div>' +
          '<p class="p-small" style="margin:12px 0 0">Or enter this secret key in the app:</p>' +
          '<code class="secret">' + esc(res.secret) + '</code>' +
          '<p style="margin:14px 0 8px">2. Enter the 6-digit code from the app:</p>' +
          '<form id="enrollForm" novalidate><div class="p-stack">' +
            '<div class="field"><label for="enrollCode">6-digit code</label><input id="enrollCode" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="123456" required></div>' +
            '<button class="btn" type="submit" id="enrollBtn">Verify and enable</button>' +
          '</div></form>';
        LV.qs('#enrollForm').addEventListener('submit', function (e) {
          e.preventDefault();
          var code = LV.qs('#enrollCode').value.replace(/\D/g, '');
          if (code.length !== 6) { LV.alert(alertEl, 'err', 'Please enter the 6-digit code.'); return; }
          verifyCode(code, alertEl, LV.qs('#enrollBtn'));
        });
      } catch (err) {
        LV.setBusy(btn, false);
        LV.alert(alertEl, 'err', esc(LV.errText(err, 'Could not start authenticator setup. Please try again.')));
      }
    });
  }

  // ---------- admin API + common helpers ----------
  async function api(action, payload) {
    try {
      return await LV.callFunction('adminApi', { json: { action: action, payload: payload || {} } });
    } catch (err) {
      if (err && err.status === 401) location.replace('/app/login/?next=' + encodeURIComponent('/app/admin/'));
      if (err && err.code === 'mfa_required') location.reload();
      throw err;
    }
  }

  function adminAlertEl() { return LV.qs('#adminAlert'); }
  function tabBody() { return LV.qs('#tabBody'); }
  function success(msg) { pendingAlert = { kind: 'ok', html: esc(msg) }; }
  function fail(err) { LV.alert(adminAlertEl(), 'err', esc(LV.errText(err, 'The action failed. Please try again.'))); }

  function showConsole() {
    root.innerHTML =
      '<div class="p-row"><div><h1 class="p-title">Admin console</h1>' +
      '<p class="p-sub">Leads, clients, projects, invoices, payments and settings.</p></div>' +
      '<button class="btn ghost small" type="button" id="refreshBtn">Refresh</button></div>' +
      '<div id="adminAlert" class="alert" role="status" aria-live="polite"></div>' +
      '<div class="tabs" role="tablist">' + TABS.map(function (t) {
        return '<button type="button" role="tab" data-tab="' + t[0] + '"' + (t[0] === currentTab ? ' class="active"' : '') + '>' + t[1] + '</button>';
      }).join('') + '</div>' +
      '<div id="tabBody"></div>';
    LV.qsa('.tabs button', root).forEach(function (b) {
      b.addEventListener('click', function () { switchTab(b.getAttribute('data-tab')); });
    });
    LV.qs('#refreshBtn').addEventListener('click', function () { cache.clients = null; switchTab(currentTab, true); });
    switchTab(currentTab);
  }

  async function switchTab(key, force) {
    currentTab = key;
    LV.qsa('.tabs button', root).forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-tab') === key); });
    LV.clearAlert(adminAlertEl());
    var body = tabBody();
    if (!body) return;
    var fn = { leads: renderLeads, clients: renderClients, projects: renderProjects, invoices: renderInvoices, payments: renderPayments, settings: renderSettings }[key];
    if (!fn) return;
    try {
      await fn(body, force);
    } catch (err) {
      renderTabError(body, err, function () { switchTab(key, true); });
    }
    if (pendingAlert) {
      LV.alert(adminAlertEl(), pendingAlert.kind, pendingAlert.html);
      pendingAlert = null;
      if (adminAlertEl().scrollIntoView) adminAlertEl().scrollIntoView({ block: 'center' });
    }
  }

  function renderTabError(body, err, retry) {
    LV.state(body, 'err', '<strong>Could not load this section.</strong><br>' + esc(LV.errText(err)));
    var r = LV.qs('[data-retry]', body);
    if (r) r.addEventListener('click', retry);
  }

  async function getClients(force) {
    if (cache.clients && !force) return cache.clients;
    var res = await api('clients.list');
    cache.clients = res.clients || [];
    return cache.clients;
  }
  function clientMap(clients) {
    var map = {};
    clients.forEach(function (c) { map[c.id] = c; });
    return map;
  }
  function clientLabel(c) {
    if (!c) return 'Unknown client';
    return (c.full_name || 'Client') + (c.business_name ? ' (' + c.business_name + ')' : '') + (c.email ? ' - ' + c.email : '');
  }
  function clientOptions(clients, selected, placeholder) {
    return '<option value="">' + esc(placeholder || 'Choose a client...') + '</option>' + clients.map(function (c) {
      return '<option value="' + esc(c.id) + '"' + (c.id === selected ? ' selected' : '') + '>' + esc(clientLabel(c)) + '</option>';
    }).join('');
  }
  async function signedUrls(bucket, paths) {
    var map = {};
    var list = (paths || []).filter(Boolean);
    if (!list.length) return map;
    try {
      map = await LV.storage.sign(bucket, list);
    } catch (e) { /* view buttons fall back to click */ }
    return map;
  }

  // ---------- leads ----------
  async function renderLeads(body) {
    LV.loading(body, 'Loading leads...');
    var results = await Promise.all([
      sb.from('leads').select('*').order('created_at', { ascending: false }).limit(300),
      getClients(false)
    ]);
    if (results[0].error) throw results[0].error;
    var leads = results[0].data || [];
    var clients = results[1];

    if (!leads.length) {
      body.innerHTML = '<div class="state"><strong>No leads yet.</strong><br>Quote requests from the contact form appear here.</div>';
      return;
    }

    var html = '<p class="p-small">' + leads.length + ' lead' + (leads.length === 1 ? '' : 's') + '. New requests also arrive by email when email is configured.</p><div class="p-stack">';
    leads.forEach(function (lead) {
      var serviceOptions = LV.SERVICES.map(function (s) {
        return '<option value="' + esc(s) + '"' + (s === lead.service ? ' selected' : '') + '>' + esc(s) + '</option>';
      }).join('');
      var currency = /usd|international/i.test(lead.market || '') ? 'USD' : 'PKR';
      var title = ((lead.service || 'Project') + ' - ' + (lead.name || 'Client')).slice(0, 160);
      var preselectedClient = lead.user_id || '';
      html += '<div class="p-item">' +
        '<div class="p-row"><div><strong>' + esc(lead.name) + '</strong> <span class="p-small">&middot; ' + esc(LV.dateTime(lead.created_at)) + '</span>' +
          '<br><span class="p-small"><a href="mailto:' + esc(lead.email) + '">' + esc(lead.email) + '</a>' + (lead.phone ? ' &middot; ' + esc(lead.phone) : '') +
          (lead.service ? ' &middot; ' + esc(lead.service) : '') + (lead.market ? ' &middot; ' + esc(lead.market) : '') + '</span></div>' +
          LV.badge(LV.LEAD_STATUS, lead.status) + '</div>' +
        (lead.message ? '<p style="white-space:pre-wrap;margin:10px 0 0">' + esc(lead.message) + '</p>' : '') +
        '<div class="p-actions p-mt-sm">' +
          '<label class="lv-label" for="lead-status-' + esc(lead.id) + '">Status</label>' +
          '<select class="inline" id="lead-status-' + esc(lead.id) + '" data-lead-status="' + esc(lead.id) + '">' + LV.options(LV.LEAD_STATUS, lead.status) + '</select>' +
          '<button class="btn small ghost" type="button" data-convert-toggle="' + esc(lead.id) + '">Convert to project</button>' +
          (lead.user_id ? '<span class="p-small">Linked to a client account</span>' : '<span class="p-small">No linked account yet</span>') +
        '</div>' +
        '<div id="convert-' + esc(lead.id) + '" hidden class="p-mt-sm">' +
          '<form class="p-item convert-form" data-lead-id="' + esc(lead.id) + '" novalidate>' +
            '<h3 style="font-size:.98rem;margin:0 0 10px">Convert to project</h3>' +
            '<div class="form-grid">' +
              '<div class="field"><label>Client (registered account)</label><select name="client_id">' + clientOptions(clients, preselectedClient) + '</select></div>' +
              '<div class="field"><label>Project title</label><input name="title" maxlength="160" value="' + esc(title) + '"></div>' +
              '<div class="field"><label>Service</label><select name="service">' + serviceOptions + '</select></div>' +
              '<div class="field"><label>Price</label><input name="price" type="number" min="0" step="0.01" value="0"></div>' +
              '<div class="field"><label>Currency</label><select name="currency">' + LV.options({ PKR: 'PKR', USD: 'USD' }, currency) + '</select></div>' +
              '<div class="field"><label>Due date (optional)</label><input name="due_date" type="date"></div>' +
            '</div>' +
            '<div id="convertAlert-' + esc(lead.id) + '" class="alert" role="status" aria-live="polite"></div>' +
            '<div class="p-actions p-mt-sm"><button class="btn small" type="submit">Create project</button></div>' +
            '<p class="p-small" style="margin:8px 0 0">The client needs an account first. Ask them to sign up at /app/signup/ if they are not in the list.</p>' +
          '</form>' +
        '</div>' +
      '</div>';
    });
    html += '</div>';
    body.innerHTML = html;

    LV.qsa('[data-lead-status]', body).forEach(function (sel) {
      sel.addEventListener('change', async function () {
        var id = sel.getAttribute('data-lead-status');
        var status = sel.value;
        sel.disabled = true;
        try {
          await api('lead.update_status', { id: id, status: status });
          success('Lead status updated.');
          await switchTab('leads', true);
        } catch (err) {
          sel.disabled = false;
          fail(err);
        }
      });
    });

    LV.qsa('[data-convert-toggle]', body).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var box = LV.qs('#convert-' + btn.getAttribute('data-convert-toggle'));
        if (box) { box.hidden = !box.hidden; if (!box.hidden && box.scrollIntoView) box.scrollIntoView({ block: 'nearest' }); }
      });
    });

    LV.qsa('.convert-form', body).forEach(function (form) {
      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        var leadId = form.getAttribute('data-lead-id');
        var alertEl = LV.qs('#convertAlert-' + leadId);
        LV.clearAlert(alertEl);
        var f = function (name) { return form.querySelector('[name=' + name + ']'); };
        var clientId = f('client_id').value;
        var title = f('title').value.trim();
        if (!clientId) { LV.alert(alertEl, 'err', 'Choose the registered client for this project.'); return; }
        if (title.length < 2) { LV.alert(alertEl, 'err', 'Please enter a project title.'); return; }
        var btn = form.querySelector('button[type=submit]');
        LV.setBusy(btn, true, 'Creating...');
        try {
          await api('lead.convert', {
            lead_id: leadId,
            client_id: clientId,
            title: title,
            service: f('service').value,
            price: f('price').value,
            currency: f('currency').value,
            due_date: f('due_date').value
          });
          success('Project created. The lead is marked as won and the client was emailed.');
          await switchTab('leads', true);
        } catch (err) {
          LV.setBusy(btn, false);
          LV.alert(alertEl, 'err', esc(LV.errText(err, 'Could not create the project. Please try again.')));
        }
      });
    });
  }

  // ---------- clients ----------
  async function renderClients(body, force) {
    LV.loading(body, 'Loading clients...');
    var clients = await getClients(force);
    if (!clients.length) {
      body.innerHTML = '<div class="state"><strong>No clients yet.</strong><br>Clients create their own account on the signup page.</div>';
      return;
    }
    var rows = clients.map(function (c) {
      return '<tr>' +
        '<td><strong>' + esc(c.full_name || '—') + '</strong></td>' +
        '<td>' + esc(c.business_name || '—') + '</td>' +
        '<td>' + (c.email ? '<a href="mailto:' + esc(c.email) + '">' + esc(c.email) + '</a>' : '—') + '</td>' +
        '<td>' + esc(c.phone || '—') + '</td>' +
        '<td>' + esc(c.country || '—') + '</td>' +
        '<td><span class="badge b-role' + (c.role === 'admin' ? ' b-paid' : '') + '">' + esc(LV.ROLE[c.role] || c.role) + '</span></td>' +
        '<td>' + esc(LV.date(c.created_at)) + '</td>' +
      '</tr>';
    }).join('');
    body.innerHTML =
      '<div class="p-card"><div class="p-row"><h2 style="margin:0">Clients</h2><span class="p-small">' + clients.length + ' account' + (clients.length === 1 ? '' : 's') + '</span></div>' +
      '<div class="p-table-wrap p-mt-sm"><table class="p-table"><thead><tr><th>Name</th><th>Business</th><th>Email</th><th>Phone</th><th>Country</th><th>Role</th><th>Joined</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="p-small p-mt-sm">Clients sign up at /app/signup/. To make an account an admin, run <code>node scripts/apply-neon-sql.mjs --admin you@example.com</code> (or <code>neon/admin.sql</code> in the Neon SQL editor).</p></div>';
  }

  // ---------- projects ----------
  async function renderProjects(body) {
    LV.loading(body, 'Loading projects...');
    var results = await Promise.all([
      sb.from('projects').select('id, client_id, title, service, status, price, currency, due_date, created_at, milestones(id, title, status, due_date, created_at)').order('created_at', { ascending: false }),
      getClients(false)
    ]);
    if (results[0].error) throw results[0].error;
    var projects = results[0].data || [];
    var clients = results[1];
    var cmap = clientMap(clients);

    var html = '<div class="p-card"><h2>New project</h2>' +
      '<form id="newProjectForm" novalidate><div class="form-grid">' +
        '<div class="field"><label for="npClient">Client</label><select id="npClient" name="client_id">' + clientOptions(clients, '') + '</select></div>' +
        '<div class="field"><label for="npTitle">Title</label><input id="npTitle" name="title" maxlength="160" placeholder="e.g. Business Website"></div>' +
        '<div class="field"><label for="npService">Service</label><select id="npService" name="service">' + LV.SERVICES.map(function (s) { return '<option value="' + esc(s) + '">' + esc(s) + '</option>'; }).join('') + '</select></div>' +
        '<div class="field"><label for="npStatus">Status</label><select id="npStatus" name="status">' + LV.options(LV.PROJECT_STATUS, 'brief') + '</select></div>' +
        '<div class="field"><label for="npPrice">Price</label><input id="npPrice" name="price" type="number" min="0" step="0.01" value="0"></div>' +
        '<div class="field"><label for="npCurrency">Currency</label><select id="npCurrency" name="currency">' + LV.options({ PKR: 'PKR', USD: 'USD' }, 'PKR') + '</select></div>' +
        '<div class="field"><label for="npDue">Due date (optional)</label><input id="npDue" name="due_date" type="date"></div>' +
        '<div class="field"><button class="btn small" type="submit">Create project</button></div>' +
      '</div></form></div>';

    html += '<h2 class="p-mt" style="font-size:1.3rem">All projects</h2>';
    if (!projects.length) {
      html += '<div class="state"><strong>No projects yet.</strong><br>Create one above or convert a lead.</div>';
      body.innerHTML = html;
    } else {
      html += '<div class="p-stack">' + projects.map(function (p) {
        var c = cmap[p.client_id];
        var ms = (p.milestones || []).slice().sort(function (a, b) { return String(a.due_date || '9999').localeCompare(String(b.due_date || '9999')); });
        return '<div class="p-card">' +
          '<div class="p-row"><div><h3 style="margin-bottom:2px">' + esc(p.title) + '</h3>' +
            '<div class="p-small">' + esc(clientLabel(c)) + (p.service ? ' &middot; ' + esc(p.service) : '') + (p.due_date ? ' &middot; Due ' + esc(LV.date(p.due_date)) : '') + ' &middot; ' + (Number(p.price) ? esc(LV.money(p.price, p.currency)) : 'No price yet') + '</div></div>' +
            '<div class="p-actions">' + LV.badge(LV.PROJECT_STATUS, p.status) + '<a class="btn small" href="/app/project/?id=' + encodeURIComponent(p.id) + '">Open &amp; reply</a></div></div>' +
          '<div class="p-actions p-mt-sm">' +
            '<label class="lv-label" for="ps-' + esc(p.id) + '">Status</label>' +
            '<select class="inline" id="ps-' + esc(p.id) + '" data-project-status="' + esc(p.id) + '">' + LV.options(LV.PROJECT_STATUS, p.status) + '</select>' +
            '<button class="btn small ghost" type="button" data-project-edit-toggle="' + esc(p.id) + '">Edit price / due date</button>' +
          '</div>' +
          '<div id="pedit-' + esc(p.id) + '" hidden class="p-mt-sm">' +
            '<form class="edit-project-form p-item" data-project-id="' + esc(p.id) + '" novalidate><div class="form-grid">' +
              '<div class="field"><label>Price</label><input name="price" type="number" min="0" step="0.01" value="' + esc(Number(p.price)) + '"></div>' +
              '<div class="field"><label>Currency</label><select name="currency">' + LV.options({ PKR: 'PKR', USD: 'USD' }, p.currency) + '</select></div>' +
              '<div class="field"><label>Due date</label><input name="due_date" type="date" value="' + esc(p.due_date || '') + '"></div>' +
              '<div class="field"><button class="btn small" type="submit">Save changes</button></div>' +
            '</div></form>' +
          '</div>' +
          '<div class="p-mt-sm"><strong class="p-small">Milestones</strong>' +
            (ms.length ? ms.map(function (m) {
              return '<div class="p-row" style="padding:8px 0;border-bottom:1px solid var(--line)"><span>' + esc(m.title) + (m.due_date ? ' <span class="p-small">&middot; ' + esc(LV.date(m.due_date)) + '</span>' : '') + '</span>' +
                '<select class="inline" data-ms-status="' + esc(m.id) + '" aria-label="Milestone status">' + LV.options(LV.MILESTONE_STATUS, m.status) + '</select></div>';
            }).join('') : '<p class="p-small">No milestones yet.</p>') +
            '<form class="add-ms-form p-actions p-mt-sm" data-project-id="' + esc(p.id) + '" novalidate>' +
              '<input name="title" maxlength="160" placeholder="New milestone title" aria-label="New milestone title" style="flex:1;min-width:170px;padding:8px 10px;border:1px solid var(--line);border-radius:8px;background:var(--s1);color:var(--tx);font:inherit;font-size:.84rem">' +
              '<input name="due_date" type="date" aria-label="Milestone due date" style="padding:7px 10px;border:1px solid var(--line);border-radius:8px;background:var(--s1);color:var(--tx);font:inherit;font-size:.84rem">' +
              '<button class="btn small" type="submit">Add milestone</button>' +
            '</form>' +
          '</div>' +
        '</div>';
      }).join('') + '</div>';
      body.innerHTML = html;
    }

    // create project
    LV.qs('#newProjectForm').addEventListener('submit', async function (e) {
      e.preventDefault();
      var btn = this.querySelector('button[type=submit]');
      var val = function (id) { return LV.qs('#' + id).value; };
      if (!val('npClient')) { LV.alert(adminAlertEl(), 'err', 'Choose a client for the new project.'); return; }
      if (val('npTitle').trim().length < 2) { LV.alert(adminAlertEl(), 'err', 'Enter a project title.'); return; }
      LV.setBusy(btn, true, 'Creating...');
      try {
        await api('project.create', {
          client_id: val('npClient'), title: val('npTitle').trim(), service: val('npService'),
          status: val('npStatus'), price: val('npPrice'), currency: val('npCurrency'), due_date: val('npDue')
        });
        success('Project created. The client was emailed.');
        await switchTab('projects', true);
      } catch (err) {
        LV.setBusy(btn, false);
        fail(err);
      }
    });

    LV.qsa('[data-project-status]', body).forEach(function (sel) {
      sel.addEventListener('change', async function () {
        sel.disabled = true;
        try {
          await api('project.update', { id: sel.getAttribute('data-project-status'), status: sel.value });
          success('Project status updated. The client was emailed the change.');
          await switchTab('projects', true);
        } catch (err) { sel.disabled = false; fail(err); }
      });
    });

    LV.qsa('[data-project-edit-toggle]', body).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var box = LV.qs('#pedit-' + btn.getAttribute('data-project-edit-toggle'));
        if (box) box.hidden = !box.hidden;
      });
    });

    LV.qsa('.edit-project-form', body).forEach(function (form) {
      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        var btn = form.querySelector('button[type=submit]');
        var f = function (n) { return form.querySelector('[name=' + n + ']').value; };
        LV.setBusy(btn, true, 'Saving...');
        try {
          await api('project.update', { id: form.getAttribute('data-project-id'), price: f('price'), currency: f('currency'), due_date: f('due_date') });
          success('Project details saved.');
          await switchTab('projects', true);
        } catch (err) { LV.setBusy(btn, false); fail(err); }
      });
    });

    LV.qsa('[data-ms-status]', body).forEach(function (sel) {
      sel.addEventListener('change', async function () {
        sel.disabled = true;
        try {
          await api('milestone.update', { id: sel.getAttribute('data-ms-status'), status: sel.value });
          success('Milestone updated.');
          await switchTab('projects', true);
        } catch (err) { sel.disabled = false; fail(err); }
      });
    });

    LV.qsa('.add-ms-form', body).forEach(function (form) {
      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        var title = form.querySelector('[name=title]').value.trim();
        if (title.length < 2) { LV.alert(adminAlertEl(), 'err', 'Enter a milestone title.'); return; }
        var btn = form.querySelector('button[type=submit]');
        LV.setBusy(btn, true, 'Adding...');
        try {
          await api('milestone.create', { project_id: form.getAttribute('data-project-id'), title: title, due_date: form.querySelector('[name=due_date]').value });
          success('Milestone added.');
          await switchTab('projects', true);
        } catch (err) { LV.setBusy(btn, false); fail(err); }
      });
    });
  }

  // ---------- shared invoice / proof actions ----------
  async function markPaid(invoiceId, number) {
    if (!window.confirm('Mark invoice ' + number + ' as paid?')) return;
    try {
      await api('invoice.mark_paid', { invoice_id: invoiceId });
      success('Invoice ' + number + ' marked as paid. The client was emailed.');
      await switchTab(currentTab, true);
    } catch (err) { fail(err); }
  }
  async function rejectProof(invoiceId, number, reason) {
    if (!window.confirm('Reject the payment proof for invoice ' + number + '?')) return;
    try {
      await api('invoice.reject_proof', { invoice_id: invoiceId, reason: reason || '' });
      success('Payment proof rejected for invoice ' + number + '. The client was emailed.');
      await switchTab(currentTab, true);
    } catch (err) { fail(err); }
  }

  // ---------- invoices ----------
  async function renderInvoices(body) {
    LV.loading(body, 'Loading invoices...');
    var results = await Promise.all([
      sb.from('invoices').select('id, number, amount, currency, due_date, status, created_at, client_id, project_id, projects(title)').order('created_at', { ascending: false }),
      sb.from('payment_proofs').select('id, invoice_id, method, reference, storage_path, reviewed_at, created_at').order('created_at', { ascending: false }),
      sb.from('projects').select('id, client_id, title').order('created_at', { ascending: false }),
      getClients(false)
    ]);
    if (results[0].error) throw results[0].error;
    var invoices = results[0].data || [];
    var proofs = results[1].error ? [] : (results[1].data || []);
    var projects = results[2].error ? [] : (results[2].data || []);
    var clients = results[3];
    var cmap = clientMap(clients);
    var signed = await signedUrls('payment-proofs', proofs.map(function (p) { return p.storage_path; }));
    var latestProof = {};
    proofs.forEach(function (p) { if (!latestProof[p.invoice_id]) latestProof[p.invoice_id] = p; });

    var html = '<div class="p-card"><h2>Create invoice</h2>' +
      '<form id="newInvoiceForm" novalidate><div class="form-grid">' +
        '<div class="field"><label for="niClient">Client</label><select id="niClient" name="client_id">' + clientOptions(clients, '') + '</select></div>' +
        '<div class="field"><label for="niProject">Project (optional)</label><select id="niProject" name="project_id"><option value="">No project</option></select></div>' +
        '<div class="field"><label for="niAmount">Amount</label><input id="niAmount" name="amount" type="number" min="1" step="0.01" placeholder="e.g. 25000"></div>' +
        '<div class="field"><label for="niCurrency">Currency</label><select id="niCurrency" name="currency">' + LV.options({ PKR: 'PKR', USD: 'USD' }, 'PKR') + '</select></div>' +
        '<div class="field"><label for="niDue">Due date (optional)</label><input id="niDue" name="due_date" type="date"></div>' +
        '<div class="field"><label for="niNumber">Invoice number (optional)</label><input id="niNumber" name="number" maxlength="40" placeholder="Auto, e.g. INV-2026-0001"></div>' +
        '<div class="field"><button class="btn small" type="submit">Create invoice</button></div>' +
      '</div></form></div>';

    html += '<h2 class="p-mt" style="font-size:1.3rem">All invoices</h2>';
    if (!invoices.length) {
      html += '<div class="state"><strong>No invoices yet.</strong><br>Create the first invoice above.</div>';
    } else {
      html += '<div class="p-stack">' + invoices.map(function (inv) {
        var c = cmap[inv.client_id];
        var proof = latestProof[inv.id];
        var h = '<div class="p-card">' +
          '<div class="p-row"><div><h3 style="margin-bottom:2px">' + esc(inv.number) + '</h3>' +
            '<div class="p-small">' + esc(clientLabel(c)) + (inv.projects && inv.projects.title ? ' &middot; ' + esc(inv.projects.title) : '') +
            (inv.due_date ? ' &middot; Due ' + esc(LV.date(inv.due_date)) : '') + ' &middot; Created ' + esc(LV.date(inv.created_at)) + '</div></div>' +
            '<div style="text-align:right"><div style="font-family:Gelasio,Georgia,serif;font-size:1.45rem;color:var(--ac)">' + esc(LV.money(inv.amount, inv.currency)) + '</div>' + LV.badge(LV.INVOICE_STATUS, inv.status) + '</div></div>';
        if (proof) {
          h += '<p class="p-small" style="margin:10px 0 0">Latest proof: ' + esc(proof.method) + ' &middot; ' + esc(LV.dateTime(proof.created_at)) +
            (proof.reference ? ' &middot; Ref: ' + esc(proof.reference) : '') + ' &middot; ' +
            (signed[proof.storage_path]
              ? '<a href="' + esc(signed[proof.storage_path]) + '" target="_blank" rel="noopener">View proof</a>'
              : '<button class="btn small ghost" type="button" data-open-proof="' + esc(proof.storage_path) + '">View proof</button>') + '</p>';
        }
        if (inv.status !== 'paid') {
          h += '<div class="p-actions p-mt-sm">' +
            '<button class="btn small" type="button" data-mark-paid="' + esc(inv.id) + '" data-inv-number="' + esc(inv.number) + '">Mark as paid</button>' +
            (inv.status === 'proof_submitted'
              ? '<input type="text" maxlength="500" placeholder="Reason to reject (optional)" data-reject-reason="' + esc(inv.id) + '" aria-label="Reason to reject" style="flex:1;min-width:180px;padding:8px 10px;border:1px solid var(--line);border-radius:8px;background:var(--s1);color:var(--tx);font:inherit;font-size:.84rem">' +
                '<button class="btn small danger" type="button" data-reject-proof="' + esc(inv.id) + '" data-inv-number="' + esc(inv.number) + '">Reject proof</button>'
              : '') +
          '</div>';
        }
        return h + '</div>';
      }).join('') + '</div>';
    }
    body.innerHTML = html;

    // client -> project options
    var clientSel = LV.qs('#niClient');
    var projectSel = LV.qs('#niProject');
    function fillProjects() {
      var cid = clientSel.value;
      var list = projects.filter(function (p) { return p.client_id === cid; });
      projectSel.innerHTML = '<option value="">No project</option>' + list.map(function (p) {
        return '<option value="' + esc(p.id) + '">' + esc(p.title) + '</option>';
      }).join('');
    }
    clientSel.addEventListener('change', fillProjects);

    LV.qs('#newInvoiceForm').addEventListener('submit', async function (e) {
      e.preventDefault();
      var alertEl = adminAlertEl();
      LV.clearAlert(alertEl);
      var val = function (id) { return LV.qs('#' + id).value; };
      if (!val('niClient')) { LV.alert(alertEl, 'err', 'Choose a client.'); return; }
      if (!(Number(val('niAmount')) > 0)) { LV.alert(alertEl, 'err', 'Enter an amount greater than zero.'); return; }
      var btn = this.querySelector('button[type=submit]');
      LV.setBusy(btn, true, 'Creating...');
      try {
        await api('invoice.create', {
          client_id: val('niClient'), project_id: val('niProject'), amount: val('niAmount'),
          currency: val('niCurrency'), due_date: val('niDue'), number: val('niNumber').trim()
        });
        success('Invoice created. The client was emailed.');
        await switchTab('invoices', true);
      } catch (err) { LV.setBusy(btn, false); fail(err); }
    });

    LV.qsa('[data-mark-paid]', body).forEach(function (btn) {
      btn.addEventListener('click', function () { markPaid(btn.getAttribute('data-mark-paid'), btn.getAttribute('data-inv-number')); });
    });
    LV.qsa('[data-reject-proof]', body).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-reject-proof');
        var input = LV.qs('[data-reject-reason="' + id + '"]');
        rejectProof(id, btn.getAttribute('data-inv-number'), input ? input.value.trim() : '');
      });
    });
    LV.qsa('[data-open-proof]', body).forEach(function (btn) {
      btn.addEventListener('click', async function () {
        try {
          var url = await LV.storage.signOne('payment-proofs', btn.getAttribute('data-open-proof'));
          if (!url) throw new Error('No link');
          window.open(url, '_blank', 'noopener');
        } catch (err) { fail(new Error('Could not open the proof file. Please try again.')); }
      });
    });
  }

  // ---------- payments ----------
  async function renderPayments(body) {
    LV.loading(body, 'Loading payment proofs...');
    var results = await Promise.all([
      sb.from('payment_proofs').select('id, invoice_id, method, reference, storage_path, reviewed_by, reviewed_at, created_at, invoices(id, number, amount, currency, status, client_id, projects(title))').order('created_at', { ascending: false }),
      getClients(false)
    ]);
    if (results[0].error) throw results[0].error;
    var proofs = results[0].data || [];
    var cmap = clientMap(results[1]);
    var signed = await signedUrls('payment-proofs', proofs.map(function (p) { return p.storage_path; }));

    if (!proofs.length) {
      body.innerHTML = '<div class="state"><strong>No payment proofs yet.</strong><br>When a client submits proof, it appears here and in your email.</div>';
      return;
    }

    body.innerHTML = '<p class="p-small">' + proofs.length + ' payment proof' + (proofs.length === 1 ? '' : 's') + '.</p><div class="p-stack">' + proofs.map(function (p) {
      var inv = p.invoices || null;
      var c = inv ? cmap[inv.client_id] : null;
      var h = '<div class="p-card">' +
        '<div class="p-row"><div><h3 style="margin-bottom:2px">' + (inv ? esc(inv.number) : 'Invoice removed') + '</h3>' +
          '<div class="p-small">' + esc(clientLabel(c)) + (inv && inv.projects && inv.projects.title ? ' &middot; ' + esc(inv.projects.title) : '') +
          ' &middot; Submitted ' + esc(LV.dateTime(p.created_at)) + '</div></div>' +
          '<div style="text-align:right">' + (inv ? '<div style="font-family:Gelasio,Georgia,serif;font-size:1.4rem;color:var(--ac)">' + esc(LV.money(inv.amount, inv.currency)) + '</div>' + LV.badge(LV.INVOICE_STATUS, inv.status) : '') + '</div></div>' +
        '<p class="p-small" style="margin:10px 0 0">Method: <strong>' + esc(p.method) + '</strong>' + (p.reference ? ' &middot; Reference: ' + esc(p.reference) : '') +
        ' &middot; ' + (p.reviewed_at ? 'Reviewed ' + esc(LV.dateTime(p.reviewed_at)) : 'Waiting for review') + ' &middot; ' +
        (signed[p.storage_path]
          ? '<a href="' + esc(signed[p.storage_path]) + '" target="_blank" rel="noopener">View proof</a>'
          : '<button class="btn small ghost" type="button" data-open-proof="' + esc(p.storage_path) + '">View proof</button>') + '</p>';
      if (inv && inv.status !== 'paid') {
        h += '<div class="p-actions p-mt-sm">' +
          '<button class="btn small" type="button" data-mark-paid="' + esc(inv.id) + '" data-inv-number="' + esc(inv.number) + '">Mark as paid</button>' +
          (inv.status === 'proof_submitted'
            ? '<input type="text" maxlength="500" placeholder="Reason to reject (optional)" data-reject-reason="' + esc(inv.id) + '" aria-label="Reason to reject" style="flex:1;min-width:180px;padding:8px 10px;border:1px solid var(--line);border-radius:8px;background:var(--s1);color:var(--tx);font:inherit;font-size:.84rem">' +
              '<button class="btn small danger" type="button" data-reject-proof="' + esc(inv.id) + '" data-inv-number="' + esc(inv.number) + '">Reject proof</button>'
            : '') +
        '</div>';
      }
      return h + '</div>';
    }).join('') + '</div>';

    LV.qsa('[data-mark-paid]', body).forEach(function (btn) {
      btn.addEventListener('click', function () { markPaid(btn.getAttribute('data-mark-paid'), btn.getAttribute('data-inv-number')); });
    });
    LV.qsa('[data-reject-proof]', body).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-reject-proof');
        var input = LV.qs('[data-reject-reason="' + id + '"]');
        rejectProof(id, btn.getAttribute('data-inv-number'), input ? input.value.trim() : '');
      });
    });
    LV.qsa('[data-open-proof]', body).forEach(function (btn) {
      btn.addEventListener('click', async function () {
        try {
          var url = await LV.storage.signOne('payment-proofs', btn.getAttribute('data-open-proof'));
          if (!url) throw new Error('No link');
          window.open(url, '_blank', 'noopener');
        } catch (err) { fail(new Error('Could not open the proof file. Please try again.')); }
      });
    });
  }

  // ---------- settings ----------
  async function renderSettings(body) {
    LV.loading(body, 'Loading settings...');
    var res = await sb.from('settings').select('value').eq('key', 'payment_instructions').maybeSingle();
    if (res.error) throw res.error;
    var value = (res.data && res.data.value) || {};
    var methods = Array.isArray(value.methods) ? value.methods : [];
    function findMethod(name) {
      for (var i = 0; i < methods.length; i++) {
        if (String(methods[i].name || '').toLowerCase() === name.toLowerCase()) return methods[i];
      }
      return { name: name, account_title: '', account_number: '', note: '' };
    }

    var html = '<div class="p-card"><h2>Payment instructions</h2>' +
      '<p class="p-muted" style="margin-top:0">These details are shown only to signed-in clients on their invoices page. Use placeholders until you add real details. Never collect card numbers or wallet PINs.</p>' +
      '<form id="settingsForm" novalidate><div class="p-stack">' +
        '<div class="field"><label for="setIntro">Intro note</label><textarea id="setIntro" maxlength="1000">' + esc(value.intro || '') + '</textarea></div>' +
        LV.PAY_METHODS.map(function (name) {
          var m = findMethod(name);
          return '<div class="code-row" data-method="' + esc(name) + '"><h4>' + esc(name) + '</h4><div class="form-grid">' +
            '<div class="field"><label>Account title</label><input data-m="account_title" maxlength="120" value="' + esc(m.account_title || '') + '" placeholder="[Account title]"></div>' +
            '<div class="field"><label>Account number / IBAN / email</label><input data-m="account_number" maxlength="120" value="' + esc(m.account_number || '') + '" placeholder="[Number or IBAN]"></div>' +
            '<div class="field"><label>Note (optional)</label><input data-m="note" maxlength="240" value="' + esc(m.note || '') + '" placeholder="[Note]"></div>' +
          '</div></div>';
        }).join('') +
        '<button class="btn" type="submit" id="saveSettingsBtn">Save payment settings</button>' +
      '</div></form></div>';
    body.innerHTML = html;

    LV.qs('#settingsForm').addEventListener('submit', async function (e) {
      e.preventDefault();
      var btn = LV.qs('#saveSettingsBtn');
      var rows = LV.qsa('.code-row', body);
      var out = rows.map(function (row) {
        return {
          name: row.getAttribute('data-method'),
          account_title: row.querySelector('[data-m=account_title]').value.trim(),
          account_number: row.querySelector('[data-m=account_number]').value.trim(),
          note: row.querySelector('[data-m=note]').value.trim()
        };
      });
      LV.setBusy(btn, true, 'Saving...');
      try {
        await api('settings.update', { payment_instructions: { intro: LV.qs('#setIntro').value.trim(), methods: out } });
        success('Payment settings saved.');
        await switchTab('settings', true);
      } catch (err) { LV.setBusy(btn, false); fail(err); }
    });
  }
})();
