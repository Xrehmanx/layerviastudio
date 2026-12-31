(function () {
  var root = LV.qs('#projectRoot');
  LV.mountFooter();
  LV.mountHeader({ minimal: true });

  var ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
  var MAX_BYTES = 5 * 1024 * 1024;
  var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  (async function () {
    var ctx;
    try {
      ctx = await LV.requireAuth();
    } catch (err) {
      LV.state(root, 'err', 'Could not load your account. ' + LV.esc(LV.errText(err)));
      return;
    }
    if (!ctx) return;

    var sb = ctx.sb, user = ctx.user, profile = ctx.profile;
    LV.mountHeader({ active: 'dashboard', profile: profile });

    var id = LV.qa('id');
    if (!UUID_RE.test(id)) {
      LV.state(root, 'err', '<strong>Project not found.</strong><br>This link is not valid.<div class="p-mt-sm"><a class="btn small" href="/app/">Back to dashboard</a></div>');
      return;
    }

    var project = null;

    function backHtml() { return '<div class="p-mt-sm"><a class="btn small" href="/app/">Back to dashboard</a></div>'; }

    async function loadAll() {
      LV.loading(root, 'Loading project...');
      try {
        var res = await sb.from('projects')
          .select('id, client_id, title, service, status, price, currency, due_date, created_at, milestones(id, title, status, due_date, created_at), invoices(id, number, amount, currency, status, due_date), files(id, name, size, storage_path, uploader_id, created_at)')
          .eq('id', id)
          .maybeSingle();
        if (res.error) throw res.error;
        if (!res.data) {
          LV.state(root, 'err', '<strong>Project not found.</strong><br>It does not exist or you do not have access.' + backHtml());
          return;
        }
        project = res.data;
        var msgRes = await sb.from('messages')
          .select('id, sender_id, body, created_at')
          .eq('project_id', id)
          .order('created_at', { ascending: true })
          .limit(200);
        if (msgRes.error) throw msgRes.error;
        renderLayout();
        renderMessages(msgRes.data || []);
        await renderFiles();
      } catch (err) {
        LV.state(root, 'err', '<strong>Could not load this project.</strong><br>' + LV.esc(LV.errText(err)));
        var retry = LV.qs('[data-retry]', root);
        if (retry) retry.addEventListener('click', loadAll);
      }
    }

    function msgTemplate(m) {
      var mine = m.sender_id === user.id;
      var who = mine ? 'You' : (m.sender_id === project.client_id ? 'Client' : 'Layervia Studio');
      if (mine && profile.role === 'admin' && user.id !== project.client_id) who = 'You (Studio)';
      return '<div class="msg' + (mine ? ' mine' : '') + '"><div class="msg-bubble">' +
        '<span class="msg-who">' + LV.esc(who) + '</span>' +
        '<span>' + LV.esc(m.body) + '</span>' +
        '<span class="msg-meta">' + LV.esc(LV.dateTime(m.created_at)) + '</span>' +
      '</div></div>';
    }
    function renderMessages(list) {
      var thread = LV.qs('#thread');
      if (!thread) return;
      if (!list.length) {
        thread.innerHTML = '<div class="state">No messages yet. Send the first message below.</div>';
        return;
      }
      thread.innerHTML = list.map(msgTemplate).join('');
      thread.scrollTop = thread.scrollHeight;
    }

    async function renderFiles() {
      var box = LV.qs('#fileList');
      if (!box) return;
      var files = (project.files || []).slice().sort(function (a, b) { return String(b.created_at).localeCompare(String(a.created_at)); });
      if (!files.length) {
        box.innerHTML = '<div class="state">No files yet. Upload a logo, brief or document below.</div>';
        return;
      }
      // Short-lived signed links (private bucket, checked by the files function).
      var paths = files.map(function (f) { return f.storage_path; });
      var urls = {};
      try {
        urls = await LV.storage.sign('project-files', paths);
      } catch (e) { /* links will be retried on click */ }
      box.innerHTML = '<ul class="p-list">' + files.map(function (f) {
        var url = urls[f.storage_path];
        return '<li class="p-item p-row"><span><strong>' + LV.esc(f.name) + '</strong><br><span class="p-small">' + LV.esc(LV.size(f.size)) + ' &middot; ' + LV.esc(LV.date(f.created_at)) + '</span></span>' +
          (url ? '<a class="btn small ghost" href="' + LV.esc(url) + '" target="_blank" rel="noopener">Download</a>' : '<button class="btn small ghost" type="button" data-dl="' + LV.esc(f.storage_path) + '">Download</button>') +
        '</li>';
      }).join('') + '</ul>';
      LV.qsa('[data-dl]', box).forEach(function (b) {
        b.addEventListener('click', async function () {
          try {
            var url = await LV.storage.signOne('project-files', b.getAttribute('data-dl'));
            if (!url) throw new Error('No link');
            window.open(url, '_blank', 'noopener');
          } catch (err) {
            LV.alert(LV.qs('#fileAlert'), 'err', 'Could not create a download link. Please try again.');
          }
        });
      });
    }

    function renderLayout() {
      var ms = (project.milestones || []).slice().sort(function (a, b) {
        return String(a.due_date || '9999').localeCompare(String(b.due_date || '9999')) || String(a.created_at).localeCompare(String(b.created_at));
      });
      var done = ms.filter(function (m) { return m.status === 'done'; }).length;
      var pct = ms.length ? Math.round((done / ms.length) * 100) : 0;
      var inv = (project.invoices || []).slice().sort(function (a, b) { return String(b.due_date || '').localeCompare(String(a.due_date || '')); });

      var meta = [
        project.service ? LV.esc(project.service) : '',
        project.due_date ? 'Due ' + LV.esc(LV.date(project.due_date)) : '',
        Number(project.price) ? 'Value ' + LV.esc(LV.money(project.price, project.currency)) : ''
      ].filter(Boolean).join(' &middot; ');

      var msHtml = ms.length ? ms.map(function (m) {
        return '<div class="milestone"><span class="dot ' + LV.esc(m.status) + '" aria-hidden="true"></span><div class="p-row" style="flex:1;justify-content:flex-start">' +
          '<div><strong>' + LV.esc(m.title) + '</strong>' + (m.due_date ? '<br><span class="p-small">Due ' + LV.esc(LV.date(m.due_date)) + '</span>' : '') + '</div>' +
          '<span>' + LV.badge(LV.MILESTONE_STATUS, m.status) + '</span></div></div>';
      }).join('') : '<div class="state">No milestones yet. The studio will add them soon.</div>';

      root.innerHTML =
        '<div class="p-row"><a class="p-small" href="/app/" style="text-decoration:none">&larr; Back to dashboard</a><span>' + LV.badge(LV.PROJECT_STATUS, project.status) + '</span></div>' +
        '<h1 class="p-title p-mt-sm">' + LV.esc(project.title) + '</h1>' +
        '<p class="p-sub">' + (meta || 'Project details') + '</p>' +
        (inv.length ? '<div class="p-card"><div class="p-row"><h2 style="margin:0">Invoices</h2><a class="btn small ghost" href="/app/invoices/">All invoices</a></div><ul class="p-list p-mt-sm">' +
          inv.map(function (i) {
            return '<li class="p-item p-row"><span><strong>' + LV.esc(i.number) + '</strong> &middot; ' + LV.esc(LV.money(i.amount, i.currency)) + (i.due_date ? ' <span class="p-small">&middot; Due ' + LV.esc(LV.date(i.due_date)) + '</span>' : '') + '</span>' +
              '<span class="p-actions">' + LV.badge(LV.INVOICE_STATUS, i.status) + '<a class="btn small ghost" href="/app/invoices/?invoice=' + encodeURIComponent(i.id) + '">View</a></span></li>';
          }).join('') + '</ul></div>' : '') +
        '<div class="p-cols p-mt">' +
          '<div class="p-stack">' +
            '<div class="p-card"><h2>Progress</h2>' +
              '<div class="p-row"><span class="p-small">' + done + ' of ' + ms.length + ' milestones done</span><span class="p-small">' + pct + '%</span></div>' +
              '<div class="progress"><span style="width:' + pct + '%"></span></div>' +
              '<div class="p-mt-sm">' + msHtml + '</div>' +
            '</div>' +
            '<div class="p-card"><h2>Files</h2>' +
              '<div id="fileAlert" class="alert" role="status" aria-live="polite"></div>' +
              '<div id="fileList"><div class="state"><span class="spinner" aria-hidden="true"></span>Loading files...</div></div>' +
              '<form id="fileForm" class="p-mt-sm" novalidate>' +
                '<div class="field"><label for="fileInput">Upload a file (jpg, png, webp or pdf, max 5 MB)</label>' +
                '<input id="fileInput" type="file" accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"></div>' +
                '<button class="btn small p-mt-sm" type="submit" id="fileBtn">Upload file</button>' +
              '</form>' +
            '</div>' +
          '</div>' +
          '<div class="p-card"><h2>Messages</h2>' +
            '<div id="msgAlert" class="alert" role="status" aria-live="polite"></div>' +
            '<div id="thread" class="msg-thread" role="log" aria-live="polite"><div class="state"><span class="spinner" aria-hidden="true"></span>Loading messages...</div></div>' +
            '<form id="msgForm" novalidate>' +
              '<div class="field"><label for="msgBody">Write a message</label><textarea id="msgBody" maxlength="5000" placeholder="Ask a question or share an update..." required></textarea></div>' +
              '<button class="btn small p-mt-sm" type="submit" id="msgBtn">Send message</button>' +
            '</form>' +
          '</div>' +
        '</div>';

      // send message
      LV.qs('#msgForm').addEventListener('submit', async function (e) {
        e.preventDefault();
        var alertEl = LV.qs('#msgAlert');
        LV.clearAlert(alertEl);
        var body = LV.qs('#msgBody').value.trim();
        if (!body) { LV.alert(alertEl, 'err', 'Please write a message first.'); return; }
        if (body.length > 5000) { LV.alert(alertEl, 'err', 'Messages can be up to 5000 characters.'); return; }
        var btn = LV.qs('#msgBtn');
        LV.setBusy(btn, true, 'Sending...');
        try {
          var ins = await sb.from('messages')
            .insert({ project_id: project.id, sender_id: user.id, body: body })
            .select('id, sender_id, body, created_at')
            .single();
          LV.setBusy(btn, false);
          if (ins.error) throw ins.error;
          var thread = LV.qs('#thread');
          if (thread.querySelector('.state')) thread.innerHTML = '';
          thread.insertAdjacentHTML('beforeend', msgTemplate(ins.data));
          thread.scrollTop = thread.scrollHeight;
          LV.qs('#msgBody').value = '';
          LV.alert(alertEl, 'ok', 'Message sent.');
        } catch (err) {
          LV.setBusy(btn, false);
          LV.alert(alertEl, 'err', LV.esc(LV.errText(err, 'Could not send the message. Please try again.')));
        }
      });

      // upload file
      LV.qs('#fileForm').addEventListener('submit', async function (e) {
        e.preventDefault();
        var alertEl = LV.qs('#fileAlert');
        LV.clearAlert(alertEl);
        var input = LV.qs('#fileInput');
        var file = input.files && input.files[0];
        if (!file) { LV.alert(alertEl, 'err', 'Please choose a file first.'); return; }
        if (ALLOWED_TYPES.indexOf(file.type) === -1) { LV.alert(alertEl, 'err', 'Only jpg, png, webp or pdf files are allowed.'); return; }
        if (file.size > MAX_BYTES) { LV.alert(alertEl, 'err', 'The file is larger than 5 MB.'); return; }
        if (file.size <= 0) { LV.alert(alertEl, 'err', 'The file is empty.'); return; }
        var btn = LV.qs('#fileBtn');
        LV.setBusy(btn, true, 'Uploading...');
        try {
          // The files function checks access, stores the object and saves the file row.
          var row = await LV.storage.uploadProjectFile(project.id, file);
          project.files = (project.files || []).concat([row]);
          LV.setBusy(btn, false);
          LV.qs('#fileForm').reset();
          LV.alert(alertEl, 'ok', 'File uploaded.');
          await renderFiles();
        } catch (err) {
          LV.setBusy(btn, false);
          LV.alert(alertEl, 'err', LV.esc(LV.errText(err, 'Could not upload the file. Please try again.')));
        }
      });
    }

    loadAll();
  })();
})();
