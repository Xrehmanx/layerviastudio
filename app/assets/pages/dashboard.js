(function () {
  var root = LV.qs('#dashContent');
  LV.mountFooter();
  LV.mountHeader({ minimal: true });

  (async function () {
    var ctx;
    try {
      ctx = await LV.requireAuth();
    } catch (err) {
      LV.state(root, 'err', 'Could not load your account. ' + LV.esc(LV.errText(err)));
      var r = LV.qs('[data-retry]', root);
      if (r) r.addEventListener('click', function () { location.reload(); });
      return;
    }
    if (!ctx) return;

    var sb = ctx.sb;
    LV.mountHeader({ active: 'dashboard', profile: ctx.profile });
    var first = (ctx.profile.full_name || '').trim().split(/\s+/)[0];
    LV.qs('#welcomeLine').textContent = 'Welcome back' + (first ? ', ' + first : '') + '. Here is a quick view of your projects.';

    async function load() {
      LV.loading(root, 'Loading your dashboard...');
      try {
        var res = await sb.from('projects')
          .select('id, title, service, status, price, currency, due_date, created_at, milestones(id, status), invoices(id, number, status, amount, currency), files(id)')
          .order('created_at', { ascending: false });
        if (res.error) throw res.error;
        render(res.data || []);
      } catch (err) {
        LV.state(root, 'err', '<strong>Could not load your dashboard.</strong><br>' + LV.esc(LV.errText(err)));
        var retry = LV.qs('[data-retry]', root);
        if (retry) retry.addEventListener('click', load);
      }
    }

    function render(projects) {
      var active = 0, msTotal = 0, msDone = 0, fileCount = 0, openInvoices = [];
      projects.forEach(function (p) {
        if (p.status !== 'launched' && p.status !== 'cancelled') active++;
        (p.milestones || []).forEach(function (m) { msTotal++; if (m.status === 'done') msDone++; });
        fileCount += (p.files || []).length;
        (p.invoices || []).forEach(function (i) { if (i.status !== 'paid') openInvoices.push({ inv: i, project: p }); });
      });

      var html = '<div class="p-grid three">' +
        '<div class="p-card stat"><div class="p-num">' + active + '</div><div class="p-lbl">Active projects</div></div>' +
        '<div class="p-card stat"><div class="p-num">' + msDone + ' / ' + msTotal + '</div><div class="p-lbl">Milestones done</div></div>' +
        '<div class="p-card stat"><div class="p-num">' + openInvoices.length + '</div><div class="p-lbl">Invoices to pay or review</div></div>' +
        '<div class="p-card stat"><div class="p-num">' + fileCount + '</div><div class="p-lbl">Files shared</div></div>' +
      '</div>';

      if (openInvoices.length) {
        html += '<div class="p-card p-mt"><div class="p-row"><h2 style="margin:0">Invoices needing attention</h2><a class="btn small ghost" href="/app/invoices/">All invoices</a></div><ul class="p-list p-mt-sm">' +
          openInvoices.slice(0, 4).map(function (x) {
            return '<li class="p-item p-row"><span><strong>' + LV.esc(x.inv.number) + '</strong> <span class="p-small">' + LV.esc(x.project.title) + '</span></span>' +
              '<span class="p-actions"><span>' + LV.esc(LV.money(x.inv.amount, x.inv.currency)) + '</span>' + LV.badge(LV.INVOICE_STATUS, x.inv.status) + '</span></li>';
          }).join('') + '</ul></div>';
      }

      html += '<h2 class="p-mt" style="font-size:1.35rem">Your projects</h2>';
      if (!projects.length) {
        html += '<div class="state"><strong>No projects yet.</strong><br>Tell us what you need and we will set up your project here.' +
          '<div class="p-actions p-mt-sm" style="justify-content:center">' +
          '<a class="btn small" href="/contact.html">Get a free quote</a>' +
          '<a class="btn small wa" href="' + LV.WA_URL + '" target="_blank" rel="noopener">WhatsApp us</a></div></div>';
      } else {
        html += '<div class="p-grid two">' + projects.map(function (p) {
          var ms = p.milestones || [];
          var done = ms.filter(function (m) { return m.status === 'done'; }).length;
          var pct = ms.length ? Math.round((done / ms.length) * 100) : 0;
          var idx = LV.PROJECT_STEPS.indexOf(p.status);
          var steps = LV.PROJECT_STEPS.map(function (s, i) {
            return '<span' + (idx >= 0 && i <= idx ? ' class="on"' : '') + '>' + LV.esc(LV.PROJECT_STATUS[s]) + '</span>';
          }).join('');
          return '<div class="p-card">' +
            '<div class="p-row"><div><h3 style="margin-bottom:2px">' + LV.esc(p.title) + '</h3>' +
            '<div class="p-small">' + LV.esc(p.service || 'Project') + (p.due_date ? ' &middot; Due ' + LV.esc(LV.date(p.due_date)) : '') + '</div></div>' +
            LV.badge(LV.PROJECT_STATUS, p.status) + '</div>' +
            '<div class="step-pills">' + steps + '</div>' +
            '<div class="p-row p-mt-sm"><span class="p-small">Milestones: ' + done + ' of ' + ms.length + ' done</span><span class="p-small">' + pct + '%</span></div>' +
            '<div class="progress"><span style="width:' + pct + '%"></span></div>' +
            '<div class="p-row p-mt-sm"><span class="p-small">Value: ' + (Number(p.price) ? LV.esc(LV.money(p.price, p.currency)) : 'To be confirmed') + '</span>' +
            '<a class="btn small" href="/app/project/?id=' + encodeURIComponent(p.id) + '">Open project</a></div>' +
          '</div>';
        }).join('') + '</div>';
      }
      root.innerHTML = html;
    }

    load();
  })();
})();
