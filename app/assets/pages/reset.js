(function () {
  LV.mountHeader({ minimal: true });
  LV.mountFooter();

  (async function () {
    var sb = await LV.getClient();
    var box = LV.qs('#authBox');
    if (!sb) { LV.notConfigured(box); return; }

    var alertEl = LV.qs('#authAlert');
    var waiting = LV.qs('#resetWaiting');
    var form = LV.qs('#resetForm');
    var doneBox = LV.qs('#resetDone');
    var btn = LV.qs('#submitBtn');

    // Better Auth password reset links bring the user back with ?token=...
    var token = LV.qa('token') || LV.qa('reset_token');

    function showForm() {
      waiting.hidden = true;
      form.hidden = false;
      var input = LV.qs('#password');
      if (input) input.focus();
    }
    function showInvalid() {
      waiting.innerHTML =
        '<div class="state err"><strong>This reset link is invalid or expired.</strong><br>Please request a new one.' +
        '<div class="p-mt-sm"><a class="btn small" href="/app/forgot/">Request a new link</a></div></div>';
    }

    if (token) showForm();
    else showInvalid();

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      LV.clearAlert(alertEl);
      var p1 = LV.qs('#password').value;
      var p2 = LV.qs('#password2').value;
      if (p1.length < 10) { LV.alert(alertEl, 'err', 'Your password must be at least 10 characters.'); return; }
      if (p1 !== p2) { LV.alert(alertEl, 'err', 'The two passwords do not match.'); return; }

      LV.setBusy(btn, true, 'Updating...');
      try {
        var better = sb.auth.getBetterAuthInstance ? sb.auth.getBetterAuthInstance() : null;
        if (!better || !better.resetPassword) throw new Error('Password reset is not available right now.');
        var res = await better.resetPassword({ newPassword: p1, token: token });
        LV.setBusy(btn, false);
        if (res && res.error) {
          var raw = String(res.error.message || '');
          var msg = /expired|invalid/i.test(raw)
            ? 'This reset link is invalid or expired. Please request a new link.'
            : 'Could not update the password. Please try again or request a new link.';
          LV.alert(alertEl, 'err', LV.esc(msg));
          return;
        }
        form.reset();
        form.hidden = true;
        doneBox.hidden = false;
        doneBox.innerHTML = '<strong>Password updated.</strong> <a href="/app/login/?msg=reset">Log in with your new password</a>.';
        LV.alert(alertEl, 'ok', '<strong>Password updated.</strong>');
      } catch (err) {
        LV.setBusy(btn, false);
        LV.alert(alertEl, 'err', LV.esc(LV.errText(err, 'Could not reach the server. Please try again.')));
      }
    });
  })();
})();
