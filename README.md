# OPERATION DOOMSDAY — THE MULTIVERSE SHOWDOWN

Cinematic event site plus a team portal and organiser control room, running on AWS.

## How registration works now

1. A student **signs in** (Google or email, through AWS Cognito).
2. They **create a team room**. The room gets a **team code and an invite link**.
3. The leader shares the link. Teammates sign in and join (3–4 members per team).
4. The **leader picks the two payers**. Each pays **₹25** on the official RUAS portal.
5. Each payer clicks **"I've paid"** (optionally adding their RUAS receipt number).
6. An organiser checks the RUAS payment list and clicks **Approve** in the control room.
7. A team is **CONFIRMED** when it has 3–4 members and both payments are approved.

### About automatic payment verification

The payment happens on the university's RUAS portal. That portal does not send any success/failure signal back to us, so **payments cannot be verified automatically and the organiser's Approve click is the verification.** The app makes this quick: claims appear in a "Payments to review" list, and the organiser can upload the RUAS payment list as a CSV to get exact-name match suggestions. Fully automatic confirmation would need a payment gateway (Razorpay, Cashfree, …) instead of the RUAS link.

## Control room (`/admin.html`)

Organisers sign in with one shared **username and password** (username `Doomsday`; the password is set when you deploy and is never stored in git). Five wrong attempts lock the login for 15 minutes. It shows every team with member names, emails and phone numbers, who the payers are and each payment's status. It has search and filters, a review queue for claimed payments, the RUAS CSV matcher, editing and deleting of teams, event date/venue/registration open-closed settings, and **Download Excel** (sheets: Teams, Members, Payments).

Teams that registered on the old site are imported as-is (see "Importing old registrations").

## Run it locally (no AWS needed)

```bash
node dev/server.js              # http://localhost:5500
```

Student sign-in is a fake "dev sign-in" locally. The local control-room login is `Doomsday` / `dev-password` (change it with `DEV_ADMIN_PASSWORD=...`). Local data is saved in `dev/data.json` (git-ignored). To load the old teams locally: `node backend/seed-legacy.js --local`.

## Deploy to AWS

Architecture: CloudFront + S3 (site) → `/api/*` → API Gateway (JWT-checked against Cognito) → Lambda → DynamoDB (point-in-time recovery on). Everything is one CloudFormation stack in `infra/template.yaml`. Default region is Sydney (`ap-southeast-2`).

```bash
ADMIN_PASSWORD='choose-the-organiser-password' ./infra/deploy.sh
```

To enable **Continue with Google**, create a Google OAuth client (type "Web application"), add the redirect URI the script prints at the end (`https://<cognito-domain>/oauth2/idpresponse`), then deploy with `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` set. Without them, people sign in with email + a verification code.

Notes:
- Cognito's built-in email sender is limited to about 50 emails/day. If many students will sign up with email, switch the user pool to Amazon SES; Google sign-in sends no email.
- To change the organiser password, run the deploy again with a new `ADMIN_PASSWORD` (everyone is logged out).
- Anyone with the password can approve payments, so share it only with organisers.

## Importing old registrations

The teams from the previous site live in `seed/legacy-teams.json` (git-ignored: it contains participant names). `deploy.sh` imports it automatically, or run `node backend/seed-legacy.js --table <TableName>`. It is safe to run repeatedly; existing teams are never overwritten. Old-site teams show an "Old site" tag in the control room, with their original team IDs, dates and verified payments preserved.

## Project layout

| Path | What it is |
| --- | --- |
| `index.html`, `styles.css`, `script.js`, `config.js`, `live-event.js` | The cinematic public site |
| `portal.html`, `portal.js` | Sign-in, team room, invite link, payer selection, payment claim |
| `admin.html`, `admin.js`, `xlsx-lite.js` | Organiser control room and Excel export |
| `auth.js`, `auth-config.js` | Cognito sign-in (PKCE) / local dev sign-in |
| `backend/` | API logic (`app.js`), DynamoDB store, Lambda handler, legacy import |
| `infra/` | CloudFormation template and `deploy.sh` |
| `dev/` | Local dev server |

## Rules built in

- Teams have 3–4 members; exactly two members pay ₹25 each (₹50 per team).
- Every member must also complete the individual RUAS registration: <https://ruasportal.msruas.ac.in/asd_EventPublicUserMaster.htm?eventID=233>
- A leader can't swap out a payer whose payment is already verified (organisers can).
- This is a fan-style event experience and is not affiliated with or endorsed by Marvel, Disney or their subsidiaries.
