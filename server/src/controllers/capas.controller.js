const AppDataSource = require('../config/data-source');
const Capa = require('../entities/Capa');
const CapaEvidence = require('../entities/CapaEvidence');
const Finding = require('../entities/Finding');
const User = require('../entities/User');
const emailService = require('../services/email.service');
const notificationService = require('../services/notification.service');
const fs = require('fs');

const getCapaRepo = () => AppDataSource.getRepository(Capa);
const getEvidenceRepo = () => AppDataSource.getRepository(CapaEvidence);
const getFindingRepo = () => AppDataSource.getRepository(Finding);
const getUserRepo = () => AppDataSource.getRepository(User);

const safeUnlink = (filePath) => {
  try {
    if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch (_) {}
};

const fetchCapaContext = async (capaId) => {
  const rows = await AppDataSource.query(
    `SELECT c.*, a.department_id, a.auditor_id
     FROM capas c
     LEFT JOIN findings f ON c.finding_id = f.id
     LEFT JOIN audits a ON f.audit_id = a.id
     WHERE c.id = $1`,
    [capaId]
  );
  return rows[0] || null;
};

const canManageCapa = (user, capa) => {
  if (user.role === 'admin') return true;
  if (user.role === 'manager') {
    return capa.department_id === user.department_id || (!capa.finding_id && capa.created_by === user.id);
  }
  return false;
};

const list = async (req, res, next) => {
  try {
    const { status, assigned_to, overdue } = req.query;
    const params = [];
    let query = `SELECT c.*, f.title as finding_title, f.audit_id,
                        u1.name as created_by_name, u2.name as assigned_to_name, u2.email as assigned_to_email,
                        d.name as department_name, a.department_id
                 FROM capas c
                 LEFT JOIN findings f ON c.finding_id = f.id
                 LEFT JOIN audits a ON f.audit_id = a.id
                 LEFT JOIN departments d ON a.department_id = d.id
                 LEFT JOIN users u1 ON c.created_by = u1.id
                 LEFT JOIN users u2 ON c.assigned_to = u2.id
                 WHERE 1=1`;

    if (req.user.role === 'manager') {
      params.push(req.user.department_id);
      const deptParam = params.length;
      params.push(req.user.id);
      const mgrParam = params.length;
      query += ` AND (a.department_id = $${deptParam} OR (c.finding_id IS NULL AND c.created_by = $${mgrParam}))`;
    } else if (req.user.role === 'auditor') {
      params.push(req.user.id);
      query += ` AND a.auditor_id = $${params.length}`;
    } else if (req.user.role === 'employee') {
      params.push(req.user.id);
      query += ` AND c.assigned_to = $${params.length}`;
    }

    if (status) { params.push(status); query += ` AND c.status = $${params.length}`; }
    if (assigned_to) { params.push(assigned_to); query += ` AND c.assigned_to = $${params.length}`; }
    if (overdue === 'true') query += ` AND c.due_date < CURRENT_DATE AND c.status != 'closed'`;

    query += ' ORDER BY c.created_at DESC';
    const rows = await AppDataSource.query(query, params);
    res.json({ success: true, data: rows });
  } catch (err) { next(err); }
};

const create = async (req, res, next) => {
  try {
    const { finding_id, title, description, required_action, severity, assigned_to, due_date } = req.body;
    if (!title || !description || !required_action || !severity || !assigned_to || !due_date) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'All fields required' } });
    }

    if (finding_id && req.user.role === 'manager') {
      const fCheck = await AppDataSource.query(
        `SELECT a.department_id FROM findings f JOIN audits a ON f.audit_id = a.id WHERE f.id = $1`,
        [finding_id]
      );
      if (!fCheck[0]) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Finding not found' } });
      if (fCheck[0].department_id !== req.user.department_id) {
        return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Cannot create CAPA for another department' } });
      }
    }

    const capaRepo = getCapaRepo();
    const capaEntity = capaRepo.create({
      finding_id: finding_id || null,
      title,
      description,
      required_action,
      severity,
      assigned_to,
      created_by: req.user.id,
      due_date,
    });
    const capa = await capaRepo.save(capaEntity);

    if (finding_id) {
      await getFindingRepo().update({ id: finding_id }, { status: 'capa_created' });
    }

    const emp = await getUserRepo().findOne({
      where: { id: assigned_to },
      select: { name: true, email: true },
    });
    if (emp) {
      try {
        await emailService.sendCapaAssigned(emp.email, emp.name, capa);
        await notificationService.create(assigned_to, 'capa_assigned', 'New CAPA Assigned to You',
          `You have been assigned: "${title}". Due: ${due_date}. Severity: ${severity.toUpperCase()}.`, capa.id, 'capa');
      } catch (e) { console.error('Email error:', e.message); }
    }

    res.status(201).json({ success: true, data: capa });
  } catch (err) { next(err); }
};

