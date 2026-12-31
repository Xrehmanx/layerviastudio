/* Neon client for the portal. Uses Managed Better Auth (cookies) and the Data API.
   The SDK is loaded from esm.sh because the site has no build step. */
(function () {
  window.LV = window.LV || {};
  var LV = window.LV;

  LV.cfg = function () { return window.LV_CFG ? window.LV_CFG() : { ok: false, authUrl: '', dataApiUrl: '', functions: {} }; };
  LV.client = null;
  var loading = null;

  LV.getClient = function () {
    if (LV.client) return Promise.resolve(LV.client);
    if (loading) return loading;
    var c = LV.cfg();
    if (!c.ok) return Promise.resolve(null);
    loading = import('https://esm.sh/@neon/neon-js@0.10.5/supabase').then(function (mod) {
      LV.client = mod.createClient({
        auth: { url: c.authUrl },
        dataApi: { url: c.dataApiUrl }
      });
      return LV.client;
    }).catch(function (err) {
      loading = null;
      console.error('Neon SDK load failed:', err);
      return null;
    });
    return loading;
  };

  LV.notConfigured = function (container) {
    var html = '<div class="alert err show">The portal is not connected yet. Add your Neon Auth and Data API URLs in <code>assets/lv-config.js</code>. See <strong>GUIDE.md</strong> for the setup steps.</div>';
    if (container) container.innerHTML = html;
  };

  LV.functions = function (name) {
    var c = LV.cfg();
    return (c.functions && c.functions[name]) || '';
  };

  // Returns a fresh Neon Auth JWT for calling Neon Functions (the session token is short-lived).
  LV.authToken = async function (force) {
    var sb = await LV.getClient();
    if (!sb) return null;
    try {
      var res = await sb.auth.getSession(force === false ? undefined : { forceFetch: true });
      var session = res && res.data ? res.data.session : null;
      return session && session.access_token ? session.access_token : null;
    } catch (e) {
      return null;
    }
  };

  // Calls a Neon Function. Returns the parsed JSON on success; throws Error with .status/.code on failure.
  LV.callFunction = async function (name, opts) {
    opts = opts || {};
    var url = LV.functions(name);
    if (!url) throw new Error('The portal is not configured yet. See GUIDE.md.');
    var headers = { 'Accept': 'application/json' };
    if (opts.auth !== false) {
      var token = await LV.authToken();
      if (!token) {
        var unauth = new Error('Your session expired. Please log in again.');
        unauth.status = 401;
        unauth.code = 'unauthorized';
        throw unauth;
      }
      headers.Authorization = 'Bearer ' + token;
    }
    var body;
    if (opts.formData) {
      body = opts.formData;
    } else {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(opts.json || {});
    }
    var res;
    try {
      res = await fetch(url, { method: 'POST', headers: headers, body: body });
    } catch (netErr) {
      throw new Error('Could not reach the server. Check your connection and try again.');
    }
    var data = {};
    try { data = await res.json(); } catch (e) { /* empty body */ }
    if (!res.ok || !data || data.ok === false) {
      var err = new Error((data && data.error) || 'The request failed. Please try again.');
      err.status = res.status;
      err.code = data && data.code;
      throw err;
    }
    return data;
  };

  // Private file helpers (Neon Object Storage through the files function).
  LV.storage = {
    sign: async function (bucket, paths) {
      var list = (paths || []).filter(Boolean);
      var map = {};
      if (!list.length) return map;
      var data = await LV.callFunction('files', { json: { action: 'sign', bucket: bucket, paths: list } });
      return data.urls || map;
    },
    signOne: async function (bucket, path) {
      var map = await LV.storage.sign(bucket, [path]);
      return map[path] || '';
    },
    uploadProjectFile: async function (projectId, file) {
      var fd = new FormData();
      fd.append('project_id', projectId);
      fd.append('file', file, file.name || 'file');
      var data = await LV.callFunction('files', { formData: fd });
      return data.file;
    }
  };
})();
