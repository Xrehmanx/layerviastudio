(function () {
  LV.mountHeader({ minimal: true });
  LV.mountFooter();

  (async function () {
    var sb = await LV.getClient();
    var box = LV.qs('#authBox');
    if (!sb) { LV.notConfigured(box); return; }

    var alertEl = LV.qs('#authAlert');
    var form = LV.qs('#loginForm');
    var btn = LV.qs('#submitBtn');
    var googleBtn = LV.qs('#googleBtn');

    var msg = LV.qa('msg');
    if (msg === 'verified') LV.alert(alertEl, 'ok', 'Your email is verified. Log in to continue.');
    else if (msg === 'reset') LV.alert(alertEl, 'ok', 'Your password was updated. Log in with your new password.');
    else if (msg === 'signedout') LV.alert(alertEl, 'info', 'You have been signed out.');

    // If already signed in, go on to the requested page.
    try {
      var res = await sb.auth.getSession();
      if (res && res.data && res.data.session) { location.replace(LV.next()); return; }
    } catch (e) { /* ignore */ }

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      LV.clearAlert(alertEl);
      var email = LV.qs('#email').value.trim().toLowerCase();
      var password = LV.qs('#password').value;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { LV.alert(alertEl, 'err', 'Please enter a valid email address.'); return; }
      if (!password) { LV.alert(alertEl, 'err', 'Please enter your password.'); return; }

      LV.setBusy(btn, true, 'Logging in...');
      try {
        var res = await sb.auth.signInWithPassword({ email: email, password: password });
        if (res.error) {
          LV.setBusy(btn, false);
          var raw = String(res.error.message || '');
          if (/rate|too many/i.test(raw)) LV.alert(alertEl, 'err', 'Too many attempts. Please wait a few minutes and try again.');
          else if (/verify|verification/i.test(raw)) LV.alert(alertEl, 'err', 'Please verify your email first, then log in again.');
          else LV.alert(alertEl, 'err', 'Email or password is incorrect. You can <a href="/app/forgot/">reset your password</a> if you forgot it.');
          return;
        }
        location.replace(LV.next());
      } catch (err) {
        LV.setBusy(btn, false);
        LV.alert(alertEl, 'err', LV.esc(LV.errText(err, 'Could not reach the server. Please try again.')));
      }
    });

    googleBtn.addEventListener('click', async function () {
      LV.clearAlert(alertEl);
      try {
        var res = await sb.auth.signInWithOAuth({
          provider: 'google',
          options: { redirectTo: location.origin + LV.next() }
        });
        if (res && res.error) LV.alert(alertEl, 'err', 'Could not start Google sign-in. Please try again or use email.');
      } catch (err) {
        LV.alert(alertEl, 'err', 'Could not start Google sign-in. Please try again or use email.');
      }
    });
  })();
})();
