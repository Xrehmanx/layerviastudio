/* Layervia public settings (Neon).
   These values are public and safe in the browser. Never put secret keys here.
   Source: the linked Neon branch (production). Re-run "neon env pull" to check URLs. */
window.LV_CONFIG = {
  neonAuthUrl: "https://ep-steep-hall-brxen6ye.neonauth.c-6.ap-southeast-1.aws.neon.tech/neondb/auth",
  neonDataApiUrl: "https://ep-steep-hall-brxen6ye.apirest.c-6.ap-southeast-1.aws.neon.tech/neondb/rest/v1",
  functions: {
    lead: "https://br-calm-silence-bry9tc4u-submitlead.compute.c-6.ap-southeast-1.aws.neon.tech/",
    chat: "https://br-calm-silence-bry9tc4u-chat.compute.c-6.ap-southeast-1.aws.neon.tech/",
    paymentProof: "https://br-calm-silence-bry9tc4u-paymentproof.compute.c-6.ap-southeast-1.aws.neon.tech/",
    adminApi: "https://br-calm-silence-bry9tc4u-adminapi.compute.c-6.ap-southeast-1.aws.neon.tech/",
    files: "https://br-calm-silence-bry9tc4u-files.compute.c-6.ap-southeast-1.aws.neon.tech/"
  },
  turnstileSiteKey: "YOUR_TURNSTILE_SITE_KEY"    // optional until Cloudflare Turnstile is set up
};

window.LV_CFG = function () {
  var c = window.LV_CONFIG || {};
  var authUrl = String(c.neonAuthUrl || '').trim().replace(/\/+$/, '');
  var dataUrl = String(c.neonDataApiUrl || '').trim().replace(/\/+$/, '');
  var fns = c.functions || {};
  var ts = String(c.turnstileSiteKey || '').trim();
  var ok = /^https:\/\/[a-z0-9.-]+\/.*\/auth$/i.test(authUrl) &&
    /^https:\/\/[a-z0-9.-]+\/.*\/rest\/v1$/i.test(dataUrl) &&
    !/YOUR_|PASTE/i.test(authUrl + dataUrl);
  var tsOk = !!ts && !/YOUR_|PASTE/i.test(ts) && /^[A-Za-z0-9_-]{10,}$/.test(ts);
  return {
    ok: ok,
    authUrl: authUrl,
    dataApiUrl: dataUrl,
    url: authUrl,
    key: '',
    functions: {
      lead: String(fns.lead || '').trim(),
      chat: String(fns.chat || '').trim(),
      paymentProof: String(fns.paymentProof || '').trim(),
      adminApi: String(fns.adminApi || '').trim(),
      files: String(fns.files || '').trim()
    },
    turnstile: tsOk ? ts : ''
  };
};
