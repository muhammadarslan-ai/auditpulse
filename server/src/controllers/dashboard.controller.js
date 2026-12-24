const AppDataSource = require('../config/data-source');

const getAuditScope = (user, alias = 'a', params = []) => {
  if (user.role === 'manager') {
    params.push(user.department_id);
    return `AND ${alias}.department_id = $${params.length}`;
  }
  if (user.role === 'auditor') {
    params.push(user.id);
    return `AND ${alias}.auditor_id = $${params.length}`;
  }
  return '';
};

const stats = async (req, res, next) => {
  try {
    if (req.user.role === 'employee') {
      const [myOpen, myOverdue, myPending, myClosed] = await Promise.all([
        AppDataSource.query(`SELECT COUNT(*) FROM capas WHERE assigned_to=$1 AND status='open'`, [req.user.id]),
        AppDataSource.query(`SELECT COUNT(*) FROM capas WHERE assigned_to=$1 AND due_date < CURRENT_DATE AND status!='closed'`, [req.user.id]),
        AppDataSource.query(`SELECT COUNT(*) FROM capas WHERE assigned_to=$1 AND status='pending_review'`, [req.user.id]),
        AppDataSource.query(`SELECT COUNT(*) FROM capas WHERE assigned_to=$1 AND status='closed'`, [req.user.id]),
      ]);
      return res.json({
        success: true,
        data: {
          my_open_capas: parseInt(myOpen[0].count, 10),
          my_overdue_capas: parseInt(myOverdue[0].count, 10),
          my_pending_capas: parseInt(myPending[0].count, 10),
          my_closed_capas: parseInt(myClosed[0].count, 10),
        }
      });
    }

    const params = [];
    const deptFilter = getAuditScope(req.user, 'a', params);

    const [totalAudits, openFindings, criticalFindings, openCapas, overdueCapas, closedThisMonth] = await Promise.all([
      AppDataSource.query(`SELECT COUNT(*) FROM audits a WHERE 1=1 ${deptFilter}`, params),
      AppDataSource.query(`SELECT COUNT(*) FROM findings f JOIN audits a ON f.audit_id = a.id WHERE f.status = 'open' ${deptFilter}`, params),
      AppDataSource.query(`SELECT COUNT(*) FROM findings f JOIN audits a ON f.audit_id = a.id WHERE f.severity = 'critical' AND f.status = 'open' ${deptFilter}`, params),
      AppDataSource.query(`SELECT COUNT(*) FROM capas c LEFT JOIN findings f ON c.finding_id = f.id LEFT JOIN audits a ON f.audit_id = a.id WHERE c.status != 'closed' ${deptFilter}`, params),
      AppDataSource.query(`SELECT COUNT(*) FROM capas c LEFT JOIN findings f ON c.finding_id = f.id LEFT JOIN audits a ON f.audit_id = a.id WHERE c.due_date < CURRENT_DATE AND c.status != 'closed' ${deptFilter}`, params),
      AppDataSource.query(`SELECT COUNT(*) FROM capas c LEFT JOIN findings f ON c.finding_id = f.id LEFT JOIN audits a ON f.audit_id = a.id WHERE c.status = 'closed' AND c.closed_at >= date_trunc('month', CURRENT_DATE) ${deptFilter}`, params),
    ]);

    res.json({
      success: true,
      data: {
        total_audits: parseInt(totalAudits[0].count, 10),
        open_findings: parseInt(openFindings[0].count, 10),
        critical_findings: parseInt(criticalFindings[0].count, 10),
        open_capas: parseInt(openCapas[0].count, 10),
        overdue_capas: parseInt(overdueCapas[0].count, 10),
        closed_this_month: parseInt(closedThisMonth[0].count, 10),
      }
    });
  } catch (err) { next(err); }
};

