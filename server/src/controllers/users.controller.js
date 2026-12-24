const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const AppDataSource = require('../config/data-source');
const User = require('../entities/User');
const emailService = require('../services/email.service');

const getUserRepo = () => AppDataSource.getRepository(User);

const generateTempPassword = () => {
  // 12 random base64url chars (~72 bits entropy) + guaranteed complexity characters
  return crypto.randomBytes(9).toString('base64url') + 'Aa1!';
};

const listUsers = async (req, res, next) => {
  try {
    const { role, department_id, page = 1, limit = 20 } = req.query;
    const safePage = Math.max(1, parseInt(page, 10) || 1);
    const safeLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const offset = (safePage - 1) * safeLimit;

    const qb = getUserRepo()
      .createQueryBuilder('u')
      .leftJoinAndSelect('u.department', 'd');

    if (req.user.role === 'manager') {
      // Managers can only list active employees (for CAPA assignment)
      qb.andWhere('u.role = :mgrRole AND u.is_active = :active', { mgrRole: 'employee', active: true });
    } else if (role) {
      qb.andWhere('u.role = :role', { role });
    }

    if (department_id) {
      qb.andWhere('u.department_id = :department_id', { department_id });
    }

    const users = await qb
      .orderBy('u.created_at', 'DESC')
      .take(safeLimit)
      .skip(offset)
      .getMany();

    const data = users.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      department_id: u.department_id,
      is_active: u.is_active,
      created_at: u.created_at,
      department_name: u.department ? u.department.name : null,
    }));

    res.json({ success: true, data });
  } catch (err) { next(err); }
};

const createUser = async (req, res, next) => {
  try {
    const { name, email, role, department_id } = req.body;
    if (!name || !email || !role) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Name, email, and role are required' } });
    }
    const normalizedEmail = email.toLowerCase();
    const existing = await getUserRepo().findOneBy({ email: normalizedEmail });
    if (existing) {
      return res.status(409).json({ success: false, error: { code: 'CONFLICT', message: 'Email already exists' } });
    }
    const tempPassword = generateTempPassword();
    const hash = await bcrypt.hash(tempPassword, 12);

    const repo = getUserRepo();
    const user = repo.create({
      name,
      email: normalizedEmail,
      password_hash: hash,
      role,
      department_id: department_id || null,
      force_password_change: true,
    });
    const saved = await repo.save(user);

    try {
      await emailService.sendAccountCreated(email, name, tempPassword);
    } catch (emailErr) {
      console.error('Email failed:', emailErr.message);
    }

    res.status(201).json({
      success: true,
      data: {
        id: saved.id,
        name: saved.name,
        email: saved.email,
        role: saved.role,
        department_id: saved.department_id,
        is_active: saved.is_active,
        created_at: saved.created_at,
      },
    });
  } catch (err) { next(err); }
};

const getUser = async (req, res, next) => {
  try {
    const user = await getUserRepo().findOne({
      where: { id: req.params.id },
      relations: { department: true },
    });
    if (!user) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'User not found' } });
    res.json({
      success: true,
      data: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        department_id: user.department_id,
        is_active: user.is_active,
        created_at: user.created_at,
        department_name: user.department ? user.department.name : null,
      },
    });
  } catch (err) { next(err); }
};

const updateUser = async (req, res, next) => {
  try {
    const { name, email, role, department_id } = req.body;
    const repo = getUserRepo();
    const existing = await repo.findOneBy({ id: req.params.id });
    if (!existing) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'User not found' } });

    const updates = {};
    if (name !== undefined && name !== null) updates.name = name;
    if (email !== undefined && email !== null) updates.email = email.toLowerCase();
    if (role !== undefined && role !== null) updates.role = role;
    if (department_id !== undefined && department_id !== null) updates.department_id = department_id;

    if (Object.keys(updates).length > 0) {
      await repo.update({ id: req.params.id }, updates);
    }
    const updated = await repo.findOneBy({ id: req.params.id });

    res.json({
      success: true,
      data: {
        id: updated.id,
        name: updated.name,
        email: updated.email,
        role: updated.role,
        department_id: updated.department_id,
        is_active: updated.is_active,
      },
    });
  } catch (err) { next(err); }
};

const deactivateUser = async (req, res, next) => {
  try {
    await getUserRepo().update({ id: req.params.id }, { is_active: false });
    res.json({ success: true, message: 'User deactivated' });
  } catch (err) { next(err); }
};

const reactivateUser = async (req, res, next) => {
  try {
    await getUserRepo().update({ id: req.params.id }, { is_active: true });
    res.json({ success: true, message: 'User reactivated' });
  } catch (err) { next(err); }
};

module.exports = { listUsers, createUser, getUser, updateUser, deactivateUser, reactivateUser };
