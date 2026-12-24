const router = require('express').Router();
const ctrl = require('../controllers/departments.controller');
const { requireAuth, requireRole } = require('../middleware/auth');

// Allow authenticated staff to read departments for audit creation dropdowns; only Admin can mutate
router.use(requireAuth);
router.get('/', requireRole('admin', 'auditor', 'manager'), ctrl.list);
router.post('/', requireRole('admin'), ctrl.create);
router.get('/:id', requireRole('admin'), ctrl.getOne);
router.put('/:id', requireRole('admin'), ctrl.update);

module.exports = router;
