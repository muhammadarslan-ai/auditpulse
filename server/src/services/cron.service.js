const cron = require('node-cron');
const AppDataSource = require('../config/data-source');
const Capa = require('../entities/Capa');
const emailService = require('./email.service');
const notificationService = require('./notification.service');

const hasSentNotificationToday = async (userId, type, relatedId) => {
  if (!userId) return false;
  const rows = await AppDataSource.query(
    `SELECT id FROM notifications
     WHERE user_id = $1 AND type = $2 AND related_id IS NOT DISTINCT FROM $3
       AND created_at::date = CURRENT_DATE
     LIMIT 1`,
    [userId, type, relatedId]
  );
  return rows.length > 0;
};

const runDeadlineChecks = async () => {
  console.log('[CRON] Running daily CAPA deadline checks...');
  const summary = { approaching: 0, overdue: 0, manager_alerts: 0, skipped_duplicates: 0 };

  // 1. Approaching deadline (due in 3 days)
  const approaching = await AppDataSource.query(`
    SELECT c.*, u.id as assignee_id, u.email, u.name
    FROM capas c JOIN users u ON c.assigned_to = u.id
    WHERE c.due_date = CURRENT_DATE + INTERVAL '3 days'
      AND c.status NOT IN ('closed', 'pending_review')
  `);
  for (const capa of approaching) {
    try {
      if (await hasSentNotificationToday(capa.assignee_id, 'capa_due_soon', capa.id)) {
        summary.skipped_duplicates++;
        continue;
      }
      await emailService.sendDeadlineApproaching(capa.email, capa.name, capa);
      await notificationService.create(
        capa.assignee_id,
        'capa_due_soon',
        'CAPA Due in 3 Days',
        `Reminder: "${capa.title}" is due on ${capa.due_date}.`,
        capa.id,
        'capa'
      );
      summary.approaching++;
    } catch (e) {
      console.error('[CRON] Approaching email error:', e.message);
    }
  }

  // 2. Overdue CAPAs
  const overdue = await AppDataSource.query(`
    SELECT c.*, u.id as assignee_id, u.email, u.name
    FROM capas c JOIN users u ON c.assigned_to = u.id
    WHERE c.due_date < CURRENT_DATE
      AND c.status NOT IN ('closed', 'pending_review')
  `);
  const capaRepo = AppDataSource.getRepository(Capa);
  for (const capa of overdue) {
    try {
      await capaRepo.update({ id: capa.id }, { is_overdue: true });
      if (await hasSentNotificationToday(capa.assignee_id, 'capa_overdue', capa.id)) {
        summary.skipped_duplicates++;
        continue;
      }
      await emailService.sendOverdue(capa.email, capa.name, capa);
      await notificationService.create(
        capa.assignee_id,
        'capa_overdue',
        'CAPA Overdue',
        `OVERDUE: "${capa.title}" passed its due date (${capa.due_date}).`,
        capa.id,
        'capa'
      );
      summary.overdue++;
    } catch (e) {
      console.error('[CRON] Overdue email error:', e.message);
    }
  }

  // 3. Notify department managers of overdue CAPAs
  const managerOverdue = await AppDataSource.query(`
    SELECT DISTINCT mgr.id as mgr_id, mgr.email, mgr.name, COUNT(c.id) as overdue_count
    FROM capas c
    JOIN findings f ON c.finding_id = f.id
    JOIN audits a ON f.audit_id = a.id
    JOIN departments d ON a.department_id = d.id
    JOIN users mgr ON d.manager_id = mgr.id
    WHERE c.due_date < CURRENT_DATE AND c.status NOT IN ('closed', 'pending_review')
    GROUP BY mgr.id, mgr.email, mgr.name
  `);
  for (const mgr of managerOverdue) {
    try {
      if (await hasSentNotificationToday(mgr.mgr_id, 'capa_overdue_summary', null)) {
        summary.skipped_duplicates++;
        continue;
      }
      await emailService.sendOverdue(mgr.email, mgr.name, {
        title: `${mgr.overdue_count} CAPAs are overdue in your department`,
        due_date: 'Past due',
        severity: 'critical',
      });
      await notificationService.create(
        mgr.mgr_id,
        'capa_overdue_summary',
        'Overdue CAPAs in Your Department',
        `${mgr.overdue_count} CAPA(s) in your department are currently overdue.`,
        null,
        'capa'
      );
      summary.manager_alerts++;
    } catch (e) {
      console.error('[CRON] Manager notify error:', e.message);
    }
  }

  console.log(`[CRON] Done. Approaching: ${summary.approaching}, Overdue: ${summary.overdue}, Manager alerts: ${summary.manager_alerts}, Duplicates skipped: ${summary.skipped_duplicates}`);
  return summary;
};

const startCronJobs = () => {
  const schedule = process.env.CRON_SCHEDULE || '0 8 * * *';
  const timezone = process.env.CRON_TIMEZONE || undefined;

  cron.schedule(
    schedule,
    async () => {
      try {
        await runDeadlineChecks();
      } catch (err) {
        console.error('[CRON] Fatal error:', err.message);
      }
    },
    timezone ? { timezone } : undefined
  );

  console.log(`✅ Cron jobs started (schedule: "${schedule}"${timezone ? `, timezone: ${timezone}` : ''})`);
};

module.exports = { startCronJobs, runDeadlineChecks };
