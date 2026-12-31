/* Layervia Studio public site glue:
   1. Adds "Log in" (or "Dashboard" when signed in) to every site header.
   2. Sends the quote form to the submit-lead Edge Function, then offers WhatsApp. */
(function () {
  var WA_DIGITS = '923176226556';
  var FALLBACK_EMAIL = 'rehman.abdul19673@gmail.com';

  function $(s, c) { return (c || document).querySelector(s); }
  function $$(s, c) { return [].slice.call((c || document).querySelectorAll(s)); }
  function esc(t) {
    return String(t).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function cfg() { return window.LV_CFG ? window.LV_CFG() : { ok: false, turnstile: '' }; }

  // ---------- 1. header login link ----------
  // Neon Auth keeps the session in an HTTP-only cookie, so ask the auth server.
  var navSeq = 0;
  function updateNav() {
    var conf = cfg();
    if (!conf.ok || !conf.authUrl) { applyNav(false); return; }
    var seq = ++navSeq;
    fetch(conf.authUrl + '/get-session', { credentials: 'include', headers: { 'Accept': 'application/json' } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { if (seq === navSeq) applyNav(!!(d && d.session)); })
      .catch(function () { if (seq === navSeq) applyNav(false); });
  }
  function applyNav(signed) {
    $$('nav.main > ul').forEach(function (ul) {
      var li = ul.querySelector('.lv-auth-li');
      if (!li) {
        li = document.createElement('li');
        li.className = 'lv-auth-li';
        li.appendChild(document.createElement('a'));
        var ctaLi = ul.querySelector('li .nav-cta');
        ctaLi = ctaLi ? ctaLi.parentNode : null;
        if (ctaLi && ctaLi.parentNode === ul) ul.insertBefore(li, ctaLi);
        else ul.appendChild(li);
      }
      var a = li.querySelector('a');
      if (signed) {
        a.textContent = 'Dashboard';
        a.href = '/app/';
      } else {
        a.textContent = 'Log in';
        a.href = '/app/login/?next=' + encodeURIComponent(location.pathname + location.search);
      }
    });
  }

  // ---------- 2. quote form ----------
  function loadTurnstile(cb) {
    if (window.turnstile) { cb(true); return; }
    if (window.__lvTsState === 'ready') { cb(true); return; }
    if (window.__lvTsState === 'failed') { cb(false); return; }
    window.__lvTsQueue = window.__lvTsQueue || [];
    window.__lvTsQueue.push(cb);
    if (window.__lvTsState === 'loading') return;
    window.__lvTsState = 'loading';
    var s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true;
    s.defer = true;
    s.onload = function () {
      window.__lvTsState = 'ready';
      (window.__lvTsQueue || []).forEach(function (fn) { try { fn(true); } catch (e) { console.warn(e); } });
      window.__lvTsQueue = [];
    };
    s.onerror = function () {
      window.__lvTsState = 'failed';
      (window.__lvTsQueue || []).forEach(function (fn) { try { fn(false); } catch (e) {} });
      window.__lvTsQueue = [];
    };
    document.head.appendChild(s);
  }

  function quoteLinks(name, email, service, market, message) {
    var to = (window.CO && window.CO.contact && window.CO.contact.email) || FALLBACK_EMAIL;
    var text = 'Quote request\nName: ' + name + '\nEmail: ' + email + '\nNeed: ' + service + '\nMarket: ' + market + '\n\n' + message;
    return {
      wa: 'https://wa.me/' + WA_DIGITS + '?text=' + encodeURIComponent(text),
      mail: 'mailto:' + to + '?subject=' + encodeURIComponent('Quote request - ' + name) + '&body=' + encodeURIComponent(text)
    };
  }

  function setStatus(status, kind, html) {
    status.className = 'lv-form-status show ' + kind;
    status.innerHTML = html;
  }

  function initContactForm(form) {
    if (form.dataset.lvReady) return;
    form.dataset.lvReady = '1';

    // Honeypot (bots fill it, people never see it).
    var hp = document.createElement('input');
    hp.type = 'text';
    hp.name = 'website';
    hp.tabIndex = -1;
    hp.autocomplete = 'off';
    hp.className = 'lv-hp';
    hp.setAttribute('aria-hidden', 'true');
    form.appendChild(hp);

    // Status box.
    var status = document.createElement('div');
    status.className = 'lv-form-status';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    form.appendChild(status);

    var conf = cfg();
    var widgetId = null;
    var tsBox = null;
    if (conf.ok && conf.turnstile) {
      tsBox = document.createElement('div');
      tsBox.className = 'lv-ts';
      form.insertBefore(tsBox, status);
      loadTurnstile(function (ready) {
        if (!ready || !window.turnstile) return;
        try {
          widgetId = window.turnstile.render(tsBox, {
            sitekey: conf.turnstile,
            theme: document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark'
          });
        } catch (e) { console.warn('Turnstile render failed', e); }
      });
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var g = function (id) { var el = document.getElementById(id); return el ? String(el.value || '').trim() : ''; };
      var name = g('n'), email = g('e'), service = g('s'), market = g('m'), message = g('b');
      var links = quoteLinks(name, email, service, market, message);
      var submitter = e.submitter;
      var confNow = cfg();

      // Before Neon is configured: keep the old behaviour.
      if (!confNow.ok || !confNow.functions.lead) {
        location.href = (submitter && submitter.value === 'email') ? links.mail : links.wa;
        return;
      }

      var token = '';
      if (confNow.turnstile && widgetId !== null && window.turnstile) {
        try { token = window.turnstile.getResponse(widgetId) || ''; } catch (err) { token = ''; }
        if (!token) {
          setStatus(status, 'err', 'Please complete the quick verification check above and try again.');
          return;
        }
      }

      var buttons = $$('button[type=submit]', form);
      buttons.forEach(function (b) { b.disabled = true; b.setAttribute('aria-busy', 'true'); });
      setStatus(status, 'info', 'Sending your request...');

      fetch(confNow.functions.lead, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name,
          email: email,
          service: service,
          market: market,
          message: message,
          website: hp.value,
          turnstileToken: token
        })
      }).then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          return { ok: res.ok && data && data.ok, status: res.status, data: data || {} };
        });
      }).then(function (r) {
        buttons.forEach(function (b) { b.disabled = false; b.removeAttribute('aria-busy'); });
        if (r.ok) {
          setStatus(status, 'ok',
            '<strong>Thank you, ' + esc(name) + '.</strong> Your request is saved. We reply by email or WhatsApp within one working day.' +
            '<div class="lv-form-links">' +
              '<a class="btn lv-wa-btn" href="' + links.wa + '" target="_blank" rel="noopener">Continue on WhatsApp</a>' +
              '<a class="btn ghost" href="' + links.mail + '">Send by email too</a>' +
            '</div>');
          form.reset();
          if (widgetId !== null && window.turnstile) { try { window.turnstile.reset(widgetId); } catch (err) {} }
        } else {
          var msg = (r.data && r.data.error) || 'We could not send your request right now.';
          setStatus(status, 'err',
            esc(msg) +
            '<div class="lv-form-links">' +
              '<a class="btn lv-wa-btn" href="' + links.wa + '" target="_blank" rel="noopener">Message us on WhatsApp</a>' +
              '<a class="btn ghost" href="' + links.mail + '">Send by email</a>' +
            '</div>');
          if (widgetId !== null && window.turnstile) { try { window.turnstile.reset(widgetId); } catch (err) {} }
        }
      }).catch(function () {
        buttons.forEach(function (b) { b.disabled = false; b.removeAttribute('aria-busy'); });
        setStatus(status, 'err',
          'Could not reach the server. Check your connection and try again, or contact us directly:' +
          '<div class="lv-form-links">' +
            '<a class="btn lv-wa-btn" href="' + links.wa + '" target="_blank" rel="noopener">Message us on WhatsApp</a>' +
            '<a class="btn ghost" href="' + links.mail + '">Send by email</a>' +
          '</div>');
      });
    });
  }

  function start() {
    updateNav();
    window.addEventListener('storage', updateNav);
    window.addEventListener('pageshow', updateNav);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) updateNav(); });
    $$('form[data-contact]').forEach(initContactForm);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