const getOne = async (req, res, next) => {
  try {
    const rows = await AppDataSource.query(
      `SELECT c.*, f.title as finding_title, f.description as finding_description, f.audit_id,
              a.title as audit_title, a.auditor_id, d.name as department_name, a.department_id,
              u1.name as created_by_name, u2.name as assigned_to_name, u2.email as assigned_to_email
       FROM capas c
       LEFT JOIN findings f ON c.finding_id = f.id
       LEFT JOIN audits a ON f.audit_id = a.id
       LEFT JOIN departments d ON a.department_id = d.id
       LEFT JOIN users u1 ON c.created_by = u1.id
       LEFT JOIN users u2 ON c.assigned_to = u2.id
       WHERE c.id = $1`,
      [req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'CAPA not found' } });

    const capa = rows[0];
    const allowed =
      req.user.role === 'admin' ||
      (req.user.role === 'employee' && capa.assigned_to === req.user.id) ||
      (req.user.role === 'manager' && canManageCapa(req.user, capa)) ||
      (req.user.role === 'auditor' && capa.auditor_id === req.user.id);
    if (!allowed) {
      return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Access denied' } });
    }

    const evidence = await AppDataSource.query(
      'SELECT ce.*, u.name as uploaded_by_name FROM capa_evidence ce LEFT JOIN users u ON ce.uploaded_by = u.id WHERE ce.capa_id = $1 ORDER BY ce.uploaded_at DESC',
      [req.params.id]
    );

    res.json({ success: true, data: { ...capa, evidence } });
  } catch (err) { next(err); }
};

const update = async (req, res, next) => {
  try {
    const existing = await fetchCapaContext(req.params.id);
    if (!existing) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'CAPA not found' } });
    if (!canManageCapa(req.user, existing)) {
      return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Not authorized to update this CAPA' } });
    }
    if (existing.status !== 'open') {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'CAPA not found or not editable' } });
    }

    const { title, description, required_action, severity, due_date } = req.body;
    const updates = {};
    if (title !== undefined && title !== null) updates.title = title;
    if (description !== undefined && description !== null) updates.description = description;
    if (required_action !== undefined && required_action !== null) updates.required_action = required_action;
    if (severity !== undefined && severity !== null) updates.severity = severity;
    if (due_date !== undefined && due_date !== null) updates.due_date = due_date;

    const repo = getCapaRepo();
    if (Object.keys(updates).length > 0) {
      await repo.update({ id: req.params.id, status: 'open' }, updates);
    }
    const updated = await repo.findOneBy({ id: req.params.id });
    res.json({ success: true, data: updated });
  } catch (err) { next(err); }
};

const uploadEvidence = async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ success: false, error: { code: 'NO_FILE', message: 'No file uploaded' } });
    const existing = await fetchCapaContext(req.params.id);
    if (!existing) {
      safeUnlink(req.file.path);
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'CAPA not found' } });
    }
    const allowed =
      req.user.role === 'admin' ||
      (req.user.role === 'employee' && existing.assigned_to === req.user.id) ||
      (req.user.role === 'manager' && canManageCapa(req.user, existing));
    if (!allowed) {
      safeUnlink(req.file.path);
      return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Not authorized to upload evidence to this CAPA' } });
    }

    const { description } = req.body;
    const evRepo = getEvidenceRepo();
    const ev = evRepo.create({
      capa_id: req.params.id,
      file_name: req.file.originalname,
      file_path: req.file.path.replace(/\\/g, '/'),
      file_type: req.file.mimetype,
      description: description || null,
      uploaded_by: req.user.id,
    });
    const saved = await evRepo.save(ev);
    res.status(201).json({ success: true, data: saved });
  } catch (err) {
    safeUnlink(req.file?.path);
    next(err);
  }
};

