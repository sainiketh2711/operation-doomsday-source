const {
  send, db, clean, norm, settings, makeTrackingCode,
  sha256Hex, validEmail, validPhone
} = require("./_lib/common");

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    return send(res, { error: "Method not allowed" }, 405);
  }

  try {
    const event = await settings();

    if (event.registration_status !== "open") {
      return send(res, { error: "Registrations are currently closed." }, 403);
    }

    const body = req.body && typeof req.body === "object"
      ? req.body : {};

    const teamName = clean(body.teamName);
    const college = clean(body.college);
    const leaderName = clean(body.leaderName);
    const email = clean(body.email).toLowerCase();
    const phone = clean(body.phone);
    const members = Array.isArray(body.members)
      ? body.members.map(clean).filter(Boolean) : [];
    const payers = Array.isArray(body.payers)
      ? body.payers.map(clean).filter(Boolean) : [];
    const consent = body.consent === true;

    if (!teamName || !college || !leaderName) {
      return send(res, { error: "Please complete all team details." }, 400);
    }

    if (!validEmail(email) || !validPhone(phone)) {
      return send(res, { error: "Please enter a valid email and phone number." }, 400);
    }

    if (members.length < 3 || members.length > 4) {
      return send(res, { error: "A team must have 3 or 4 members." }, 400);
    }

    if (new Set(members.map(norm)).size !== members.length) {
      return send(res, { error: "Team member names must be unique." }, 400);
    }

    if (!members.some(name => norm(name) === norm(leaderName))) {
      return send(res, { error: "The team leader must be a team member." }, 400);
    }

    if (payers.length !== 2 ||
        new Set(payers.map(norm)).size !== 2 ||
        !payers.every(name => members.some(member => norm(member) === norm(name)))) {
      return send(res, { error: "Select exactly two team members as payers." }, 400);
    }

    if (!consent) {
      return send(res, { error: "Please accept the registration declaration." }, 400);
    }

    const trackingCode = makeTrackingCode();
    const trackingHash = await sha256Hex(trackingCode);
    const registrationId = "OD-" + crypto.randomUUID()
      .replace(/-/g, "").slice(0, 8).toUpperCase();

    const rows = await db("registrations", {
      method: "POST",
      body: JSON.stringify({
        registration_id: registrationId,
        team_name: teamName,
        college,
        leader_name: leaderName,
        email,
        phone,
        members_json: JSON.stringify(members),
        payers_json: JSON.stringify(payers),
        paid_members_json: JSON.stringify([]),
        tracking_code_hash: trackingHash,
        notes: clean(body.notes),
        consent,
        status: "pending"
      })
    });

    const saved = rows?.[0];

    if (!saved) {
      throw new Error("Registration was not saved.");
    }

    return send(res, {
      success: true,
      registrationId,
      trackingCode,
      paymentUrl: "https://ruasportal.msruas.ac.in/asd_EventPublicUserMaster.htm?eventID=233",
      message: "Registration submitted successfully."
    }, 201);

  } catch (error) {
    console.error("Registration API:", error.message);
    return send(res, { error: "Registration could not be completed. Please try again." }, 500);
  }
};
