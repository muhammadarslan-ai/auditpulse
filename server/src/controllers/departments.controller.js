const AppDataSource = require('../config/data-source');
const Department = require('../entities/Department');
const User = require('../entities/User');

const getDeptRepo = () => AppDataSource.getRepository(Department);
const getUserRepo = () => AppDataSource.getRepository(User);

const list = async (req, res, next) => {
  try {
    const rows = await getDeptRepo()
      .createQueryBuilder('d')
      .leftJoin('users', 'u', 'd.manager_id = u.id')
      .leftJoin('users', 'us', 'us.department_id = d.id AND us.is_active = true')
      .select('d.id', 'id')
      .addSelect('d.name', 'name')
      .addSelect('d.description', 'description')
      .addSelect('d.manager_id', 'manager_id')
      .addSelect('d.created_at', 'created_at')
      .addSelect('u.name', 'manager_name')
      .addSelect('COUNT(DISTINCT us.id)', 'user_count')
      .groupBy('d.id')
      .addGroupBy('u.name')
      .orderBy('d.name', 'ASC')
      .getRawMany();

    res.json({ success: true, data: rows });
  } catch (err) { next(err); }
};

const create = async (req, res, next) => {
  try {
    const { name, description, manager_id } = req.body;
    if (!name) return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Name is required' } });

    const repo = getDeptRepo();
    const dept = repo.create({
      name,
      description: description || null,
      manager_id: manager_id || null,
    });
    const saved = await repo.save(dept);

    res.status(201).json({
      success: true,
      data: {
        id: saved.id,
        name: saved.name,
        description: saved.description,
        manager_id: saved.manager_id,
        created_at: saved.created_at,
      },
    });
  } catch (err) { next(err); }
};

const getOne = async (req, res, next) => {
  try {
    const dept = await getDeptRepo().findOne({
      where: { id: req.params.id },
      relations: { manager: true },
    });
    if (!dept) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Department not found' } });

    const users = await getUserRepo().find({
      where: { department_id: req.params.id, is_active: true },
      select: { id: true, name: true, email: true, role: true },
      order: { name: 'ASC' },
    });

    res.json({
      success: true,
      data: {
        id: dept.id,
        name: dept.name,
        description: dept.description,
        manager_id: dept.manager_id,
        created_at: dept.created_at,
        manager_name: dept.manager ? dept.manager.name : null,
        users,
      },
    });
  } catch (err) { next(err); }
};

const update = async (req, res, next) => {
  try {
    const { name, description, manager_id } = req.body;
    const repo = getDeptRepo();
    const existing = await repo.findOneBy({ id: req.params.id });
    if (!existing) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Department not found' } });

    const updates = {};
    if (name !== undefined && name !== null) updates.name = name;
    if (description !== undefined && description !== null) updates.description = description;
    if (manager_id !== undefined && manager_id !== null) updates.manager_id = manager_id;

    if (Object.keys(updates).length > 0) {
      await repo.update({ id: req.params.id }, updates);
    }
    const updated = await repo.findOneBy({ id: req.params.id });

    res.json({
      success: true,
      data: {
        id: updated.id,
        name: updated.name,
        description: updated.description,
        manager_id: updated.manager_id,
        created_at: updated.created_at,
      },
    });
  } catch (err) { next(err); }
};

module.exports = { list, create, getOne, update };
