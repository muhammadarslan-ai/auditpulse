const Department = require('./Department');
const User = require('./User');
const AuditTemplate = require('./AuditTemplate');
const Audit = require('./Audit');
const AuditDocument = require('./AuditDocument');
const Finding = require('./Finding');
const Capa = require('./Capa');
const CapaEvidence = require('./CapaEvidence');
const Notification = require('./Notification');
const AuditChecklistResponse = require('./AuditChecklistResponse');

module.exports = [
  Department,
  User,
  AuditTemplate,
  Audit,
  AuditDocument,
  Finding,
  Capa,
  CapaEvidence,
  Notification,
  AuditChecklistResponse,
];
