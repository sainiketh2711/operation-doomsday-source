'use strict';
/* Local JSON-file store for development and tests. Same contract as store-dynamo.js. */
const fs = require('fs');
const path = require('path');
const { HttpError } = require('./app');

function fileStore(file) {
  let db = { settings: {}, teams: {}, users: {}, invites: {}, kv: {} };
  if (file && fs.existsSync(file)) db = JSON.parse(fs.readFileSync(file, 'utf8'));
  const save = () => {
    if (!file) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(db, null, 2));
  };
  const copy = x => JSON.parse(JSON.stringify(x));
  const load = id => {
    const t = db.teams[id];
    return t ? copy({ meta: t.meta, members: Object.values(t.members) }) : null;
  };

  return {
    async getAssignment(email) { return db.assign && db.assign[email] ? copy(db.assign[email]) : null; },
    async putAssignment(email, v) { db.assign = db.assign || {}; db.assign[email] = copy(v); save(); },
    async deleteAssignment(email) { if (db.assign) { delete db.assign[email]; save(); } },
    async getKV(k) { return db.kv && db.kv[k] ? copy(db.kv[k]) : null; },
    async putKV(k, v) { db.kv = db.kv || {}; db.kv[k] = copy(v); save(); },
    async getSettings() { return copy(db.settings); },
    async putSettings(s) { db.settings = copy(s); save(); },
    async getTeam(id) { return load(id); },
    async listTeams() { return Object.keys(db.teams).map(load); },
    async getUserTeam(sub) { return db.users[sub] || null; },
    async clearUserTeam(sub) { delete db.users[sub]; save(); },
    async getInvite(code) { return db.invites[code] || null; },

    async createTeam(meta, leader, makeCode) {
      if (db.users[leader.memberId]) throw new HttpError(409, 'You are already in a team.');
      let code;
      do { code = makeCode(); } while (db.invites[code]);
      meta = { ...meta, inviteCode: code, memberCount: 1 };
      db.teams[meta.teamId] = { meta, members: { [leader.memberId]: leader } };
      db.users[leader.memberId] = meta.teamId;
      db.invites[code] = meta.teamId;
      save();
      return load(meta.teamId);
    },

    async addMember(teamId, member, max) {
      const t = db.teams[teamId];
      if (!t) throw new HttpError(404, 'Team not found.');
      if (db.users[member.memberId]) throw new HttpError(409, 'You are already in a team.');
      if (Object.keys(t.members).length >= max) throw new HttpError(409, `This team is full (${max} members).`);
      t.members[member.memberId] = member;
      t.meta.memberCount = Object.keys(t.members).length;
      db.users[member.memberId] = teamId;
      save();
      return load(teamId);
    },

    async linkLegacy(teamId, legacyId, member) {
      const t = db.teams[teamId];
      if (!t || !t.members[legacyId] || !t.members[legacyId].legacy) throw new HttpError(409, 'That spot was already claimed.');
      if (db.users[member.memberId]) throw new HttpError(409, 'You are already in a team.');
      delete t.members[legacyId];
      t.members[member.memberId] = copy(member);
      db.users[member.memberId] = teamId;
      save();
      return load(teamId);
    },

    async removeMember(teamId, memberId) {
      const t = db.teams[teamId];
      if (!t || !t.members[memberId]) return;
      delete t.members[memberId];
      t.meta.memberCount = Object.keys(t.members).length;
      if (db.users[memberId] === teamId) delete db.users[memberId];
      save();
    },

    async appendLog(entry) { db.log = db.log || []; db.log.push(copy(entry)); save(); },
    async listLog(n) { return (db.log || []).slice(-n).reverse(); },

    async putMember(teamId, member, opts = {}) {
      const t = db.teams[teamId];
      if (!t) throw new HttpError(404, 'Team not found.');
      if (opts.ifPayStatus && (t.members[member.memberId] || {}).payStatus !== opts.ifPayStatus)
        throw new HttpError(409, 'This payment was just updated by someone else. Please refresh.');
      t.members[member.memberId] = copy(member);
      save();
    },
    async putMeta(meta) {
      const t = db.teams[meta.teamId];
      if (!t) throw new HttpError(404, 'Team not found.');
      t.meta = { ...t.meta, ...copy(meta) };
      save();
    },

    async deleteTeam(teamId) {
      const t = db.teams[teamId];
      if (!t) return;
      for (const id of Object.keys(t.members)) {
        if (db.users[id] === teamId) delete db.users[id];
        if (t.members[id].assignedEmail && db.assign) delete db.assign[t.members[id].assignedEmail];
      }
      if (t.meta.inviteCode) delete db.invites[t.meta.inviteCode];
      delete db.teams[teamId];
      save();
    },

    // Used by the seed script: write a whole team (legacy import), idempotent.
    async importTeam(meta, members, makeCode) {
      if (db.teams[meta.teamId]) return false;
      let code;
      do { code = makeCode(); } while (db.invites[code]);
      db.teams[meta.teamId] = {
        meta: { ...meta, inviteCode: code, memberCount: members.length },
        members: Object.fromEntries(members.map(m => [m.memberId, m]))
      };
      db.invites[code] = meta.teamId;
      save();
      return true;
    }
  };
}

module.exports = { fileStore };
