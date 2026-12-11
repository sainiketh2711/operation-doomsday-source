'use strict';
/*
 * DynamoDB store (single table, pk/sk).
 *   SETTINGS#event / META     event settings
 *   TEAM#<id>      / META     team record (memberCount, inviteCode, leaderId …)
 *   TEAM#<id>      / MEMBER#<memberId>
 *   USER#<sub>     / TEAM     which team a signed-in user belongs to
 *   INVITE#<code>  / META     invite code -> team
 * The AWS SDK v3 is bundled with the Lambda nodejs20.x runtime.
 */
const {
  DynamoDBClient
} = require('@aws-sdk/client-dynamodb');
const {
  DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, ScanCommand,
  TransactWriteCommand, BatchWriteCommand
} = require('@aws-sdk/lib-dynamodb');
const { HttpError } = require('./app');

function dynamoStore(table, clientConfig = {}) {
  const doc = DynamoDBDocumentClient.from(new DynamoDBClient(clientConfig), {
    marshallOptions: { removeUndefinedValues: true }
  });
  const strip = ({ pk, sk, ...rest }) => rest;

  async function loadTeam(teamId) {
    const items = [];
    let key;
    do {
      const r = await doc.send(new QueryCommand({
        TableName: table, ConsistentRead: true, ExclusiveStartKey: key,
        KeyConditionExpression: 'pk = :p', ExpressionAttributeValues: { ':p': 'TEAM#' + teamId }
      }));
      items.push(...r.Items); key = r.LastEvaluatedKey;
    } while (key);
    const meta = items.find(i => i.sk === 'META');
    if (!meta) return null;
    return { meta: strip(meta), members: items.filter(i => i.sk.startsWith('MEMBER#')).map(strip) };
  }

  async function reasons(fn, map) {
    try { return await fn(); }
    catch (e) {
      if (e.name === 'TransactionCanceledException' || e.name === 'ConditionalCheckFailedException') {
        const codes = (e.CancellationReasons || []).map(r => r && r.Code);
        throw map(codes);
      }
      throw e;
    }
  }

  return {
    async getAssignment(email) {
      const r = await doc.send(new GetCommand({ TableName: table, Key: { pk: 'ASSIGN#' + email, sk: 'META' }, ConsistentRead: true }));
      return r.Item ? strip(r.Item) : null;
    },
    async putAssignment(email, v) {
      await doc.send(new PutCommand({ TableName: table, Item: { pk: 'ASSIGN#' + email, sk: 'META', ...v } }));
    },
    async deleteAssignment(email) {
      await doc.send(new BatchWriteCommand({ RequestItems: { [table]: [{ DeleteRequest: { Key: { pk: 'ASSIGN#' + email, sk: 'META' } } }] } }));
    },
    async getKV(k) {
      const r = await doc.send(new GetCommand({ TableName: table, Key: { pk: 'KV#' + k, sk: 'META' }, ConsistentRead: true }));
      return r.Item ? strip(r.Item) : null;
    },
    async putKV(k, v) {
      await doc.send(new PutCommand({ TableName: table, Item: { pk: 'KV#' + k, sk: 'META', ...v } }));
    },
    async getSettings() {
      const r = await doc.send(new GetCommand({ TableName: table, Key: { pk: 'SETTINGS#event', sk: 'META' } }));
      return r.Item ? strip(r.Item) : {};
    },
    async putSettings(s) {
      await doc.send(new PutCommand({ TableName: table, Item: { pk: 'SETTINGS#event', sk: 'META', ...s } }));
    },
    getTeam: loadTeam,

    async listTeams() {
      const metas = []; let key;
      do {
        const r = await doc.send(new ScanCommand({
          TableName: table, ExclusiveStartKey: key,
          FilterExpression: 'begins_with(pk, :t)', ExpressionAttributeValues: { ':t': 'TEAM#' }
        }));
        metas.push(...r.Items); key = r.LastEvaluatedKey;
      } while (key);
      const byTeam = new Map();
      for (const i of metas) {
        const id = i.pk.slice(5);
        if (!byTeam.has(id)) byTeam.set(id, { meta: null, members: [] });
        const t = byTeam.get(id);
        if (i.sk === 'META') t.meta = strip(i); else if (i.sk.startsWith('MEMBER#')) t.members.push(strip(i));
      }
      return [...byTeam.values()].filter(t => t.meta);
    },

    async getUserTeam(sub) {
      const r = await doc.send(new GetCommand({ TableName: table, Key: { pk: 'USER#' + sub, sk: 'TEAM' }, ConsistentRead: true }));
      return r.Item ? r.Item.teamId : null;
    },
    async clearUserTeam(sub) {
      await doc.send(new BatchWriteCommand({ RequestItems: { [table]: [{ DeleteRequest: { Key: { pk: 'USER#' + sub, sk: 'TEAM' } } }] } }));
    },
    async getInvite(code) {
      const r = await doc.send(new GetCommand({ TableName: table, Key: { pk: 'INVITE#' + code, sk: 'META' } }));
      return r.Item ? r.Item.teamId : null;
    },

    async createTeam(meta, leader, makeCode) {
      for (let attempt = 0; attempt < 5; attempt++) {
        const code = makeCode();
        const m = { ...meta, inviteCode: code, memberCount: 1 };
        try {
          await doc.send(new TransactWriteCommand({ TransactItems: [
            { Put: { TableName: table, Item: { pk: 'INVITE#' + code, sk: 'META', teamId: m.teamId }, ConditionExpression: 'attribute_not_exists(pk)' } },
            { Put: { TableName: table, Item: { pk: 'USER#' + leader.memberId, sk: 'TEAM', teamId: m.teamId }, ConditionExpression: 'attribute_not_exists(pk)' } },
            { Put: { TableName: table, Item: { pk: 'TEAM#' + m.teamId, sk: 'META', ...m } } },
            { Put: { TableName: table, Item: { pk: 'TEAM#' + m.teamId, sk: 'MEMBER#' + leader.memberId, ...leader } } }
          ] }));
          return loadTeam(m.teamId);
        } catch (e) {
          if (e.name !== 'TransactionCanceledException') throw e;
          const codes = (e.CancellationReasons || []).map(r => r && r.Code);
          if (codes[1] === 'ConditionalCheckFailed') throw new HttpError(409, 'You are already in a team.');
          // otherwise the invite code collided: try another
        }
      }
      throw new Error('Could not allocate an invite code');
    },

    async addMember(teamId, member, max) {
      await reasons(() => doc.send(new TransactWriteCommand({ TransactItems: [
        { Update: { TableName: table, Key: { pk: 'TEAM#' + teamId, sk: 'META' },
          UpdateExpression: 'SET memberCount = memberCount + :one',
          ConditionExpression: 'attribute_exists(pk) AND memberCount < :max',
          ExpressionAttributeValues: { ':one': 1, ':max': max } } },
        { Put: { TableName: table, Item: { pk: 'TEAM#' + teamId, sk: 'MEMBER#' + member.memberId, ...member }, ConditionExpression: 'attribute_not_exists(pk)' } },
        { Put: { TableName: table, Item: { pk: 'USER#' + member.memberId, sk: 'TEAM', teamId }, ConditionExpression: 'attribute_not_exists(pk)' } }
      ] })), codes => {
        if (codes[2] === 'ConditionalCheckFailed' || codes[1] === 'ConditionalCheckFailed') return new HttpError(409, 'You are already in a team.');
        return new HttpError(409, `This team is full (${max} members).`);
      });
      return loadTeam(teamId);
    },

    async linkLegacy(teamId, legacyId, member) {
      await reasons(() => doc.send(new TransactWriteCommand({ TransactItems: [
        { Delete: { TableName: table, Key: { pk: 'TEAM#' + teamId, sk: 'MEMBER#' + legacyId }, ConditionExpression: 'attribute_exists(pk) AND legacy = :t', ExpressionAttributeValues: { ':t': true } } },
        { Put: { TableName: table, Item: { pk: 'TEAM#' + teamId, sk: 'MEMBER#' + member.memberId, ...member }, ConditionExpression: 'attribute_not_exists(pk)' } },
        { Put: { TableName: table, Item: { pk: 'USER#' + member.memberId, sk: 'TEAM', teamId }, ConditionExpression: 'attribute_not_exists(pk)' } }
      ] })), codes => codes[0] === 'ConditionalCheckFailed' ? new HttpError(409, 'That spot was already claimed.') : new HttpError(409, 'You are already in a team.'));
      return loadTeam(teamId);
    },

    async removeMember(teamId, memberId) {
      const items = [
        { Delete: { TableName: table, Key: { pk: 'TEAM#' + teamId, sk: 'MEMBER#' + memberId }, ConditionExpression: 'attribute_exists(pk)' } },
        { Update: { TableName: table, Key: { pk: 'TEAM#' + teamId, sk: 'META' },
          UpdateExpression: 'SET memberCount = memberCount - :one', ExpressionAttributeValues: { ':one': 1 } } }
      ];
      if (!memberId.startsWith('legacy-')) items.push({ Delete: { TableName: table, Key: { pk: 'USER#' + memberId, sk: 'TEAM' } } });
      try { await doc.send(new TransactWriteCommand({ TransactItems: items })); }
      catch (e) { if (e.name !== 'TransactionCanceledException') throw e; }
    },

    async putMember(teamId, member, opts = {}) {
      const params = { TableName: table, Item: { pk: 'TEAM#' + teamId, sk: 'MEMBER#' + member.memberId, ...member } };
      if (opts.ifPayStatus) {
        params.ConditionExpression = 'payStatus = :prev';
        params.ExpressionAttributeValues = { ':prev': opts.ifPayStatus };
      }
      try { await doc.send(new PutCommand(params)); }
      catch (e) {
        if (e.name === 'ConditionalCheckFailedException') throw new HttpError(409, 'This payment was just updated by someone else. Please refresh.');
        throw e;
      }
    },
    async appendLog(entry) {
      await doc.send(new PutCommand({ TableName: table, Item: { pk: 'LOG', sk: entry.at + '#' + Math.random().toString(36).slice(2, 7), ...entry } }));
    },
    async listLog(n) {
      const r = await doc.send(new QueryCommand({ TableName: table, KeyConditionExpression: 'pk = :p',
        ExpressionAttributeValues: { ':p': 'LOG' }, ScanIndexForward: false, Limit: n }));
      return r.Items.map(strip);
    },
    async putMeta(meta) {
      await doc.send(new PutCommand({ TableName: table, Item: { pk: 'TEAM#' + meta.teamId, sk: 'META', ...meta } }));
    },

    async deleteTeam(teamId) {
      const team = await loadTeam(teamId);
      if (!team) return;
      const keys = [{ pk: 'TEAM#' + teamId, sk: 'META' }];
      for (const m of team.members) {
        keys.push({ pk: 'TEAM#' + teamId, sk: 'MEMBER#' + m.memberId });
        if (!m.memberId.startsWith('legacy-')) keys.push({ pk: 'USER#' + m.memberId, sk: 'TEAM' });
        if (m.assignedEmail) keys.push({ pk: 'ASSIGN#' + m.assignedEmail, sk: 'META' });
      }
      if (team.meta.inviteCode) keys.push({ pk: 'INVITE#' + team.meta.inviteCode, sk: 'META' });
      for (let i = 0; i < keys.length; i += 25) {
        await doc.send(new BatchWriteCommand({ RequestItems: { [table]: keys.slice(i, i + 25).map(Key => ({ DeleteRequest: { Key } })) } }));
      }
    },

    async importTeam(meta, members, makeCode) {
      if (await loadTeam(meta.teamId)) return false;
      const code = makeCode();
      const items = [
        { pk: 'TEAM#' + meta.teamId, sk: 'META', ...meta, inviteCode: code, memberCount: members.length },
        { pk: 'INVITE#' + code, sk: 'META', teamId: meta.teamId },
        ...members.map(m => ({ pk: 'TEAM#' + meta.teamId, sk: 'MEMBER#' + m.memberId, ...m }))
      ];
      for (let i = 0; i < items.length; i += 25) {
        await doc.send(new BatchWriteCommand({ RequestItems: { [table]: items.slice(i, i + 25).map(Item => ({ PutRequest: { Item } })) } }));
      }
      return true;
    }
  };
}

module.exports = { dynamoStore };
