const { send, isAdmin, getRegistrations, clean, norm } = require("../_lib/common");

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

    const names = Array.isArray(body.paidNames)
      ? body.paidNames.map(clean).filter(Boolean) : [];

    if (!names.length) {
      return send(res, { error: "No payment names were found in the CSV." }, 400);
    }

    const rows = await getRegistrations();
    const matches = [];

    for (const row of rows) {
      let payers = [];
      let paidMembers = [];

      try { payers = JSON.parse(row.payers_json || "[]"); } catch {}
      try { paidMembers = JSON.parse(row.paid_members_json || "[]"); } catch {}

      for (const payer of payers) {
        const alreadyVerified = paidMembers.some(
          name => norm(name) === norm(payer)
        );

        if (alreadyVerified) continue;

        for (const submittedName of names) {
          if (norm(payer) === norm(submittedName)) {
            matches.push({
              registrationId: row.registration_id,
              teamName: row.team_name,
              memberName: payer
            });
            break;
          }
        }
      }
    }

    return send(res, {
      success: true,
      matches,
      uploadedNameCount: names.length
    });

  } catch (error) {
    console.error("Payment matching API:", error.message);
    return send(res, { error: "Unable to match payment names." }, 500);
  }
};
