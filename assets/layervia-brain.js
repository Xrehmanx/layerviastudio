/* Layervia Studio local assistant brain.
   Used by the chat widget when the backend is not configured or the chat function is unreachable.
   The same rules are in neon/functions/chat/brain.ts. */
(function () {
  var K = window.LV_KNOWLEDGE || null;
  if (!K) return;

  var WHATSAPP = K.contact.whatsapp;
  var WA_URL = 'https://wa.me/' + K.contact.whatsappDigits;
  var SITE = 'https://' + K.contact.website;

  var CONTACT_ANSWER = 'Our WhatsApp number is ' + WHATSAPP + '. Tap the WhatsApp button in this chat to message us directly. ' +
    'You can also email ' + K.contact.email + '. We reply by email or WhatsApp within one working day.';
  var HUMAN_ANSWER = 'Of course. To talk to the Layervia Studio team directly, message or call WhatsApp at ' + WHATSAPP +
    ' (tap the WhatsApp button below). You can also email ' + K.contact.email + '.';
  var FALLBACK_ANSWER = "I don't have that detail yet, and I don't want to guess. Please call or message Layervia Studio on WhatsApp at " +
    WHATSAPP + ' (tap the WhatsApp button below) or email ' + K.contact.email + '. The team replies within one working day.';

  function norm(s) {
    return String(s || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function rs(n) { return 'Rs ' + Number(n).toLocaleString('en-US'); }
  function usd(n) { return '$' + Number(n).toLocaleString('en-US'); }

  var ITEMS = (function () {
    var items = [];
    K.studios.forEach(function (s) {
      s.packages.forEach(function (p) {
        items.push({ name: p.name, studio: s.name, kind: 'package', pkr: p.pkr, usd: p.usd, delivery: p.delivery, pitch: p.pitch, features: p.features, key: norm(p.name) });
      });
      s.plans.forEach(function (p) {
        items.push({ name: p.name, studio: s.name, kind: 'plan', pkr: p.pkr, usd: p.usd, per: p.per, pitch: p.pitch, features: p.features, key: norm(p.name) });
      });
      s.addons.forEach(function (a) {
        items.push({ name: a.name, studio: s.name, kind: 'addon', pkr: a.pkr, usd: a.usd, pitch: a.note, key: norm(String(a.name).replace(/\(.*?\)/g, '')) });
      });
    });
    K.bundles.forEach(function (b) {
      items.push({ name: b.name, studio: 'Layervia Studio', kind: 'bundle', pkr: b.pkr, usd: b.usd, pitch: b.pitch, features: b.inc, key: norm(b.name) });
    });
    var seen = {};
    return items.filter(function (i) {
      if (i.key.length < 4 || seen[i.key]) return false;
      seen[i.key] = true;
      return true;
    });
  })();

  function itemLine(i) {
    var unit = i.kind === 'plan' ? ' ' + (i.per || 'per month') : '';
    var parts = [i.name + ' (' + i.studio + '): ' + rs(i.pkr) + ' or ' + usd(i.usd) + unit + '.'];
    if (i.delivery) parts.push('Delivery: ' + i.delivery + '.');
    if (i.pitch) parts.push(i.pitch + (/[.!?]$/.test(i.pitch) ? '' : '.'));
    if (i.features && i.features.length) parts.push('Includes: ' + i.features.join(', ') + '.');
    return parts.join(' ');
  }

  var STUDIO_HINTS = [
    ['web', /\b(website|web site|webpage|web page|landing page|link in bio|link page|web app|web portal|business site|custom site|portfolio site|domain|hosting|seo check|speed check|website redesign)\b/],
    ['commerce', /\b(store|stores|shop|shops|ecommerce|e commerce|shopify|online shop|order page|product upload|store theme|theme maker)\b/],
    ['design', /\b(logo|logos|brand identity|branding|brand|graphic design|ui ux|ux|ui design|social media design|social post|social posts|post pack|business card|banner|cover|design system|prototype|figma|product image)\b/],
    ['growth', /\b(marketing|ads|ad campaign|ad account|google ads|facebook ads|instagram|seo|growth|campaign|campaigns|pixel|audit|social media management|lead generation|profile optimization|google business)\b/],
    ['automation', /\b(automation|automate|automated|chatbot|chat bot|bot|bots|workflow|workflows|integration|integrations|api|script|tool|whatsapp auto|auto reply|autoreply|crm|zapier|sheet|sheets|faq bot)\b/],
    ['mobile', /\b(android|mobile app|mobile apps|app development|app developer|google play|play store|play console|apk|ios|iphone|app icon|app screens|app)\b/]
  ];

  function detectStudio(t) {
    for (var i = 0; i < STUDIO_HINTS.length; i++) if (STUDIO_HINTS[i][1].test(t)) return STUDIO_HINTS[i][0];
    return null;
  }
  function studioByKey(key) {
    for (var i = 0; i < K.studios.length; i++) if (K.studios[i].key === key) return K.studios[i];
    return null;
  }
  function reply(text, handoff, showWhatsApp) {
    return { reply: text, handoff: !!handoff, showWhatsApp: !!showWhatsApp, source: 'local' };
  }

  function whatsAppIntent(text) {
    var t = norm(text);
    var asksNumber = /\b(number|num|contact|phone|mobile|whatsapp|whats app|whatsap|wa)\b/.test(t) &&
      /\b(what|whats|which|give|tell|share|send|any|your|the|do you have|can i get|can you give|need|want)\b/.test(t);
    var mentions = /\b(whatsapp|whats app|whatsap)\b/.test(t);
    var asksContact = /\b(contact (you|us|details?|info|information)|how (can|do) i (contact|reach|message|call)|email address|your email|phone number|mobile number|contact number)\b/.test(t);
    var wants = /\b(give me|share|tell me|send me|what is|whats|what's|which is)\b/.test(t) && /\b(your )?(whatsapp|whats app|wa|contact|phone|mobile)( number)?\b/.test(t);
    var service = /\b(bot|chatbot|automation|auto|reply|catalog|api|integration|setup|store|order|service)\b/.test(t);
    if (asksContact || (mentions && !service && (asksNumber || wants || /\b(number|no)\b/.test(t) || t.split(' ').length <= 4))) {
      return reply(CONTACT_ANSWER, false, true);
    }
    return null;
  }
  function humanIntent(text) {
    var t = norm(text);
    if (/\b(human|agent|representative|real person|talk to (someone|a person|a human|your team)|speak to (someone|your team)|call me|phone call|complaint|complain)\b/.test(t)) {
      return reply(HUMAN_ANSWER, true, true);
    }
    return null;
  }
  function direct(text) { return whatsAppIntent(text) || humanIntent(text); }

  function packageAnswer(text) {
    var t = norm(text);
    var hits = ITEMS.filter(function (i) { return t.indexOf(i.key) !== -1; })
      .sort(function (a, b) { return b.key.length - a.key.length; })
      .slice(0, 3);
    if (!hits.length) return null;
    return reply(hits.map(itemLine).join('\n\n') + '\n\nFinal price is confirmed in writing after we agree the scope.', false, false);
  }

  function studioAnswer(text, key) {
    var s = studioByKey(key);
    if (!s) return null;
    var t = norm(text);
    var priceIntent = /\b(price|prices|pricing|cost|costs|how much|rates?|charges?|budget|fees?|packages?|plans?|quote)\b/.test(t);
    var timeIntent = /\b(delivery|deliver|turnaround|how long|days|weeks|timeline|duration)\b/.test(t);
    var from = s.from ? ' Starting from ' + s.from.pack + ': ' + rs(s.from.pkr) + ' or ' + usd(s.from.usd) + '.' : '';
    var link = '\n\nFull rate card: ' + (SITE + '/' + s.key + '/pricing.html');
    if (priceIntent) {
      var lines = s.packages.slice(0, 6).map(function (p) {
        return '- ' + p.name + ': ' + rs(p.pkr) + ' or ' + usd(p.usd) + (p.delivery ? ' (' + p.delivery + ')' : '');
      });
      var more = s.packages.length > 6 ? '\n…and ' + (s.packages.length - 6) + ' more packages.' : '';
      return reply(s.name + '\n' + s.summary + '\n' + from + '\n\nPackages:\n' + lines.join('\n') + more + link, false, false);
    }
    if (timeIntent) {
      var rows = s.packages.map(function (p) { return '- ' + p.name + ': ' + (p.delivery || 'timeline agreed in writing'); });
      return reply(s.name + ' delivery times:\n' + rows.join('\n') + link, false, false);
    }
    var sample = s.packages.slice(0, 4).map(function (p) { return p.name + ' (' + rs(p.pkr) + ' / ' + usd(p.usd) + ')'; }).join(', ');
    return reply(s.name + ' — ' + s.tagline + '\n' + s.summary + '\n' + from + '\nPopular options: ' + sample + '.' + link, false, false);
  }

  function faqMatch(text) {
    var stop = { what: 1, which: 1, does: 1, do: 1, you: 1, your: 1, can: 1, the: 1, and: 1, for: 1, with: 1, have: 1, how: 1, are: 1, is: 1, it: 1, in: 1, to: 1, of: 1, i: 1, we: 1, my: 1, me: 1, on: 1, at: 1, about: 1, from: 1, this: 1, that: 1, help: 1, please: 1 };
    var words = norm(text).split(' ').filter(function (w) { return w.length > 3 && !stop[w]; });
    var best = null;
    K.faqs.forEach(function (faq) {
      var qWords = {};
      norm(faq.q).split(' ').forEach(function (w) { if (w.length > 3 && !stop[w]) qWords[w] = 1; });
      var score = 0, used = {};
      words.forEach(function (w) { if (!used[w] && qWords[w]) { used[w] = 1; score++; } });
      if (score >= 2 && (!best || score > best.score)) best = { score: score, faq: faq };
    });
    return best ? reply(best.faq.a, false, false) : null;
  }

  function answer(text) {
    var d = direct(text);
    if (d) return d;
    var t = norm(text);
    if (!t) return reply(FALLBACK_ANSWER, true, true);

    if (/\b(care plans?|maintenance plans?|support plans?|monthly plans?|after launch)\b/.test(t)) {
      var planRows = [];
      K.studios.forEach(function (s) {
        s.plans.forEach(function (p) { planRows.push('- ' + p.name + ' (' + s.name + '): ' + rs(p.pkr) + ' or ' + usd(p.usd) + ' ' + (p.per || 'per month')); });
      });
      return reply('Monthly care and support plans:\n' + planRows.join('\n'), false, false);
    }

    var pkg = packageAnswer(text);
    if (pkg) return pkg;

    if (/^(hi|hello|hey|salam|salaam|assalam o alaikum|assalamualaikum|good (morning|afternoon|evening)|aoa)\b/.test(t)) {
      return reply('Hello! I am the Layervia Studio assistant. Ask me about our six studios, prices, delivery times, payment plans or the client portal.', false, false);
    }
    if (/\b(thank|thanks|shukriya|great|awesome|perfect)\b/.test(t) && t.split(' ').length <= 5) {
      return reply("You're welcome. If you need anything else, message us on WhatsApp at " + WHATSAPP + '.', false, true);
    }

    var studioKey = detectStudio(t);
    var priceIntent = /\b(price|prices|pricing|cost|costs|how much|rates?|charges?|budget|fees?|quote|estimate)\b/.test(t);

    if (/\b(pay|payment|payments|paying|instalment|instalments|installment|installments|jazzcash|easypaisa|bank transfer|wise|payoneer|advance|deposit|emi|monthly payment)\b/.test(t) && !studioKey) {
      var pkLines = K.paymentPlans.pk.map(function (r) { return '- ' + r[0] + ': ' + r[1]; }).join('\n');
      return reply('Payment methods (manual for now): ' + K.paymentMethods.join(', ') + '.\nPayment plans in PKR:\n' + pkLines +
        '\n\nPayment details are shown to signed-in clients in the portal: ' + SITE + '/app/invoices/\nNever share card numbers or wallet PINs with anyone.', false, false);
    }

    if (studioKey) {
      var sa = studioAnswer(text, studioKey);
      if (sa) return sa;
    }

    if (!priceIntent && /\b(services|what do you do|what can you do|what do you offer|what you offer|your studios|which studio|which studios|the six studios|six services)\b/.test(t)) {
      var list = K.studios.map(function (s) {
        return '- ' + s.name + ': ' + s.summary + (s.from ? ' From ' + rs(s.from.pkr) + ' / ' + usd(s.from.usd) + '.' : '');
      }).join('\n');
      return reply('Layervia Studio has six studios under one roof:\n' + list + '\n\nSee all studios: ' + SITE + '/studios.html', false, false);
    }

    if (priceIntent) {
      var lines = K.studios.map(function (s) {
        return '- ' + s.name + ': from ' + (s.from ? s.from.pack + ' ' + rs(s.from.pkr) + ' / ' + usd(s.from.usd) : 'ask us');
      });
      var bundles = K.bundles.map(function (b) { return '- ' + b.name + ': ' + rs(b.pkr) + ' or ' + usd(b.usd); }).join('\n');
      return reply('Each studio has mini services, core packages and premium work. Starting prices:\n' + lines.join('\n') +
        '\n\nBundles:\n' + bundles + '\n\nFull rate cards: ' + SITE + '/pricing.html. Final price is confirmed in writing after we agree the scope.', false, false);
    }

    if (/\b(bundle|bundles|combo|package deal|discount|all in one)\b/.test(t)) {
      var bl = K.bundles.map(function (b) {
        return '- ' + b.name + ' (' + rs(b.pkr) + ' or ' + usd(b.usd) + '): ' + b.pitch + ' Includes: ' + b.inc.join(', ') + '.';
      }).join('\n');
      return reply('Bundles combine several studios:\n' + bl + '\n\nSee ' + SITE + '/pricing.html', false, false);
    }

    if (/\b(process|how it works|how do you work|steps|get started|start a project|begin|workflow of project)\b/.test(t)) {
      return reply('Our process:\n' + K.process.map(function (x, i) { return (i + 1) + '. ' + x; }).join('\n') +
        '\n\nYou get a free quote on the contact page: ' + SITE + '/contact.html', false, false);
    }

    if (/\b(founder|ceo|who (runs|owns|started|is behind)|who made|owner|nyvrah)\b/.test(t)) {
      return reply('Layervia Studio is founder-led. The founder and CEO is known as Nyvrah R. The studio shares no photo of the founder — "No face, only the work." Read more: ' + SITE + '/founder.html', false, false);
    }

    if (/\b(who are you|what is layervia|about layervia|about you|where are you|location|based|office|address|lahore|pakistan|do you work (abroad|international|outside))\b/.test(t)) {
      return reply(K.about + '\nBased in ' + K.location + '. We work with clients in Pakistan and abroad (PKR and USD rate cards).', false, false);
    }

    if (/\b(portal|account|sign ?up|signup|register|login|log in|dashboard|track (my )?project|my invoice|my project|client area)\b/.test(t)) {
      return reply('Clients can create a free account in the client portal to track project progress, send messages, upload files and submit payment proof.\nSign up: ' + SITE + '/app/signup/\nLog in: ' + SITE + '/app/login/', false, false);
    }

    if (/\b(guarantee|results|refund|money back)\b/.test(t)) {
      return reply('We guarantee clear scope and careful work, not sales or rankings. Terms are confirmed in writing, and you see a preview before launch.', false, false);
    }

    var faq = faqMatch(text);
    if (faq) return faq;

    if (studioKey) {
      var again = studioAnswer(text, studioKey);
      if (again) return again;
    }
    return reply(FALLBACK_ANSWER, true, true);
  }

  window.LV_BRAIN = {
    answer: answer,
    direct: direct,
    WHATSAPP: WHATSAPP,
    WA_URL: WA_URL,
    CONTACT_ANSWER: CONTACT_ANSWER,
    FALLBACK_ANSWER: FALLBACK_ANSWER
  };
})();
