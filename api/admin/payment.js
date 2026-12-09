const { send, isAdmin, db, clean, norm, shape } = require("../_lib/common");

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    return send(res, { error: "Method not allowed" }, 405);
  }

  if (!isAdmin(req)) {
    return send(res, { error: "Unauthorized" }, 401);
  }

  try {
    const body = req.body && typeof req.body === "object"
      ? req.body : {};

    const registrationId = clean(body.registrationId).toUpperCase();
    const memberName = clean(body.memberName);
    const paid = body.paid;

    if (!registrationId || !memberName || typeof paid !== "boolean") {
      return send(res, { error: "Invalid payment details." }, 400);
    }

    const rows = await db(
      "registrations?registration_id=eq." +
      encodeURIComponent(registrationId) + "&select=*"
    );

    const row = rows?.[0];

    if (!row) {
      return send(res, { error: "Registration not found." }, 404);
    }

    let payers = [];
    let paidMembers = [];

    try { payers = JSON.parse(row.payers_json || "[]"); } catch {}
    try { paidMembers = JSON.parse(row.paid_members_json || "[]"); } catch {}

    const payer = payers.find(name => norm(name) === norm(memberName));

    if (!payer) {
      return send(res, { error: "This member is not a nominated payer." }, 400);
    }

    paidMembers = paidMembers.filter(name => norm(name) !== norm(payer));

    if (paid) paidMembers.push(payer);

    const updated = await db(
      "registrations?registration_id=eq." +
      encodeURIComponent(registrationId),
      {
        method: "PATCH",
        body: JSON.stringify({
          paid_members_json: JSON.stringify(paidMembers)
        })
      }
    );

    if (!updated?.[0]) {
      throw new Error("Payment update failed.");
    }

    return send(res, { ok: true, team: shape(updated[0]) });

  } catch (error) {
    console.error("Payment API:", error.message);
    return send(res, { error: "Unable to update payment status." }, 500);
  }
};
