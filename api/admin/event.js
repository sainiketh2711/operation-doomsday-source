const {
  send, settings, publicSettings, isAdmin, readBody, db, clean
} = require("../_lib/common");

module.exports = async function handler(req, res) {
  if (!isAdmin(req)) {
    return send(res, { error: "Unauthorized" }, 401);
  }

  try {
    if (req.method === "GET") {
      return send(res, publicSettings(await settings()));
    }

    if (req.method === "POST") {
      const body = await readBody(req);

      const eventDate = clean(body.eventDate);
      const venue = clean(body.venue);
      const registrationStatus = clean(body.registrationStatus).toLowerCase();

      if (!["open", "paused", "closed"].includes(registrationStatus)) {
        return send(res, { error: "Invalid registration status." }, 400);
      }

      const rows = await db("event_settings?id=eq.1", {
        method: "PATCH",
        body: JSON.stringify({
          event_date: eventDate,
          venue,
          registration_status: registrationStatus,
          updated_at: new Date().toISOString()
        })
      });

      return send(res, publicSettings(rows?.[0] || await settings()));
    }

    return send(res, { error: "Method not allowed" }, 405);
  } catch (error) {
    console.error("Admin event API:", error.message);
    return send(res, { error: "Unable to update event settings." }, 500);
  }
};

