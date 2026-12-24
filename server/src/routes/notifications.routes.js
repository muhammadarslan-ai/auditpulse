const router = require('express').Router();
const ctrl = require('../controllers/notifications.controller');
const { requireAuth, requireRole } = require('../middleware/auth');

router.use(requireAuth);
router.get('/email-status', requireRole('admin'), ctrl.getEmailStatus);
router.post('/test-email', requireRole('admin'), ctrl.sendTestEmail);
router.get('/', ctrl.list);
router.patch('/read-all', ctrl.markAllRead);
router.patch('/:id/read', ctrl.markRead);
router.delete('/:id', ctrl.deleteOne);

module.exports = router;
