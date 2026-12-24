const router = require('express').Router();
const ctrl = require('../controllers/templates.controller');
const { requireAuth, requireRole } = require('../middleware/auth');

// Allow auditors/managers to read templates when creating/viewing audits; only Admin can mutate
router.use(requireAuth);
router.get('/', requireRole('admin', 'auditor', 'manager'), ctrl.list);
router.post('/', requireRole('admin'), ctrl.create);
router.get('/:id', requireRole('admin', 'auditor', 'manager'), ctrl.getOne);
router.put('/:id', requireRole('admin'), ctrl.update);
router.patch('/:id/deactivate', requireRole('admin'), ctrl.deactivate);

module.exports = router;
