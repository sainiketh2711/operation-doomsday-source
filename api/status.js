const { send, db, clean, sha256Hex, shape, norm } = require("./_lib/common");

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    return send(res, { error: "Method not allowed" }, 405);
  }

  try {
    const body = req.body && typeof req.body === "object"
      ? req.body : {};

    const registrationId = clean(body.registrationId).toUpperCase();
    const trackingCode = clean(body.trackingCode).toUpperCase();

    if (!registrationId || !trackingCode) {
      return send(res, { error: "Enter your Registration ID and Tracking Code." }, 400);
    }

    const rows = await db(
      "registrations?registration_id=eq." +
      encodeURIComponent(registrationId) + "&select=*"
    );

    const row = rows?.[0];

    if (!row || await sha256Hex(trackingCode) !== row.tracking_code_hash) {
      return send(res, { error: "Registration not found or tracking details are incorrect." }, 404);
    }

    const team = shape(row);
    const payers = team.payers.map(name => ({
      name,
      verified: team.paidMembers.some(p => norm(p) === norm(name))
    }));

    return send(res, {
      success: true,
      teamName: team.team_name,
      registrationId: team.registration_id,
      teamStatus: team.teamConfirmed ? "CONFIRMED" : "PENDING",
      payers,
      verifiedPaymentCount: team.verifiedPaymentCount
    });

  } catch (error) {
    console.error("Status API:", error.message);
    return send(res, { error: "Unable to check registration status." }, 500);
  }
};
