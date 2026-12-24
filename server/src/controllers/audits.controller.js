const AppDataSource = require('../config/data-source');
const Audit = require('../entities/Audit');
const AuditDocument = require('../entities/AuditDocument');
const AuditChecklistResponse = require('../entities/AuditChecklistResponse');
const Finding = require('../entities/Finding');
const emailService = require('../services/email.service');
const notificationService = require('../services/notification.service');
const { extractText, isImage } = require('../utils/fileParser');
const fs = require('fs');

const getAuditRepo = () => AppDataSource.getRepository(Audit);
const getDocRepo = () => AppDataSource.getRepository(AuditDocument);
const getFindingRepo = () => AppDataSource.getRepository(Finding);
const getChecklistRepo = () => AppDataSource.getRepository(AuditChecklistResponse);

const canReadAudit = (user, audit) => {
  if (user.role === 'admin') return true;
  if (user.role === 'auditor') return audit.auditor_id === user.id;
  if (user.role === 'manager') return audit.department_id === user.department_id;
  return false;
};

const canModifyAudit = (user, audit) => {
  if (user.role === 'admin') return true;
  if (user.role === 'auditor') return audit.auditor_id === user.id;
  return false;
};

const safeUnlink = (filePath) => {
  try {
    if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch (_) {}
};

const list = async (req, res, next) => {
  try {
    const { status, department_id } = req.query;
    const params = [];
    let query = `SELECT a.*, d.name as department_name, u.name as auditor_name,
                        COUNT(DISTINCT f.id) as finding_count,
                        COUNT(DISTINCT ad.id) as document_count
                 FROM audits a
                 JOIN departments d ON a.department_id = d.id
                 JOIN users u ON a.auditor_id = u.id
                 LEFT JOIN findings f ON f.audit_id = a.id
                 LEFT JOIN audit_documents ad ON ad.audit_id = a.id
                 WHERE 1=1`;

    if (req.user.role === 'auditor') {
      params.push(req.user.id);
      query += ` AND a.auditor_id = $${params.length}`;
    } else if (req.user.role === 'manager') {
      params.push(req.user.department_id);
      query += ` AND a.department_id = $${params.length}`;
    } else if (req.user.role === 'employee') {
      return res.json({ success: true, data: [] });
    }

    if (status) { params.push(status); query += ` AND a.status = $${params.length}`; }
    if (department_id && req.user.role === 'admin') { params.push(department_id); query += ` AND a.department_id = $${params.length}`; }

    query += ` GROUP BY a.id, d.name, u.name ORDER BY a.created_at DESC`;
    const rows = await AppDataSource.query(query, params);
    res.json({ success: true, data: rows });
  } catch (err) { next(err); }
};

const create = async (req, res, next) => {
  try {
    const { title, department_id, template_id, audit_date, notes } = req.body;
    if (!title || !department_id || !audit_date) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'title, department_id, and audit_date are required' } });
    }
    const repo = getAuditRepo();
    const audit = repo.create({
      title,
      department_id,
      template_id: template_id || null,
      auditor_id: req.user.id,
      audit_date,
      notes: notes || null,
      status: 'draft',
    });
    const saved = await repo.save(audit);
    res.status(201).json({ success: true, data: saved });
  } catch (err) { next(err); }
};

const getOne = async (req, res, next) => {
  try {
    const auditRows = await AppDataSource.query(
      `SELECT a.*, d.name as department_name, u.name as auditor_name, t.name as template_name,
              t.checklist_items
       FROM audits a
       JOIN departments d ON a.department_id = d.id
       JOIN users u ON a.auditor_id = u.id
       LEFT JOIN audit_templates t ON a.template_id = t.id
       WHERE a.id = $1`,
      [req.params.id]
    );
    if (!auditRows[0]) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Audit not found' } });
    if (!canReadAudit(req.user, auditRows[0])) {
      return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Access denied' } });
    }

    const docs = await getDocRepo().find({
      where: { audit_id: req.params.id },
      order: { uploaded_at: 'DESC' },
    });
    const findings = await AppDataSource.query(
      `SELECT f.*, u.name as confirmed_by_name FROM findings f
       LEFT JOIN users u ON f.confirmed_by = u.id
       WHERE f.audit_id = $1 ORDER BY f.created_at DESC`,
      [req.params.id]
    );
    const checklist = await getChecklistRepo().find({
      where: { audit_id: req.params.id },
    });

    res.json({
      success: true,
      data: {
        ...auditRows[0],
        documents: docs,
        findings,
        checklist_responses: checklist,
      }
    });
  } catch (err) { next(err); }
};

const update = async (req, res, next) => {
  try {
    const { title, audit_date, notes, template_id } = req.body;
    const repo = getAuditRepo();
    const existing = await repo.findOneBy({ id: req.params.id });
    if (!existing || !canModifyAudit(req.user, existing)) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Audit not found or not authorized' } });
    }

    const updates = {};
    if (title !== undefined && title !== null) updates.title = title;
    if (audit_date !== undefined && audit_date !== null) updates.audit_date = audit_date;
    if (notes !== undefined && notes !== null) updates.notes = notes;
    if (template_id !== undefined && template_id !== null) updates.template_id = template_id;

    if (Object.keys(updates).length > 0) {
      await repo.update({ id: req.params.id }, updates);
    }
    const updated = await repo.findOneBy({ id: req.params.id });
    res.json({ success: true, data: updated });
  } catch (err) { next(err); }
};

