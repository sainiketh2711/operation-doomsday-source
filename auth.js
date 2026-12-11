/*
 * Sign-in helper shared by portal.html and admin.html.
 *  - Production: email + password handled in our own page through the Cognito API (sign in, sign up,
 *    verification code, password reset). Google, when enabled, uses the Cognito OAuth code + PKCE flow.
 *  - Local dev (auth-config.js says mode:'dev'): a fake dev login so the app can be tried without AWS.
 * Tokens live in localStorage; the API is called with the Cognito ID token.
 */
(() => {
  const cfg = window.AUTH_CONFIG || { mode: 'dev' };
  const KEY = 'od_auth_v1';
  const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const parseJwt = t => { try { return JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); } catch { return {}; } };
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
  const write = v => v ? localStorage.setItem(KEY, JSON.stringify(v)) : localStorage.removeItem(KEY);
  const redirectUri = () => location.origin + location.pathname;

  // Direct calls to the Cognito API (no redirect, no hosted page): sign in, sign up, verify, reset.
  const region = cfg.region || ((cfg.domain || '').match(/\.auth\.([a-z0-9-]+)\.amazoncognito/) || [])[1] || 'ap-southeast-2';
  const FRIENDLY = {
    NotAuthorizedException: 'Incorrect email or password.',
    UserNotFoundException: 'Incorrect email or password.',
    UsernameExistsException: 'An account with this email already exists. Sign in instead.',
    CodeMismatchException: 'That code is not right. Check the latest email and try again.',
    ExpiredCodeException: 'That code has expired. Request a new one.',
    LimitExceededException: 'Too many attempts. Please wait a few minutes and try again.',
    TooManyRequestsException: 'Too many attempts. Please wait a few minutes and try again.',
    TooManyFailedAttemptsException: 'Too many attempts. Please wait a few minutes and try again.'
  };
  async function idp(target, body) {
    let r;
    try {
      r = await fetch(`https://cognito-idp.${region}.amazonaws.com/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-amz-json-1.1', 'X-Amz-Target': 'AWSCognitoIdentityProviderService.' + target },
        body: JSON.stringify({ ClientId: cfg.clientId, ...body })
      });
    } catch { throw Object.assign(new Error('Could not reach the sign-in service. Check your connection.'), { code: 'Network' }); }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
      const code = String(d.__type || '').split('#').pop();
      const e = new Error(FRIENDLY[code] || d.message || 'Something went wrong. Please try again.');
      e.code = code; throw e;
    }
    return d;
  }
  const saveTokens = (res, keepRefresh) => {
    if (!res || !res.IdToken) throw new Error('Sign-in failed. Please try again.');
    write({ id: res.IdToken, refresh: res.RefreshToken || keepRefresh, exp: Date.now() + (res.ExpiresIn - 60) * 1000 });
  };

  async function exchange(params) {
    const r = await fetch(`https://${cfg.domain}/oauth2/token`, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: cfg.clientId, ...params })
    });
    if (!r.ok) throw new Error('Sign-in failed. Please try again.');
    return r.json();
  }

  const auth = {
    mode: cfg.mode,

    // Call once on page load. Completes a Cognito redirect if we just came back from sign-in.
    async init() {
      if (cfg.mode === 'dev') return;
      const q = new URLSearchParams(location.search);
      if (q.get('code')) {
        const verifier = sessionStorage.getItem('od_pkce');
        const state = sessionStorage.getItem('od_state');
        if (!verifier || q.get('state') !== state) { history.replaceState({}, '', location.pathname); throw new Error('Sign-in session expired. Please try again.'); }
        const t = await exchange({ grant_type: 'authorization_code', code: q.get('code'), code_verifier: verifier, redirect_uri: redirectUri() });
        write({ id: t.id_token, refresh: t.refresh_token, exp: Date.now() + (t.expires_in - 60) * 1000 });
        sessionStorage.removeItem('od_pkce'); sessionStorage.removeItem('od_state');
        const keep = new URLSearchParams(location.search); ['code', 'state'].forEach(k => keep.delete(k));
        const join = sessionStorage.getItem('od_join');
        if (join) keep.set('join', join);
        history.replaceState({}, '', location.pathname + (keep.toString() ? '?' + keep : ''));
      } else if (q.get('error')) {
        history.replaceState({}, '', location.pathname);
        throw new Error(q.get('error_description') || 'Sign-in was cancelled.');
      }
    },

    async token() {
      if (cfg.mode === 'dev') {
        const u = read(); return u ? 'dev.' + btoa(JSON.stringify(u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : null;
      }
      let s = read();
      if (!s) return null;
      if (Date.now() > s.exp && s.refresh) {
        try {
          const t = await idp('InitiateAuth', { AuthFlow: 'REFRESH_TOKEN_AUTH', AuthParameters: { REFRESH_TOKEN: s.refresh } });
          saveTokens(t.AuthenticationResult, s.refresh);
          s = read();
        } catch { write(null); return null; }
      }
      return s.id;
    },

    user() {
      const s = read();
      if (!s) return null;
      if (cfg.mode === 'dev') return s;
      const c = parseJwt(s.id);
      return { email: c.email, name: c.name || '' };
    },

    // ---- in-page account actions (email + password through Cognito) ----
    async signIn(email, password) {
      const t = await idp('InitiateAuth', { AuthFlow: 'USER_PASSWORD_AUTH', AuthParameters: { USERNAME: email.trim().toLowerCase(), PASSWORD: password } });
      saveTokens(t.AuthenticationResult);
    },
    signUp: (name, email, password) => idp('SignUp', {
      Username: email.trim().toLowerCase(), Password: password,
      UserAttributes: [{ Name: 'email', Value: email.trim().toLowerCase() }, { Name: 'name', Value: name.trim() }]
    }),
    confirm: (email, code) => idp('ConfirmSignUp', { Username: email.trim().toLowerCase(), ConfirmationCode: code.trim() }),
    resend: email => idp('ResendConfirmationCode', { Username: email.trim().toLowerCase() }),
    forgot: email => idp('ForgotPassword', { Username: email.trim().toLowerCase() }),
    resetPassword: (email, code, password) => idp('ConfirmForgotPassword', { Username: email.trim().toLowerCase(), ConfirmationCode: code.trim(), Password: password }),

    // provider: 'Google' goes straight to Google; otherwise the Cognito page (email + password / Google).
    async login(provider) {
      if (cfg.mode === 'dev') { location.href = 'dev-login.html?next=' + encodeURIComponent(location.pathname + location.search); return; }
      const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
      const state = b64url(crypto.getRandomValues(new Uint8Array(16)));
      const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
      sessionStorage.setItem('od_pkce', verifier); sessionStorage.setItem('od_state', state);
      const p = new URLSearchParams({
        response_type: 'code', client_id: cfg.clientId, redirect_uri: redirectUri(),
        scope: 'openid email profile', state, code_challenge: challenge, code_challenge_method: 'S256'
      });
      if (provider) p.set('identity_provider', provider);
      location.href = `https://${cfg.domain}/oauth2/authorize?${p}`;
    },

    logout() {
      write(null);
      sessionStorage.removeItem('od_join');
      if (cfg.mode === 'dev' || !cfg.google) { location.href = 'index.html'; return; }
      location.href = `https://${cfg.domain}/logout?` + new URLSearchParams({ client_id: cfg.clientId, logout_uri: location.origin + '/' });
    },

    async api(path, { method = 'GET', body } = {}) {
      const token = await auth.token();
      const r = await fetch((cfg.apiBase || '') + path, {
        method, cache: 'no-store',
        headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: 'Bearer ' + token } : {}) },
        body: body ? JSON.stringify(body) : undefined
      });
      const data = await r.json().catch(() => ({}));
      if (r.status === 401) { write(null); }
      if (!r.ok) { const e = new Error(data.error || 'Request failed.'); e.status = r.status; throw e; }
      return data;
    },

    hasGoogle: !!cfg.google
  };

  // dev login writes the fake user here
  auth._devSet = u => write(u);
  window.odAuth = auth;
})();
