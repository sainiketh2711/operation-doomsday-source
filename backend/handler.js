'use strict';
/* AWS Lambda entry point (API Gateway HTTP API, payload v2). */
const { createApi } = require('./app');
const { dynamoStore } = require('./store-dynamo');

const api = createApi(dynamoStore(process.env.TABLE_NAME), {
  adminUser: process.env.ADMIN_USERNAME,
  adminPasswordHash: process.env.ADMIN_PASSWORD_HASH,
  mailer: process.env.MAIL_FROM ? require('./mailer').sesMailer(process.env.MAIL_FROM) : null
});

exports.handler = async event => {
  // Students: API Gateway has already verified their Cognito token. Organisers: a signed token checked inside app.js.
  const claims = event.requestContext?.authorizer?.jwt?.claims || null;
  const user = claims && claims.sub
    ? { sub: claims.sub, email: String(claims.email || '').toLowerCase(), name: claims.name || '', isAdmin: false, emailVerified: claims.email_verified === true || claims.email_verified === 'true' }
    : null;
  const authz = event.headers?.authorization || '';
  const xff = String(event.headers?.['x-forwarded-for'] || '').split(',').map(x => x.trim()).filter(Boolean);
  const ip = xff.length ? xff[xff.length - 1] : (event.requestContext.http.sourceIp || '');
  let body = {};
  if (event.body) {
    try {
      const raw = event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body;
      body = JSON.parse(raw);
    } catch { /* handlers validate what they need */ }
  }
  const res = await api.handle({
    method: event.requestContext.http.method,
    path: event.rawPath.replace(/\/+$/, '') || '/',
    query: event.queryStringParameters || {},
    body, user, ip, origin: /^https:\/\/[\w.-]+$/.test(event.headers?.origin || '') ? event.headers.origin : '', bearer: authz.replace(/^Bearer\s+/i, '')
  });
  return {
    statusCode: res.status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    body: JSON.stringify(res.body)
  };
};
