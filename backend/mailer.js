'use strict';
/*
 * Email sending. Production uses Amazon SES (set MAIL_FROM to a verified sender).
 * Without MAIL_FROM no mailer exists and the app simply skips emails.
 * Note: a new SES account is in "sandbox" and can only send to verified addresses until
 * you request production access in the AWS console.
 */
function sesMailer(from, region) {
  const { SESv2Client, SendEmailCommand } = require('@aws-sdk/client-sesv2');   // bundled with the Lambda nodejs20.x runtime
  const client = new SESv2Client(region ? { region } : {});
  return {
    async send({ to, subject, text, html }) {
      await client.send(new SendEmailCommand({
        FromEmailAddress: from,
        Destination: { ToAddresses: [to] },
        Content: { Simple: { Subject: { Data: subject, Charset: 'UTF-8' }, Body: { Text: { Data: text, Charset: 'UTF-8' }, ...(html ? { Html: { Data: html, Charset: 'UTF-8' } } : {}) } } }
      }));
    }
  };
}

// For local development: print instead of sending, and save the HTML so you can open it in a browser.
function consoleMailer(dir) {
  let n = 0;
  return {
    async send({ to, subject, text, html }) {
      console.log(`\n[email to ${to}] ${subject}\n${text}\n`);
      if (dir && html) {
        require('fs').mkdirSync(dir, { recursive: true });
        const f = require('path').join(dir, `${String(++n).padStart(3, '0')}-${subject.replace(/[^a-z0-9]+/gi, '-').slice(0, 40)}.html`);
        require('fs').writeFileSync(f, html);
        console.log('  saved ' + f);
      }
    }
  };
}

module.exports = { sesMailer, consoleMailer };
