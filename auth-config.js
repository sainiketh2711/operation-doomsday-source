/* Auth settings. The AWS deploy script overwrites this file with the real Cognito values.
   mode 'dev' = fake local sign-in (no AWS) — used by `node dev/server.js`. */
window.AUTH_CONFIG = { mode: 'dev' };
