/* Layervia Studio message assistant widget.
   A message icon opens a small chat. Answers come from the chat Edge Function when configured,
   with a built-in local knowledge fallback. Always shows a WhatsApp button with the studio number. */
(function () {
  function start() {
    if (document.querySelector('.lv-chat-fab')) return;

    var cfg = window.LV_CFG ? window.LV_CFG() : { ok: false };
    var brain = window.LV_BRAIN || null;
    var WA_NUMBER = (brain && brain.WHATSAPP) || '+92 317 6226556';
    var WA_URL = (brain && brain.WA_URL) || 'https://wa.me/923176226556';
    var STORE_KEY = 'lv_chat_v1';
    var MAX_STORED = 24;
    var history = [];
    var pending = false;

    var WA_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M19.05 4.91A9.82 9.82 0 0 0 12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38a9.9 9.9 0 0 0 4.74 1.21h.01c5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01zm-7.01 15.24h-.01a8.2 8.2 0 0 1-4.19-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.18 8.18 0 0 1-1.26-4.38c0-4.54 3.7-8.24 8.25-8.24 2.2 0 4.27.86 5.82 2.42a8.18 8.18 0 0 1 2.42 5.83c0 4.54-3.7 8.24-8.24 8.23zm4.52-6.16c-.25-.12-1.47-.72-1.69-.81-.23-.08-.39-.12-.56.13-.17.25-.64.81-.78.97-.14.17-.29.19-.54.06-.25-.12-1.05-.39-2-1.23-.74-.66-1.24-1.47-1.38-1.72-.14-.25-.02-.39.11-.51.11-.11.25-.29.37-.43.12-.14.17-.25.25-.41.08-.17.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.41-.42-.56-.43h-.48c-.17 0-.43.06-.66.31-.23.25-.87.85-.87 2.07 0 1.22.89 2.4 1.01 2.56.12.17 1.75 2.67 4.23 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.47-.6 1.67-1.18.21-.58.21-1.07.15-1.18-.06-.1-.23-.17-.48-.29z"/></svg>';

    // ---------- build UI ----------
    var fab = document.createElement('button');
    fab.type = 'button';
    fab.className = 'lv-chat-fab';
    fab.setAttribute('aria-label', 'Chat with Layervia Studio');
    fab.setAttribute('aria-controls', 'lvChatPanel');
    fab.setAttribute('aria-expanded', 'false');
    fab.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg><span class="lv-chat-ping" aria-hidden="true"></span>';

    var panel = document.createElement('section');
    panel.id = 'lvChatPanel';
    panel.className = 'lv-chat-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Layervia Studio assistant');
    panel.hidden = true;
    panel.innerHTML =
      '<header class="lv-chat-head">' +
        '<div class="lv-chat-id"><span class="lv-chat-avatar" aria-hidden="true">L</span>' +
          '<div><strong>Layervia Assistant</strong><small>Ask about services, prices or payments</small></div></div>' +
        '<button class="lv-chat-close" type="button" aria-label="Close chat">&#10005;</button>' +
      '</header>' +
      '<div class="lv-chat-log" role="log" aria-live="polite" aria-relevant="additions"></div>' +
      '<div class="lv-chat-chips" aria-label="Quick questions">' +
        '<button type="button" data-q="What services do you offer?">Services</button>' +
        '<button type="button" data-q="How much does a website cost?">Website prices</button>' +
        '<button type="button" data-q="What is your WhatsApp number?">WhatsApp number</button>' +
        '<button type="button" data-q="How can I pay?">Payment</button>' +
      '</div>' +
      '<div class="lv-chat-wa-bar"><a class="lv-chat-wa" href="' + WA_URL + '" target="_blank" rel="noopener">' + WA_SVG + 'WhatsApp us: ' + WA_NUMBER + '</a></div>' +
      '<form class="lv-chat-form" autocomplete="off">' +
        '<input type="text" name="message" maxlength="1000" placeholder="Type your question..." aria-label="Your message" required>' +
        '<button type="submit" aria-label="Send message"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4z"/></svg></button>' +
      '</form>';

    document.body.appendChild(fab);
    document.body.appendChild(panel);

    var log = panel.querySelector('.lv-chat-log');
    var form = panel.querySelector('.lv-chat-form');
    var input = form.querySelector('input');
    var sendBtn = form.querySelector('button[type=submit]');
    var closeBtn = panel.querySelector('.lv-chat-close');
    var chips = panel.querySelector('.lv-chat-chips');
    var ping = fab.querySelector('.lv-chat-ping');
    var openedOnce = false;

    function esc(s) {
      return String(s).replace(/[&<>"']/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
      });
    }
    function linkify(escaped) {
      return escaped.replace(/(https?:\/\/[^\s<]+)/g, function (url) {
        var clean = url.replace(/[).,;!?]+$/, '');
        var tail = url.slice(clean.length);
        return '<a href="' + clean + '" target="_blank" rel="noopener">' + clean + '</a>' + tail;
      });
    }
    function saveHistory() {
      try {
        sessionStorage.setItem(STORE_KEY, JSON.stringify(history.slice(-MAX_STORED)));
      } catch (e) { /* storage can be blocked */ }
    }
    function loadHistory() {
      try {
        var raw = sessionStorage.getItem(STORE_KEY);
        var list = raw ? JSON.parse(raw) : [];
        if (Array.isArray(list)) {
          history = list.filter(function (m) {
            return m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string';
          }).slice(-MAX_STORED);
        }
      } catch (e) { history = []; }
    }
    function addBubble(role, text, opts) {
      opts = opts || {};
      var b = document.createElement('div');
      b.className = 'lv-msg ' + role;
      var html = linkify(esc(text));
      if (opts.showWhatsApp) {
        html += '<div class="lv-msg-cta-row"><a class="lv-chat-wa-cta" href="' + WA_URL + '" target="_blank" rel="noopener">' + WA_SVG + 'Chat on WhatsApp</a></div>';
      }
      b.innerHTML = html;
      log.appendChild(b);
      log.scrollTop = log.scrollHeight;
      return b;
    }
    function addTyping() {
      var b = document.createElement('div');
      b.className = 'lv-msg bot lv-typing-bubble';
      b.innerHTML = '<span class="lv-typing" aria-label="Assistant is typing"><span></span><span></span><span></span></span>';
      log.appendChild(b);
      log.scrollTop = log.scrollHeight;
      return b;
    }

    function greet() {
      addBubble('assistant', "Hello! I'm the Layervia Studio assistant. Ask me about our services, prices, delivery times or payments. If I don't know something, I'll point you to WhatsApp.", { showWhatsApp: false });
      history.push({ role: 'assistant', content: "Hello! I'm the Layervia Studio assistant. Ask me about our services, prices, delivery times or payments." });
      saveHistory();
    }

    function openPanel() {
      panel.hidden = false;
      fab.setAttribute('aria-expanded', 'true');
      ping.hidden = true;
      if (!openedOnce) {
        openedOnce = true;
        loadHistory();
        if (history.length === 0) greet();
        else history.forEach(function (m) { addBubble(m.role, m.content, { showWhatsApp: m.role === 'assistant' && /whatsapp/i.test(m.content) }); });
      }
      setTimeout(function () { input.focus(); }, 40);
    }
    function closePanel() {
      panel.hidden = true;
      fab.setAttribute('aria-expanded', 'false');
      fab.focus();
    }
    fab.addEventListener('click', function () { if (panel.hidden) openPanel(); else closePanel(); });
    closeBtn.addEventListener('click', closePanel);
    panel.addEventListener('keydown', function (e) { if (e.key === 'Escape') closePanel(); });

    function localReply(text) {
      if (brain) return brain.answer(text);
      return {
        reply: "I don't have that detail yet. Please call or message Layervia Studio on WhatsApp at " + WA_NUMBER + '.',
        handoff: true,
        showWhatsApp: true
      };
    }

    function remoteReply(messages) {
      if (!cfg.ok || !cfg.functions.chat) return Promise.reject(new Error('not configured'));
      return fetch(cfg.functions.chat, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: messages.slice(-10) })
      }).then(function (res) {
        if (!res.ok) throw new Error('chat ' + res.status);
        return res.json();
      }).then(function (data) {
        if (!data || typeof data.reply !== 'string' || !data.reply.trim()) throw new Error('bad reply');
        return data;
      });
    }

    function send(text) {
      var msg = String(text || '').trim().slice(0, 1000);
      if (!msg || pending) return;
      pending = true;
      sendBtn.disabled = true;
      input.disabled = true;

      addBubble('user', msg);
      history.push({ role: 'user', content: msg });
      saveHistory();
      input.value = '';
      var typing = addTyping();

      var finish = function (answer) {
        typing.remove();
        var replyText = (answer && typeof answer.reply === 'string' && answer.reply.trim())
          ? answer.reply
          : localReply(msg).reply;
        addBubble('assistant', replyText, { showWhatsApp: !!(answer && (answer.showWhatsApp || answer.handoff)) });
        history.push({ role: 'assistant', content: replyText });
        saveHistory();
        pending = false;
        sendBtn.disabled = false;
        input.disabled = false;
        input.focus();
      };

      remoteReply(history)
        .then(finish)
        .catch(function (err) {
          if (err && err.message !== 'not configured') console.warn('Chat backend unavailable, using local answers:', err.message);
          try {
            finish(localReply(msg));
          } catch (e) {
            finish({ reply: "I couldn't answer that just now. Please message us on WhatsApp at " + WA_NUMBER + '.', showWhatsApp: true });
          }
        });
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      send(input.value);
    });
    chips.addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-q]');
      if (btn) send(btn.getAttribute('data-q'));
    });

    // hide the red ping once the widget has been used in this tab
    try { if (sessionStorage.getItem(STORE_KEY)) ping.hidden = true; } catch (e) {}
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
