(function () {
  var root = LV.qs('#profileRoot');
  var alertEl = LV.qs('#alertBox');
  LV.mountFooter();
  LV.mountHeader({ minimal: true });

  (async function () {
    var ctx;
    try {
      ctx = await LV.requireAuth();
    } catch (err) {
      LV.state(root, 'err', 'Could not load your account. ' + LV.esc(LV.errText(err)));
      return;
    }
    if (!ctx) return;
    var sb = ctx.sb, user = ctx.user, profile = ctx.profile;
    LV.mountHeader({ active: 'profile', profile: profile });

    root.innerHTML =
      '<div class="p-grid two">' +
        '<div class="p-card"><h2>Your details</h2>' +
          '<form id="profileForm" novalidate><div class="p-stack">' +
            '<div class="field"><label for="email">Email</label><input id="email" type="email" readonly value="' + LV.esc(user.email || '') + '"><span class="hint">Ask the studio if you need to change your email.</span></div>' +
            '<div class="field"><label for="fullName">Full name</label><input id="fullName" maxlength="120" autocomplete="name" value="' + LV.esc(profile.full_name || '') + '"></div>' +
            '<div class="field"><label for="businessName">Business name (optional)</label><input id="businessName" maxlength="160" autocomplete="organization" value="' + LV.esc(profile.business_name || '') + '"></div>' +
            '<div class="field"><label for="phone">Phone (optional)</label><input id="phone" maxlength="40" autocomplete="tel" value="' + LV.esc(profile.phone || '') + '"></div>' +
            '<div class="field"><label for="country">Country (optional)</label><input id="country" maxlength="80" autocomplete="country-name" value="' + LV.esc(profile.country || '') + '"></div>' +
            '<button class="btn" type="submit" id="saveBtn">Save profile</button>' +
          '</div></form>' +
        '</div>' +
        '<div class="p-stack">' +
          '<div class="p-card"><h2>Change password</h2>' +
            '<form id="passwordForm" novalidate><div class="p-stack">' +
              '<div class="field"><label for="currentPassword">Current password</label><input id="currentPassword" type="password" autocomplete="current-password"></div>' +
              '<div class="field"><label for="newPassword">New password</label><input id="newPassword" type="password" autocomplete="new-password" minlength="10"><span class="hint">At least 10 characters. Use a phrase you do not use on other sites.</span></div>' +
              '<div class="field"><label for="newPassword2">Confirm new password</label><input id="newPassword2" type="password" autocomplete="new-password" minlength="10"></div>' +
              '<button class="btn ghost" type="submit" id="pwBtn">Update password</button>' +
            '</div></form>' +
          '</div>' +
          '<div class="p-card"><h2>Account</h2>' +
            '<p class="p-small">Role: ' + LV.esc(LV.ROLE[profile.role] || profile.role) + '<br>Member since: ' + LV.esc(LV.date(profile.created_at || user.created_at)) + '</p>' +
            '<button class="btn danger small" type="button" id="signOutBtn">Sign out</button>' +
          '</div>' +
        '</div>' +
      '</div>';

    LV.qs('#profileForm').addEventListener('submit', async function (e) {
      e.preventDefault();
      LV.clearAlert(alertEl);
      var btn = LV.qs('#saveBtn');
      var payload = {
        full_name: LV.qs('#fullName').value.trim().slice(0, 120),
        business_name: LV.qs('#businessName').value.trim().slice(0, 160),
        phone: LV.qs('#phone').value.trim().slice(0, 40),
        country: LV.qs('#country').value.trim().slice(0, 80)
      };
      if (payload.full_name.length < 2) { LV.alert(alertEl, 'err', 'Please enter your full name.'); return; }
      LV.setBusy(btn, true, 'Saving...');
      try {
        var res = await sb.from('profiles').update(payload).eq('id', user.id).select('id, full_name, business_name, phone, country, role').single();
        LV.setBusy(btn, false);
        if (res.error) throw res.error;
        profile = Object.assign({}, profile, res.data);
        LV.alert(alertEl, 'ok', 'Profile saved.');
      } catch (err) {
        LV.setBusy(btn, false);
        LV.alert(alertEl, 'err', LV.esc(LV.errText(err, 'Could not save your profile. Please try again.')));
      }
    });

    LV.qs('#passwordForm').addEventListener('submit', async function (e) {
      e.preventDefault();
      LV.clearAlert(alertEl);
      var btn = LV.qs('#pwBtn');
      var cur = LV.qs('#currentPassword').value;
      var p1 = LV.qs('#newPassword').value;
      var p2 = LV.qs('#newPassword2').value;
      if (!cur) { LV.alert(alertEl, 'err', 'Please enter your current password.'); return; }
      if (p1.length < 10) { LV.alert(alertEl, 'err', 'Your new password must be at least 10 characters.'); return; }
      if (p1 !== p2) { LV.alert(alertEl, 'err', 'The two passwords do not match.'); return; }
      LV.setBusy(btn, true, 'Updating...');
      try {
        var better = sb.auth.getBetterAuthInstance ? sb.auth.getBetterAuthInstance() : null;
        if (!better || !better.changePassword) throw new Error('Password change is not available right now.');
        var res = await better.changePassword({ currentPassword: cur, newPassword: p1, revokeOtherSessions: false });
        LV.setBusy(btn, false);
        if (res && res.error) {
          var raw = String(res.error.message || '');
          var msg = /current password|incorrect/i.test(raw) ? 'Your current password is not correct.' : (/should be different|same/i.test(raw) ? 'Choose a password that is different from your old one.' : 'Could not update the password. Please try again.');
          LV.alert(alertEl, 'err', LV.esc(msg));
          return;
        }
        LV.qs('#passwordForm').reset();
        LV.alert(alertEl, 'ok', 'Password updated.');
      } catch (err) {
        LV.setBusy(btn, false);
        LV.alert(alertEl, 'err', LV.esc(LV.errText(err, 'Could not update the password. Please try again.')));
      }
    });

    LV.qs('#signOutBtn').addEventListener('click', function () { LV.signOut(); });
  })();
})();