const findingsByDept = async (req, res, next) => {
  try {
    const params = [];
    const scope = getAuditScope(req.user, 'a', params);
    const rows = await AppDataSource.query(`
      SELECT d.name as department, COUNT(f.id) as count,
             COUNT(CASE WHEN f.severity='critical' THEN 1 END) as critical,
             COUNT(CASE WHEN f.severity='major' THEN 1 END) as major,
             COUNT(CASE WHEN f.severity='minor' THEN 1 END) as minor,
             COUNT(CASE WHEN f.severity='observation' THEN 1 END) as observation
      FROM departments d
      LEFT JOIN audits a ON a.department_id = d.id ${scope}
      LEFT JOIN findings f ON f.audit_id = a.id
      GROUP BY d.name ORDER BY count DESC
    `, params);
    res.json({ success: true, data: rows });
  } catch (err) { next(err); }
};

const capaStatusDist = async (req, res, next) => {
  try {
    const params = [];
    const scope = getAuditScope(req.user, 'a', params);
    const rows = await AppDataSource.query(`
      SELECT c.status, COUNT(*) as count
      FROM capas c
      LEFT JOIN findings f ON c.finding_id = f.id
      LEFT JOIN audits a ON f.audit_id = a.id
      WHERE 1=1 ${scope}
      GROUP BY c.status
    `, params);
    res.json({ success: true, data: rows });
  } catch (err) { next(err); }
};

const auditsOverTime = async (req, res, next) => {
  try {
    const params = [];
    const scope = getAuditScope(req.user, 'a', params);
    const rows = await AppDataSource.query(`
      SELECT TO_CHAR(DATE_TRUNC('month', a.created_at), 'Mon YYYY') as month,
             DATE_TRUNC('month', a.created_at) as month_date,
             COUNT(*) as count
      FROM audits a
      WHERE a.created_at >= NOW() - INTERVAL '12 months' ${scope}
      GROUP BY month_date, month ORDER BY month_date
    `, params);
    res.json({ success: true, data: rows });
  } catch (err) { next(err); }
};

const overdueCapas = async (req, res, next) => {
  try {
    const params = [];
    const scope = getAuditScope(req.user, 'a', params);
    const query = `
      SELECT c.id, c.title, c.due_date, c.severity, c.status,
             u.name as employee_name, d.name as department_name,
             CURRENT_DATE - c.due_date as days_overdue
      FROM capas c
      JOIN users u ON c.assigned_to = u.id
      LEFT JOIN findings f ON c.finding_id = f.id
      LEFT JOIN audits a ON f.audit_id = a.id
      LEFT JOIN departments d ON a.department_id = d.id
      WHERE c.due_date < CURRENT_DATE AND c.status != 'closed' ${scope}
      ORDER BY c.due_date ASC LIMIT 20`;
    const rows = await AppDataSource.query(query, params);
    res.json({ success: true, data: rows });
  } catch (err) { next(err); }
};

const recurringFindings = async (req, res, next) => {
  try {
    const params = [];
    const scope = getAuditScope(req.user, 'a', params);
    const rows = await AppDataSource.query(`
      SELECT f.*, a.title as audit_title, d.name as department_name
      FROM findings f
      JOIN audits a ON f.audit_id = a.id
      JOIN departments d ON a.department_id = d.id
      WHERE f.is_recurring = true ${scope}
      ORDER BY f.created_at DESC LIMIT 20
    `, params);
    res.json({ success: true, data: rows });
  } catch (err) { next(err); }
};

const severityBreakdown = async (req, res, next) => {
  try {
    const params = [];
    const scope = getAuditScope(req.user, 'a', params);
    const rows = await AppDataSource.query(`
      SELECT f.severity, COUNT(*) as count
      FROM findings f
      JOIN audits a ON f.audit_id = a.id
      WHERE 1=1 ${scope}
      GROUP BY f.severity
    `, params);
    res.json({ success: true, data: rows });
  } catch (err) { next(err); }
};

module.exports = { stats, findingsByDept, capaStatusDist, auditsOverTime, overdueCapas, recurringFindings, severityBreakdown };
