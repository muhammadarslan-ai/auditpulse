const AppDataSource = require('../config/data-source');
const AuditTemplate = require('../entities/AuditTemplate');

const getTemplateRepo = () => AppDataSource.getRepository(AuditTemplate);

const list = async (req, res, next) => {
  try {
    const rows = await getTemplateRepo()
      .createQueryBuilder('t')
      .leftJoin('users', 'u', 't.created_by = u.id')
      .select('t.id', 'id')
      .addSelect('t.name', 'name')
      .addSelect('t.audit_type', 'audit_type')
      .addSelect('t.checklist_items', 'checklist_items')
      .addSelect('t.created_by', 'created_by')
      .addSelect('t.is_active', 'is_active')
      .addSelect('t.created_at', 'created_at')
      .addSelect('u.name', 'created_by_name')
      .orderBy('t.created_at', 'DESC')
      .getRawMany();

    res.json({ success: true, data: rows });
  } catch (err) { next(err); }
};

const create = async (req, res, next) => {
  try {
    const { name, audit_type, checklist_items } = req.body;
    if (!name || !audit_type || !checklist_items) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'name, audit_type, and checklist_items are required' } });
    }
    const repo = getTemplateRepo();
    const tpl = repo.create({
      name,
      audit_type,
      checklist_items,
      created_by: req.user.id,
    });
    const saved = await repo.save(tpl);
    res.status(201).json({ success: true, data: saved });
  } catch (err) { next(err); }
};

const getOne = async (req, res, next) => {
  try {
    const tpl = await getTemplateRepo().findOneBy({ id: req.params.id });
    if (!tpl) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Template not found' } });
    res.json({ success: true, data: tpl });
  } catch (err) { next(err); }
};

const update = async (req, res, next) => {
  try {
    const { name, audit_type, checklist_items } = req.body;
    const repo = getTemplateRepo();
    const existing = await repo.findOneBy({ id: req.params.id });
    if (!existing) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Template not found' } });

    const updates = {};
    if (name !== undefined && name !== null) updates.name = name;
    if (audit_type !== undefined && audit_type !== null) updates.audit_type = audit_type;
    if (checklist_items !== undefined && checklist_items !== null) updates.checklist_items = checklist_items;

    if (Object.keys(updates).length > 0) {
      await repo.update({ id: req.params.id }, updates);
    }
    const updated = await repo.findOneBy({ id: req.params.id });
    res.json({ success: true, data: updated });
  } catch (err) { next(err); }
};

const deactivate = async (req, res, next) => {
  try {
    await getTemplateRepo().update({ id: req.params.id }, { is_active: false });
    res.json({ success: true, message: 'Template deactivated' });
  } catch (err) { next(err); }
};

module.exports = { list, create, getOne, update, deactivate };
