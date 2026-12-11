'use strict';
/* AWS Lambda entry point (API Gateway HTTP API, payload v2). */
const { createApi } = require('./app');
const { dynamoStore } = require('./store-dynamo');

const api = createApi(dynamoStore(process.env.TABLE_NAME));
const adminEmails = () => (process.env.ADMIN_EMAILS || '')
  .split(',').map(s => s.trim().toLowerCase()).filter(Boolean);

exports.handler = async event => {
  const claims = event.requestContext?.authorizer?.jwt?.claims || null;
  let user = null;
  if (claims && claims.sub) {
    const email = String(claims.email || '').toLowerCase();
    const verified = claims.email_verified === true || claims.email_verified === 'true';
    user = {
      sub: claims.sub, email, name: claims.name || '',
      isAdmin: verified && adminEmails().includes(email)
    };
  }
  let body = {};
  if (event.body) {
    try {
      const raw = event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body;
      body = JSON.parse(raw);
    } catch { /* ignore: handlers validate what they need */ }
  }
  const res = await api.handle({
    method: event.requestContext.http.method,
    path: event.rawPath.replace(/\/+$/, '') || '/',
    query: event.queryStringParameters || {},
    body, user
  });
  return {
    statusCode: res.status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    body: JSON.stringify(res.body)
  };
};
