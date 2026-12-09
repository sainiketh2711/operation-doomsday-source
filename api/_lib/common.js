const { db } = require("./db");

function send(res, data, status = 200) {
  return res.status(status)
    .setHeader("Cache-Control", "no-store")
    .json(data);
}

const clean = v => typeof v === "string" ? v.trim() : "";

const norm = s =>
  String(s || "").normalize("NFKC").trim()
    .replace(/\s+/g, " ").toLocaleLowerCase();

function isAdmin(req) {
  const expected = process.env.ADMIN_TOKEN;
  return !!expected &&
    req.headers.authorization === `Bearer ${expected}`;
}

async function readBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") {
    try { return JSON.parse(req.body); } catch {}
  }
  return {};
}

async function settings() {
  const rows = await db("event_settings?id=eq.1&select=*");
  return rows?.[0] || {
    event_date: "",
    venue: "",
    registration_status: "closed",
    updated_at: null
  };
}

function publicSettings(row) {
  return {
    eventDate: row.event_date || "",
    venue: row.venue || "",
    registrationStatus: row.registration_status || "closed",
    updatedAt: row.updated_at || null
  };
}

function shape(row) {
  let members = [], payers = [], paid = [];
  try { members = JSON.parse(row.members_json || "[]"); } catch {}
  try { payers = JSON.parse(row.payers_json || "[]"); } catch {}
  try { paid = JSON.parse(row.paid_members_json || "[]"); } catch {}

  const { tracking_code_hash, ...safeRow } = row;

  return {
    ...safeRow, members, payers, paidMembers: paid,
    verifiedPaymentCount: paid.length,
    teamConfirmed: members.length >= 3 &&
      members.length <= 4 && payers.length === 2 &&
      payers.every(n => paid.some(p => norm(p) === norm(n)))
  };
}

async function getRegistrations() {
  return await db("registrations?select=*&order=created_at.desc");
}

async function sha256Hex(value) {
  const hash = await crypto.subtle.digest(
    "SHA-256", new TextEncoder().encode(value)
  );
  return [...new Uint8Array(hash)]
    .map(b => b.toString(16).padStart(2, "0")).join("");
}

function makeTrackingCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(9));
  return [...bytes].map(b => b.toString(16).padStart(2, "0"))
    .join("").toUpperCase();
}

function validEmail(v) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
}

function validPhone(v) {
  return /^[+\d][\d\s()-]{7,17}$/.test(v);
}

module.exports = {
  db, send, clean, norm, isAdmin, readBody,
  settings, publicSettings, shape, getRegistrations,
  sha256Hex, makeTrackingCode, validEmail, validPhone
};
