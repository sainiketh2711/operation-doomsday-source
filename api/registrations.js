const { send, isAdmin, getRegistrations, shape } = require("./_lib/common");

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    return send(res, { error: "Method not allowed" }, 405);
  }

  if (!isAdmin(req)) {
    return send(res, { error: "Unauthorized" }, 401);
  }

  try {
    const rows = await getRegistrations();
    return send(res, { results: rows.map(shape) });
  } catch (error) {
    console.error("Registrations API:", error.message);
    return send(res, { error: "Unable to load registrations." }, 500);
  }
};
