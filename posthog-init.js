// Initializes PostHog for this static site.
(function initPostHog() {
  const token = window.POSTHOG_KEY;
  if (!token) return;

  const apiHost = window.POSTHOG_HOST || 'https://us.i.posthog.com';
  const defaults = window.POSTHOG_DEFAULTS || '2026-01-30';

  (function (t, e) {
    let o;
    let n;
    let p;
    let r;
    if (e.__SV) return;
    window.posthog = e;
    e._i = [];
    e.init = function (i, s, a) {
      function g(target, key) {
        const parts = key.split('.');
        if (parts.length === 2) {
          target = target[parts[0]];
          key = parts[1];
        }
        target[key] = function () {
          target.push([key].concat(Array.prototype.slice.call(arguments, 0)));
        };
      }

      p = t.createElement('script');
      p.type = 'text/javascript';
      p.async = true;
      p.crossOrigin = 'anonymous';
      p.src = `${s.api_host.replace('.i.posthog.com', '-assets.i.posthog.com')}/static/array.js`;
      r = t.getElementsByTagName('script')[0];
      r.parentNode.insertBefore(p, r);

      const user = a !== undefined ? (e[a] = []) : e;
      if (a === undefined) a = 'posthog';
      user.people = user.people || [];
      user.toString = function (isArray) {
        let str = 'posthog';
        if (a !== 'posthog') str += `.${a}`;
        if (!isArray) str += ' (stub)';
        return str;
      };
      user.people.toString = function () {
        return `${user.toString(1)}.people (stub)`;
      };

      o =
        'init capture register register_once register_for_session unregister unregister_for_session reset people.set people.set_once people.unset people.increment people.append people.union people.track_charge people.clear_charges people.delete_user people.remove_group people.set person.set person.set_once person.unset person.increment person.append person.union person.track_charge person.clear_charges person.delete_user person.remove_group group.set group.set_once group.unset group.increment group.append group.union group.remove alias set_config startSessionRecording stopSessionRecording'.split(
          ' ',
        );
      for (n = 0; n < o.length; n += 1) g(user, o[n]);
      e._i.push([i, s, a]);
    };
    e.__SV = 1;
  })(document, window.posthog || []);

  window.posthog.init(token, {
    api_host: apiHost,
    defaults,
    capture_pageview: true,
    capture_pageleave: true,
  });
})();
