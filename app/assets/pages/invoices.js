(function () {
  var root = LV.qs('#invRoot');
  var topAlert = LV.qs('#alertBox');
  LV.mountFooter();
  LV.mountHeader({ minimal: true });

  var ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
  var MAX_BYTES = 5 * 1024 * 1024;

  (async function () {
    var ctx;
    try {
      ctx = await LV.requireAuth();
    } catch (err) {
      LV.state(root, 'err', 'Could not load your account. ' + LV.esc(LV.errText(err)));
      return;
    }
    if (!ctx) return;

    var sb = ctx.sb, session = ctx.session, profile = ctx.profile;
    LV.mountHeader({ active: 'invoices', profile: profile });

    var highlight = LV.qa('invoice');
    var state = { invoices: [], proofs: [], instructions: null, signed: {}, flash: null };

    async function load() {
      LV.loading(root, 'Loading invoices...');
      try {
        var invRes = await sb.from('invoices')
          .select('id, number, amount, currency, due_date, status, created_at, project_id, projects(title)')
          .order('created_at', { ascending: false });
        if (invRes.error) throw invRes.error;
        var proofRes = await sb.from('payment_proofs')
          .select('id, invoice_id, method, reference, storage_path, reviewed_at, created_at')
          .order('created_at', { ascending: false });
        if (proofRes.error) throw proofRes.error;
        var setRes = await sb.from('settings').select('value').eq('key', 'payment_instructions').maybeSingle();
        if (setRes.error) throw setRes.error;

        state.invoices = invRes.data || [];
        state.proofs = proofRes.data || [];
        state.instructions = setRes.data ? setRes.data.value : null;
        state.signed = {};

        var paths = state.proofs.map(function (p) { return p.storage_path; }).filter(Boolean);
        if (paths.length) {
          try {
            state.signed = await LV.storage.sign('payment-proofs', paths);
          } catch (e) { /* view buttons fall back to on-click links */ }
        }
        render();
      } catch (err) {
        LV.state(root, 'err', '<strong>Could not load your invoices.</strong><br>' + LV.esc(LV.errText(err)));
        var retry = LV.qs('[data-retry]', root);
        if (retry) retry.addEventListener('click', load);
      }
    }

    function latestProof(invoiceId) {
      for (var i = 0; i < state.proofs.length; i++) if (state.proofs[i].invoice_id === invoiceId) return state.proofs[i];
      return null;
    }

    function render() {
      if (state.flash) {
        LV.alert(topAlert, state.flash.kind, state.flash.text);
        state.flash = null;
      }
      var html = '';

      var ins = state.instructions;
      if (ins && ins.methods && ins.methods.length) {
        html += '<div class="p-card"><h2>How to pay</h2>' +
          (ins.intro ? '<p class="p-muted" style="margin-top:0">' + LV.esc(ins.intro) + '</p>' : '') +
          '<div class="p-grid two">' + ins.methods.map(function (m) {
            return '<div class="p-item"><strong>' + LV.esc(m.name) + '</strong>' +
              (m.account_title ? '<br><span class="p-small">Account title: ' + LV.esc(m.account_title) + '</span>' : '') +
              (m.account_number ? '<br><span class="p-small">Account / number: <strong>' + LV.esc(m.account_number) + '</strong></span>' : '') +
              (m.note ? '<br><span class="p-small">' + LV.esc(m.note) + '</span>' : '') +
            '</div>';
          }).join('') + '</div>' +
          '<p class="p-small p-mt-sm">After you pay, submit the payment proof on the invoice below. We never ask for card numbers or wallet PINs.</p>' +
        '</div>';
      }

      html += '<h2 class="p-mt" style="font-size:1.35rem">Your invoices</h2>';
      if (!state.invoices.length) {
        html += '<div class="state"><strong>No invoices yet.</strong><br>When the studio creates an invoice for your project, it appears here.</div>';
        root.innerHTML = html;
        return;
      }

      html += '<div class="p-stack">' + state.invoices.map(function (inv) {
        var proof = latestProof(inv.id);
        var title = inv.projects && inv.projects.title ? inv.projects.title : '';
        var h = '<div class="p-card' + (highlight === inv.id ? ' hl' : '') + '" id="inv-' + LV.esc(inv.id) + '">' +
          '<div class="p-row"><div><h3 style="margin-bottom:2px">' + LV.esc(inv.number) + '</h3>' +
          '<div class="p-small">' + (title ? LV.esc(title) + ' &middot; ' : '') + 'Created ' + LV.esc(LV.date(inv.created_at)) + (inv.due_date ? ' &middot; Due ' + LV.esc(LV.date(inv.due_date)) : '') + '</div></div>' +
          '<div style="text-align:right"><div style="font-family:Gelasio,Georgia,serif;font-size:1.5rem;color:var(--ac)">' + LV.esc(LV.money(inv.amount, inv.currency)) + '</div>' + LV.badge(LV.INVOICE_STATUS, inv.status) + '</div></div>';

        if (proof) {
          h += '<p class="p-small" style="margin:10px 0 0">Latest proof: ' + LV.esc(proof.method) + ' &middot; ' + LV.esc(LV.dateTime(proof.created_at)) +
            (proof.reference ? ' &middot; Ref: ' + LV.esc(proof.reference) : '') + ' ';
          if (state.signed[proof.storage_path]) {
            h += '<a href="' + LV.esc(state.signed[proof.storage_path]) + '" target="_blank" rel="noopener">View proof</a>';
          } else {
            h += '<button class="p-nav p-link" type="button" data-view-proof="' + LV.esc(proof.storage_path) + '" style="padding:0;color:var(--ac);text-decoration:underline;font-size:.84rem">View proof</button>';
          }
          h += '</p>';
        }

        if (inv.status === 'paid') {
          h += '<p class="p-small" style="margin:10px 0 0">This invoice is paid. Thank you.</p>';
        } else if (inv.status === 'proof_submitted') {
          h += '<p class="p-small" style="margin:10px 0 0">Your payment proof is under review. We will email you when it is checked.</p>';
        } else {
          if (inv.status === 'rejected') {
            h += '<div class="alert err show" style="margin-top:12px">Your last payment proof was not accepted. Check the payment details and submit a new proof, or message us on WhatsApp if you need help.</div>';
          }
          h += '<form class="proof-form p-mt-sm" data-invoice="' + LV.esc(inv.id) + '" novalidate>' +
            '<div id="proofAlert-' + LV.esc(inv.id) + '" class="alert" role="status" aria-live="polite"></div>' +
            '<div class="form-grid">' +
              '<div class="field"><label for="pm-' + LV.esc(inv.id) + '">Payment method</label><select id="pm-' + LV.esc(inv.id) + '" name="method">' +
                LV.PAY_METHODS.map(function (m) { return '<option value="' + LV.esc(m) + '">' + LV.esc(m) + '</option>'; }).join('') +
              '</select></div>' +
              '<div class="field"><label for="pr-' + LV.esc(inv.id) + '">Transaction ID or reference (optional)</label><input id="pr-' + LV.esc(inv.id) + '" name="reference" maxlength="200" placeholder="e.g. TID 123456"></div>' +
              '<div class="field full"><label for="pf-' + LV.esc(inv.id) + '">Payment screenshot or PDF (jpg, png, webp or pdf, max 5 MB)</label><input id="pf-' + LV.esc(inv.id) + '" name="file" type="file" accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"></div>' +
            '</div>' +
            '<button class="btn small p-mt-sm" type="submit">Submit payment proof</button>' +
          '</form>';
        }
        return h + '</div>';
      }).join('') + '</div>';

      root.innerHTML = html;

      LV.qsa('[data-view-proof]', root).forEach(function (b) {
        b.addEventListener('click', async function () {
          try {
            var url = await LV.storage.signOne('payment-proofs', b.getAttribute('data-view-proof'));
            if (!url) throw new Error('No link');
            window.open(url, '_blank', 'noopener');
          } catch (e) {
            LV.alert(topAlert, 'err', 'Could not open the proof file. Please try again.');
          }
        });
      });

      LV.qsa('.proof-form', root).forEach(function (form) { initProofForm(form); });

      if (highlight) {
        var el = document.getElementById('inv-' + highlight);
        if (el && el.scrollIntoView) setTimeout(function () { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 120);
      }
    }

    function initProofForm(form) {
      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        var invoiceId = form.getAttribute('data-invoice');
        var alertEl = LV.qs('#proofAlert-' + invoiceId);
        LV.clearAlert(alertEl);
        var method = form.querySelector('[name=method]').value;
        var reference = form.querySelector('[name=reference]').value.trim().slice(0, 200);
        var file = form.querySelector('[name=file]').files[0];
        if (LV.PAY_METHODS.indexOf(method) === -1) { LV.alert(alertEl, 'err', 'Please choose a payment method.'); return; }
        if (!file) { LV.alert(alertEl, 'err', 'Please attach a screenshot or PDF of your payment.'); return; }
        if (ALLOWED_TYPES.indexOf(file.type) === -1) { LV.alert(alertEl, 'err', 'Only jpg, png, webp or pdf files are allowed.'); return; }
        if (file.size > MAX_BYTES) { LV.alert(alertEl, 'err', 'The file is larger than 5 MB.'); return; }

        var btn = form.querySelector('button[type=submit]');
        LV.setBusy(btn, true, 'Uploading proof...');
        var fd = new FormData();
        fd.append('invoice_id', invoiceId);
        fd.append('method', method);
        fd.append('reference', reference);
        fd.append('file', file, file.name || 'proof');

        try {
          await LV.callFunction('paymentProof', { formData: fd });
          LV.setBusy(btn, false);
          state.flash = { kind: 'ok', text: 'Payment proof submitted. We will review it soon.' };
          await load();
        } catch (err) {
          LV.setBusy(btn, false);
          if (err && err.status === 401) {
            LV.alert(alertEl, 'err', 'Your session expired. Please <a href="/app/login/?next=' + encodeURIComponent(location.pathname + location.search) + '">log in again</a>.');
            return;
          }
          LV.alert(alertEl, 'err', LV.esc(LV.errText(err, 'Could not submit the payment proof. Please try again.')));
        }
      });
    }

    load();
  })();
})();