const complete = async (req, res, next) => {
  try {
    const existing = await getAuditRepo().findOne({
      where: { id: req.params.id },
      select: { id: true, auditor_id: true, department_id: true },
    });
    if (!existing) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Audit not found' } });
    if (!canModifyAudit(req.user, existing)) {
      return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Not authorized to complete this audit' } });
    }

    const totalCount = await getFindingRepo().count({ where: { audit_id: req.params.id } });
    if (totalCount === 0) {
      return res.status(422).json({ success: false, error: { code: 'BUSINESS_RULE', message: 'Cannot complete audit with zero findings' } });
    }

    const auditResult = await AppDataSource.query(
      `UPDATE audits SET status = $1 WHERE id = $2
       RETURNING *, (SELECT name FROM departments WHERE id = department_id) as dept_name`,
      ['completed', req.params.id]
    );
    const auditRows = Array.isArray(auditResult[0]) ? auditResult[0] : auditResult;

    // Notify department manager
    try {
      const mgr = await AppDataSource.query(
        'SELECT u.id, u.email, u.name FROM users u JOIN departments d ON d.manager_id = u.id WHERE d.id = $1',
        [auditRows[0].department_id]
      );
      if (mgr[0]) {
        await emailService.sendAuditCompleted(mgr[0].email, mgr[0].name, auditRows[0]);
        await notificationService.create(mgr[0].id, 'audit_completed', 'Audit Completed — Findings Ready',
          `Audit "${auditRows[0].title}" has been completed. ${totalCount} finding(s) require your attention.`, auditRows[0].id, 'audit');
      }
    } catch (e) { console.error('Notify error:', e.message); }

    res.json({ success: true, data: auditRows[0] });
  } catch (err) { next(err); }
};

const uploadDocument = async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ success: false, error: { code: 'NO_FILE', message: 'No file uploaded' } });
    const { id: audit_id } = req.params;

    const auditCheck = await getAuditRepo().findOne({
      where: { id: audit_id },
      select: { id: true, auditor_id: true, department_id: true },
    });
    if (!auditCheck) {
      safeUnlink(req.file.path);
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Audit not found' } });
    }
    if (!canModifyAudit(req.user, auditCheck)) {
      safeUnlink(req.file.path);
      return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Not authorized to upload to this audit' } });
    }

    const filePath = req.file.path.replace(/\\/g, '/');

    let textContent = null;
    if (!isImage(req.file.mimetype, filePath)) {
      textContent = await extractText(filePath, req.file.mimetype);
    }

    const docRepo = getDocRepo();
    const doc = docRepo.create({
      audit_id,
      file_name: req.file.originalname,
      file_path: filePath,
      file_type: req.file.mimetype,
      file_size_bytes: req.file.size,
      text_content: textContent,
      uploaded_by: req.user.id,
    });
    const saved = await docRepo.save(doc);

    await getAuditRepo().update({ id: audit_id, status: 'draft' }, { status: 'in_progress' });
    res.status(201).json({ success: true, data: saved });
  } catch (err) {
    safeUnlink(req.file?.path);
    next(err);
  }
};

const deleteDocument = async (req, res, next) => {
  try {
    const auditCheck = await getAuditRepo().findOne({
      where: { id: req.params.id },
      select: { id: true, auditor_id: true, department_id: true },
    });
    if (!auditCheck) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Audit not found' } });
    if (!canModifyAudit(req.user, auditCheck)) {
      return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Not authorized to modify this audit' } });
    }

    const docRepo = getDocRepo();
    const doc = await docRepo.findOneBy({ id: req.params.docId, audit_id: req.params.id });
    if (!doc) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Document not found' } });
    safeUnlink(doc.file_path);
    await docRepo.delete({ id: req.params.docId });
    res.json({ success: true, message: 'Document deleted' });
  } catch (err) { next(err); }
};

const submitChecklist = async (req, res, next) => {
  try {
    const auditCheck = await getAuditRepo().findOne({
      where: { id: req.params.id },
      select: { id: true, auditor_id: true, department_id: true },
    });
    if (!auditCheck) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Audit not found' } });
    if (!canModifyAudit(req.user, auditCheck)) {
      return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Not authorized to modify this audit' } });
    }

    const { responses } = req.body;
    if (!responses || !Array.isArray(responses)) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'responses array is required' } });
    }
    const checklistRepo = getChecklistRepo();
    await checklistRepo.delete({ audit_id: req.params.id });
    for (const r of responses) {
      await checklistRepo.insert({
        audit_id: req.params.id,
        checklist_item_id: r.checklist_item_id,
        response: r.response,
        comment: r.comment || null,
      });
    }
    res.json({ success: true, message: 'Checklist responses saved' });
  } catch (err) { next(err); }
};

module.exports = { list, create, getOne, update, complete, uploadDocument, deleteDocument, submitChecklist };
