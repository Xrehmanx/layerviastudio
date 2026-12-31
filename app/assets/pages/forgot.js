(function () {
  LV.mountHeader({ minimal: true });
  LV.mountFooter();

  (async function () {
    var sb = await LV.getClient();
    var box = LV.qs('#authBox');
    if (!sb) { LV.notConfigured(box); return; }

    var alertEl = LV.qs('#authAlert');
    var form = LV.qs('#forgotForm');
    var btn = LV.qs('#submitBtn');

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      LV.clearAlert(alertEl);
      var email = LV.qs('#email').value.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { LV.alert(alertEl, 'err', 'Please enter a valid email address.'); return; }

      LV.setBusy(btn, true, 'Sending...');
      try {
        // The response is always the same, so nobody can learn whether an email is registered.
        await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + '/app/reset/' });
      } catch (err) { /* same message below */ }
      LV.setBusy(btn, false);
      form.reset();
      LV.alert(alertEl, 'ok', 'If an account exists for that email, we sent a password reset link. Check your inbox and spam folder.');
    });
  })();
})();