const submit = async (req, res, next) => {
  try {
    const capa = await getCapaRepo().findOneBy({ id: req.params.id, assigned_to: req.user.id });
    if (!capa) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'CAPA not found or not assigned to you' } });

    const evidenceCount = await getEvidenceRepo().count({ where: { capa_id: req.params.id } });
    if (evidenceCount === 0) {
      return res.status(422).json({ success: false, error: { code: 'BUSINESS_RULE', message: 'Please upload at least one evidence file before submitting' } });
    }

    const updatedResult = await AppDataSource.query(
      `UPDATE capas SET status='pending_review', completed_at=NOW() WHERE id=$1 RETURNING *`,
      [req.params.id]
    );
    const updatedRows = Array.isArray(updatedResult[0]) ? updatedResult[0] : updatedResult;

    try {
      const mgr = await AppDataSource.query(
        `SELECT u.email, u.name, u.id FROM capas c
         LEFT JOIN findings f ON c.finding_id = f.id
         LEFT JOIN audits a ON f.audit_id = a.id
         LEFT JOIN departments d ON a.department_id = d.id
         LEFT JOIN users u ON d.manager_id = u.id
         WHERE c.id = $1`, [req.params.id]
      );
      if (mgr[0]?.email) {
        await emailService.sendEvidenceSubmitted(mgr[0].email, mgr[0].name, updatedRows[0], req.user.name);
        await notificationService.create(mgr[0].id, 'evidence_submitted', 'Evidence Submitted for Review',
          `${req.user.name} submitted evidence for CAPA: "${updatedRows[0].title}". Please review.`, req.params.id, 'capa');
      }
    } catch (e) { console.error('Notify error:', e.message); }

    res.json({ success: true, data: updatedRows[0] });
  } catch (err) { next(err); }
};

const approve = async (req, res, next) => {
  try {
    const existing = await fetchCapaContext(req.params.id);
    if (!existing) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'CAPA not found' } });
    if (!canManageCapa(req.user, existing)) {
      return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Not authorized to approve this CAPA' } });
    }

    const updatedResult = await AppDataSource.query(
      `UPDATE capas SET status='closed', closed_at=NOW() WHERE id=$1 AND status='pending_review' RETURNING *`,
      [req.params.id]
    );
    const updatedRows = Array.isArray(updatedResult[0]) ? updatedResult[0] : updatedResult;
    if (!updatedRows[0]) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'CAPA not found or not pending review' } });

    if (updatedRows[0].finding_id) {
      await getFindingRepo().update({ id: updatedRows[0].finding_id }, { status: 'closed' });
    }

    try {
      const emp = await getUserRepo().findOne({
        where: { id: updatedRows[0].assigned_to },
        select: { email: true, name: true },
      });
      if (emp) {
        await emailService.sendCapaApproved(emp.email, emp.name, updatedRows[0]);
        await notificationService.create(updatedRows[0].assigned_to, 'capa_approved', 'Corrective Action Approved ✓',
          `Your CAPA "${updatedRows[0].title}" has been approved and closed.`, req.params.id, 'capa');
      }
    } catch (e) { console.error('Notify error:', e.message); }

    res.json({ success: true, data: updatedRows[0] });
  } catch (err) { next(err); }
};

const reject = async (req, res, next) => {
  try {
    const { comment } = req.body;
    if (!comment) return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Rejection comment required' } });

    const existing = await fetchCapaContext(req.params.id);
    if (!existing) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'CAPA not found' } });
    if (!canManageCapa(req.user, existing)) {
      return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Not authorized to reject this CAPA' } });
    }

    const updatedResult = await AppDataSource.query(
      `UPDATE capas SET status='resubmit_required', rejection_comment=$1 WHERE id=$2 AND status='pending_review' RETURNING *`,
      [comment, req.params.id]
    );
    const updatedRows = Array.isArray(updatedResult[0]) ? updatedResult[0] : updatedResult;
    if (!updatedRows[0]) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'CAPA not found or not pending review' } });

    try {
      const emp = await getUserRepo().findOne({
        where: { id: updatedRows[0].assigned_to },
        select: { email: true, name: true },
      });
      if (emp) {
        await emailService.sendCapaRejected(emp.email, emp.name, updatedRows[0], comment);
        await notificationService.create(updatedRows[0].assigned_to, 'capa_rejected', 'Corrective Action Rejected — Please Resubmit',
          `Your CAPA "${updatedRows[0].title}" was rejected. Reason: ${comment}`, req.params.id, 'capa');
      }
    } catch (e) { console.error('Notify error:', e.message); }

    res.json({ success: true, data: updatedRows[0] });
  } catch (err) { next(err); }
};

const myCapas = async (req, res, next) => {
  try {
    const rows = await AppDataSource.query(
      `SELECT c.*, u.name as created_by_name FROM capas c
       LEFT JOIN users u ON c.created_by = u.id
       WHERE c.assigned_to = $1 ORDER BY c.created_at DESC`,
      [req.user.id]
    );
    res.json({ success: true, data: rows });
  } catch (err) { next(err); }
};

module.exports = { list, create, getOne, update, uploadEvidence, submit, approve, reject, myCapas };
