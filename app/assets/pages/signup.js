(function () {
  LV.mountHeader({ minimal: true });
  LV.mountFooter();

  (async function () {
    var sb = await LV.getClient();
    var box = LV.qs('#authBox');
    if (!sb) { LV.notConfigured(box); return; }

    var alertEl = LV.qs('#authAlert');
    var form = LV.qs('#signupForm');
    var btn = LV.qs('#submitBtn');
    var googleBtn = LV.qs('#googleBtn');

    function validEmail(v) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v); }

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      LV.clearAlert(alertEl);
      var name = LV.qs('#fullName').value.trim();
      var email = LV.qs('#email').value.trim().toLowerCase();
      var password = LV.qs('#password').value;
      var password2 = LV.qs('#password2').value;

      if (name.length < 2) { LV.alert(alertEl, 'err', 'Please enter your full name.'); return; }
      if (!validEmail(email)) { LV.alert(alertEl, 'err', 'Please enter a valid email address.'); return; }
      if (password.length < 10) { LV.alert(alertEl, 'err', 'Your password must be at least 10 characters.'); return; }
      if (password !== password2) { LV.alert(alertEl, 'err', 'The two passwords do not match.'); return; }

      LV.setBusy(btn, true, 'Creating account...');
      try {
        var res = await sb.auth.signUp({
          email: email,
          password: password,
          options: {
            data: { displayName: name.slice(0, 120), full_name: name.slice(0, 120) },
            emailRedirectTo: location.origin + '/app/verify/'
          }
        });
        LV.setBusy(btn, false);
        if (res.error) {
          var raw = String(res.error.message || '');
          var msg = /rate|too many|security purposes/i.test(raw)
            ? 'Too many attempts. Please wait a few minutes and try again.'
            : (/exist/i.test(raw) ? 'An account with this email already exists. Try logging in or resetting your password.' : 'We could not create the account right now. Please check your details and try again.');
          LV.alert(alertEl, 'err', LV.esc(msg));
          return;
        }
        if (res.data && res.data.session) {
          location.replace(LV.next());
          return;
        }
        form.reset();
        LV.alert(alertEl, 'ok',
          '<strong>Account created.</strong> You can now <a href="/app/login/">log in</a>. ' +
          'If this email needs verification, check your inbox first.');
      } catch (err) {
        LV.setBusy(btn, false);
        LV.alert(alertEl, 'err', LV.esc(LV.errText(err, 'Could not reach the server. Please try again.')));
      }
    });

    googleBtn.addEventListener('click', async function () {
      LV.clearAlert(alertEl);
      var redirectTo = location.origin + LV.next();
      try {
        var res = await sb.auth.signInWithOAuth({
          provider: 'google',
          options: { redirectTo: redirectTo }
        });
        if (res && res.error) LV.alert(alertEl, 'err', 'Could not start Google sign-in. Please try again or use email.');
      } catch (err) {
        LV.alert(alertEl, 'err', 'Could not start Google sign-in. Please try again or use email.');
      }
    });
  })();
})();
