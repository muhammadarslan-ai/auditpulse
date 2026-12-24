const router = require('express').Router();
const ctrl = require('../controllers/users.controller');
const { requireAuth, requireRole } = require('../middleware/auth');

// Allow managers to list employees for CAPA assignment; all other user management is Admin only
router.use(requireAuth);
router.get('/', requireRole('admin', 'manager'), ctrl.listUsers);
router.post('/', requireRole('admin'), ctrl.createUser);
router.get('/:id', requireRole('admin'), ctrl.getUser);
router.put('/:id', requireRole('admin'), ctrl.updateUser);
router.patch('/:id/deactivate', requireRole('admin'), ctrl.deactivateUser);
router.patch('/:id/reactivate', requireRole('admin'), ctrl.reactivateUser);

module.exports = router;
