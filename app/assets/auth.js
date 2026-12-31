/* Layervia portal: session guards and sign out (Neon Managed Better Auth). */
(function () {
  window.LV = window.LV || {};
  var LV = window.LV;

  LV.toLogin = function () {
    var here = location.pathname + location.search;
    location.replace('/app/login/?next=' + encodeURIComponent(here));
  };

  function displayName(user) {
    var meta = (user && user.user_metadata) || {};
    return String(meta.displayName || meta.name || (user && user.name) || '').trim().slice(0, 120);
  }
  LV.displayName = displayName;

  // Returns { sb, session, user, profile } or null (after redirecting to login).
  LV.requireAuth = async function () {
    var sb = await LV.getClient();
    if (!sb) {
      // The portal is not connected yet. The login page shows the setup notice.
      location.replace('/app/login/');
      return null;
    }
    var res = await sb.auth.getSession({ forceFetch: true });
    var session = res && res.data ? res.data.session : null;
    if (!session) {
      LV.toLogin();
      return null;
    }
    var user = session.user || null;
    if (!user) {
      var userRes = await sb.auth.getUser();
      user = userRes && userRes.data ? userRes.data.user : null;
    }
    if (!user) {
      LV.toLogin();
      return null;
    }

    var selectCols = 'id, full_name, business_name, phone, country, role, created_at';
    var profRes = await sb.from('profiles').select(selectCols).eq('id', user.id).maybeSingle();
    if (profRes.error) throw profRes.error;
    var profile = profRes.data || null;

    // Profiles are created lazily (there is no trigger in neon_auth).
    if (!profile) {
      var name = displayName(user);
      try {
        var ins = await sb.from('profiles').insert({ id: user.id, full_name: name }).select(selectCols).single();
        if (!ins.error && ins.data) profile = ins.data;
      } catch (e) { /* fall through */ }
      if (!profile) {
        var again = await sb.from('profiles').select(selectCols).eq('id', user.id).maybeSingle();
        if (!again.error && again.data) profile = again.data;
      }
    }
    if (!profile) {
      profile = { id: user.id, full_name: displayName(user), business_name: '', phone: '', country: '', role: 'client', created_at: user.created_at || null };
    }
    return { sb: sb, session: session, user: user, profile: profile };
  };

  LV.signOut = async function () {
    var sb = await LV.getClient();
    try { if (sb) await sb.auth.signOut(); } catch (e) { /* ignore */ }
    try { localStorage.removeItem('lv_signed_in'); } catch (e) {}
    location.replace('/app/login/');
  };

  LV.redirectAfterAuth = function () {
    location.replace(LV.next());
  };
})();
