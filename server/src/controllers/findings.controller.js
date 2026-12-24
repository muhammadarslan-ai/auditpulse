const AppDataSource = require('../config/data-source');
const Audit = require('../entities/Audit');
const Finding = require('../entities/Finding');
const Capa = require('../entities/Capa');
const geminiService = require('../services/gemini.service');

const getAuditRepo = () => AppDataSource.getRepository(Audit);
const getFindingRepo = () => AppDataSource.getRepository(Finding);
const getCapaRepo = () => AppDataSource.getRepository(Capa);

const canReadFinding = (user, row) => {
  if (user.role === 'admin') return true;
  if (user.role === 'auditor') return row.auditor_id === user.id;
  if (user.role === 'manager') return row.department_id === user.department_id;
  return false;
};

const canModifyFinding = (user, row) => {
  if (user.role === 'admin') return true;
  if (user.role === 'auditor') return row.auditor_id === user.id;
  return false;
};

const list = async (req, res, next) => {
  try {
    const { audit_id, severity, status, is_recurring } = req.query;
    const params = [];
    let query = `SELECT f.*, a.title as audit_title, a.department_id,
                        d.name as department_name,
                        u.name as confirmed_by_name
                 FROM findings f
                 JOIN audits a ON f.audit_id = a.id
                 JOIN departments d ON a.department_id = d.id
                 LEFT JOIN users u ON f.confirmed_by = u.id
                 WHERE 1=1`;

    if (req.user.role === 'auditor') { params.push(req.user.id); query += ` AND a.auditor_id = $${params.length}`; }
    else if (req.user.role === 'manager') { params.push(req.user.department_id); query += ` AND a.department_id = $${params.length}`; }
    else if (req.user.role === 'employee') { return res.json({ success: true, data: [] }); }

    if (audit_id) { params.push(audit_id); query += ` AND f.audit_id = $${params.length}`; }
    if (severity) { params.push(severity); query += ` AND f.severity = $${params.length}`; }
    if (status) { params.push(status); query += ` AND f.status = $${params.length}`; }
    if (is_recurring !== undefined) { params.push(is_recurring === 'true'); query += ` AND f.is_recurring = $${params.length}`; }

    query += ' ORDER BY f.created_at DESC';
    const rows = await AppDataSource.query(query, params);
    res.json({ success: true, data: rows });
  } catch (err) { next(err); }
};

const create = async (req, res, next) => {
  try {
    const { audit_id, title, description, severity } = req.body;
    if (!audit_id || !title || !description || !severity) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'audit_id, title, description, severity required' } });
    }
    const audit = await getAuditRepo().findOne({
      where: { id: audit_id },
      select: { id: true, auditor_id: true, department_id: true },
    });
    if (!audit) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Audit not found' } });
    if (!canModifyFinding(req.user, audit)) {
      return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Not authorized to add findings to this audit' } });
    }

    const repo = getFindingRepo();
    const finding = repo.create({
      audit_id,
      title,
      description,
      severity,
      source: 'manual',
    });
    const saved = await repo.save(finding);
    res.status(201).json({ success: true, data: saved });
  } catch (err) { next(err); }
};

const getOne = async (req, res, next) => {
  try {
    const rows = await AppDataSource.query(
      `SELECT f.*, a.title as audit_title, a.auditor_id, a.department_id,
              d.name as department_name, u.name as confirmed_by_name
       FROM findings f JOIN audits a ON f.audit_id = a.id JOIN departments d ON a.department_id = d.id
       LEFT JOIN users u ON f.confirmed_by = u.id WHERE f.id = $1`,
      [req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Finding not found' } });
    if (!canReadFinding(req.user, rows[0])) {
      return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Access denied' } });
    }

    const capa = await getCapaRepo().findOne({
      where: { finding_id: req.params.id },
      select: { id: true, title: true, status: true, severity: true },
    });
    res.json({ success: true, data: { ...rows[0], capa: capa || null } });
  } catch (err) { next(err); }
};

const update = async (req, res, next) => {
  try {
    const existingRows = await AppDataSource.query(
      `SELECT f.id, a.auditor_id, a.department_id FROM findings f JOIN audits a ON f.audit_id = a.id WHERE f.id = $1`,
      [req.params.id]
    );
    if (!existingRows[0]) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Finding not found' } });
    if (!canModifyFinding(req.user, existingRows[0])) {
      return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Not authorized to edit this finding' } });
    }

    const { title, description, severity } = req.body;
    const repo = getFindingRepo();
    const updates = {};
    if (title !== undefined && title !== null) updates.title = title;
    if (description !== undefined && description !== null) updates.description = description;
    if (severity !== undefined && severity !== null) updates.severity = severity;

    if (Object.keys(updates).length > 0) {
      await repo.update({ id: req.params.id }, updates);
    }
    const updated = await repo.findOneBy({ id: req.params.id });
    res.json({ success: true, data: updated });
  } catch (err) { next(err); }
};

const confirm = async (req, res, next) => {
  try {
    const existingRows = await AppDataSource.query(
      `SELECT f.id, a.auditor_id, a.department_id FROM findings f JOIN audits a ON f.audit_id = a.id WHERE f.id = $1`,
      [req.params.id]
    );
    if (!existingRows[0]) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Finding not found' } });
    if (!canModifyFinding(req.user, existingRows[0])) {
      return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Not authorized to confirm this finding' } });
    }

    const confirmResult = await AppDataSource.query(
      `UPDATE findings SET confirmed_by=$1, confirmed_at=NOW(), status='open'
       WHERE id=$2 AND confirmed_by IS NULL RETURNING *`,
      [req.user.id, req.params.id]
    );
    const rows = Array.isArray(confirmResult[0]) ? confirmResult[0] : confirmResult;
    if (!rows[0]) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Finding not found or already confirmed' } });

    // Background recurring check
    AppDataSource.query('SELECT id, title, description FROM findings WHERE id != $1 ORDER BY created_at DESC LIMIT 50', [req.params.id])
      .then(historical => geminiService.checkRecurring(rows[0].title, rows[0].description, historical))
      .then(recurResult => {
        if (recurResult.is_recurring) {
          getFindingRepo().update({ id: req.params.id }, { is_recurring: true }).catch(() => {});
        }
      })
      .catch(() => {});

    res.json({ success: true, data: rows[0] });
  } catch (err) { next(err); }
};

const deleteFinding = async (req, res, next) => {
  try {
    const existingRows = await AppDataSource.query(
      `SELECT f.id, a.auditor_id, a.department_id FROM findings f JOIN audits a ON f.audit_id = a.id WHERE f.id = $1`,
      [req.params.id]
    );
    if (!existingRows[0]) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Finding not found' } });
    if (!canModifyFinding(req.user, existingRows[0])) {
      return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Not authorized to delete this finding' } });
    }

    const deleteResult = await AppDataSource.query(
      `DELETE FROM findings WHERE id=$1 AND source='ai_suggested' AND confirmed_by IS NULL RETURNING id`,
      [req.params.id]
    );
    const deleted = Array.isArray(deleteResult[0]) ? deleteResult[0] : deleteResult;
    if (!deleted[0]) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Finding not found or cannot be deleted (already confirmed or manual)' } });
    res.json({ success: true, message: 'Finding deleted' });
  } catch (err) { next(err); }
};

module.exports = { list, create, getOne, update, confirm, deleteFinding };
