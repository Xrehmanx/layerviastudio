(function () {
  LV.mountHeader({ minimal: true });
  LV.mountFooter();

  (async function () {
    var sb = await LV.getClient();
    var box = LV.qs('#authBox');
    if (!sb) { LV.notConfigured(box); return; }

    var alertEl = LV.qs('#authAlert');
    var waiting = LV.qs('#verifyWaiting');
    var doneBox = LV.qs('#verifyDone');
    var resendForm = LV.qs('#resendForm');
    var resendBtn = LV.qs('#resendBtn');
    var resendAlert = LV.qs('#resendAlert');
    var resendEmail = LV.qs('#resendEmail');

    function showDone() {
      waiting.hidden = true;
      doneBox.hidden = false;
      LV.alert(alertEl, 'ok', '<strong>You are signed in.</strong> Open your <a href="/app/">dashboard</a>.');
    }

    try {
      var res = await sb.auth.getSession();
      if (res && res.data && res.data.session) showDone();
    } catch (e) { /* stay on the waiting panel */ }

    resendForm.addEventListener('submit', async function (e) {
      e.preventDefault();
      LV.clearAlert(resendAlert);
      var email = resendEmail.value.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
        LV.alert(resendAlert, 'err', 'Please enter a valid email address.');
        return;
      }
      LV.setBusy(resendBtn, true, 'Sending...');
      try {
        var better = sb.auth.getBetterAuthInstance ? sb.auth.getBetterAuthInstance() : null;
        if (better && better.sendVerificationEmail) {
          await better.sendVerificationEmail({ email: email, callbackURL: location.origin + '/app/verify/' });
        }
      } catch (err) { /* always show the same message */ }
      LV.setBusy(resendBtn, false);
      LV.alert(resendAlert, 'ok', 'If that email needs verification, we sent a new message. Check your inbox and spam folder.');
    });
  })();
})();
