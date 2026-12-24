const AppDataSource = require('../config/data-source');
const Notification = require('../entities/Notification');
const emailService = require('../services/email.service');

const getNotifRepo = () => AppDataSource.getRepository(Notification);

const list = async (req, res, next) => {
  try {
    const { page = 1, limit = 20 } = req.query;
    const safePage = Math.max(1, parseInt(page, 10) || 1);
    const safeLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const offset = (safePage - 1) * safeLimit;

    const repo = getNotifRepo();
    const rows = await repo.find({
      where: { user_id: req.user.id },
      order: { created_at: 'DESC' },
      take: safeLimit,
      skip: offset,
    });
    const unreadCount = await repo.count({
      where: { user_id: req.user.id, is_read: false },
    });

    res.json({ success: true, data: rows, unread_count: unreadCount });
  } catch (err) { next(err); }
};

const markRead = async (req, res, next) => {
  try {
    await getNotifRepo().update(
      { id: req.params.id, user_id: req.user.id },
      { is_read: true }
    );
    res.json({ success: true, message: 'Notification marked as read' });
  } catch (err) { next(err); }
};

const markAllRead = async (req, res, next) => {
  try {
    await getNotifRepo().update(
      { user_id: req.user.id },
      { is_read: true }
    );
    res.json({ success: true, message: 'All notifications marked as read' });
  } catch (err) { next(err); }
};

const deleteOne = async (req, res, next) => {
  try {
    await getNotifRepo().delete({ id: req.params.id, user_id: req.user.id });
    res.json({ success: true, message: 'Notification deleted' });
  } catch (err) { next(err); }
};

const getEmailStatus = async (req, res) => {
  const status = emailService.getEmailStatus();
  const verification = req.query.verify === 'true' ? await emailService.verifyConnection() : null;
  res.json({ success: true, data: { ...status, ...(verification ? { verification } : {}) } });
};

const sendTestEmail = async (req, res, next) => {
  try {
    const to = String(req.body?.to || '').trim();
    if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'A valid recipient email address ("to") is required' },
      });
    }
    const result = await emailService.sendTestEmail(to);
    const httpStatus = result.status === 'sent' ? 200 : result.status === 'skipped' ? 503 : 502;
    res.status(httpStatus).json({ success: result.status === 'sent', data: result });
  } catch (err) { next(err); }
};

module.exports = { list, markRead, markAllRead, deleteOne, getEmailStatus, sendTestEmail };
