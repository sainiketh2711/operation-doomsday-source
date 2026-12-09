const { send, settings, publicSettings } = require("./_lib/common");

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    return send(res, { error: "Method not allowed" }, 405);
  }

  try {
    const row = await settings();
    return send(res, publicSettings(row));
  } catch (error) {
    console.error("Event API:", error.message);
    return send(res, { error: "Event settings are temporarily unavailable." }, 503);
  }
};
