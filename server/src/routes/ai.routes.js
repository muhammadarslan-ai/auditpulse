const router = require('express').Router();
const ctrl = require('../controllers/ai.controller');
const { requireAuth, requireRole } = require('../middleware/auth');

router.use(requireAuth);
router.get('/status', requireRole('auditor', 'manager', 'admin'), ctrl.getStatus);
router.post('/suggest-questions', requireRole('auditor', 'manager', 'admin'), ctrl.suggestQuestions);
router.post('/summarize-audit', requireRole('auditor', 'manager', 'admin'), ctrl.summarizeAudit);
router.post('/recurring-check', requireRole('auditor', 'manager', 'admin'), ctrl.recurringCheck);
router.post('/classify-finding', requireRole('auditor', 'manager', 'admin'), ctrl.classifyFinding);

module.exports = router;
