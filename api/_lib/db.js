const BASE = () => process.env.SUPABASE_URL;
const KEY = () => process.env.SUPABASE_SERVICE_ROLE_KEY;

async function db(path, options = {}) {
  if (!BASE() || !KEY()) {
    throw new Error("Supabase environment variables are missing.");
  }

  const response = await fetch(
    `${BASE().replace(/\/$/, "")}/rest/v1/${path}`,
    {
      ...options,
      headers: {
        apikey: KEY(),
        Authorization: `Bearer ${KEY()}`,
        "Content-Type": "application/json",
        Prefer: options.prefer || "return=representation",
        ...options.headers
      }
    }
  );

  const body = await response.text();
  let data = null;

  try {
    data = body ? JSON.parse(body) : null;
  } catch {
    data = body;
  }

  if (!response.ok) {
    throw new Error(
      data?.message || data?.error || `Database error (${response.status})`
    );
  }

  return data;
}

module.exports = { db };
