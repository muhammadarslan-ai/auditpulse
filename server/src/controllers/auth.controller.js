const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const AppDataSource = require('../config/data-source');
const User = require('../entities/User');

const getUserRepo = () => AppDataSource.getRepository(User);

const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Email and password are required' } });
    }
    const user = await getUserRepo()
      .createQueryBuilder('u')
      .addSelect('u.password_hash')
      .where('u.email = :email', { email: email.toLowerCase() })
      .andWhere('u.is_active = :active', { active: true })
      .getOne();

    if (!user) {
      return res.status(401).json({ success: false, error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' } });
    }
    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      return res.status(401).json({ success: false, error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' } });
    }
    const payload = { id: user.id, email: user.email, role: user.role, department_id: user.department_id, name: user.name };
    const token = jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '8h' });
    res.json({ success: true, data: { token, user: { ...payload, force_password_change: user.force_password_change } } });
  } catch (err) { next(err); }
};

const me = async (req, res, next) => {
  try {
    const user = await getUserRepo().findOne({
      where: { id: req.user.id },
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
        force_password_change: user.force_password_change,
        created_at: user.created_at,
        department_name: user.department ? user.department.name : null,
      },
    });
  } catch (err) { next(err); }
};

const changePassword = async (req, res, next) => {
  try {
    const { current_password, new_password } = req.body;
    if (!current_password || !new_password) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Both passwords are required' } });
    }
    if (new_password.length < 8 || !/[A-Z]/.test(new_password) || !/[a-z]/.test(new_password) || !/[0-9]/.test(new_password)) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Password needs 8+ chars with uppercase, lowercase, and number' } });
    }
    const user = await getUserRepo()
      .createQueryBuilder('u')
      .addSelect('u.password_hash')
      .where('u.id = :id', { id: req.user.id })
      .getOne();
    if (!user) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'User not found' } });

    const valid = await bcrypt.compare(current_password, user.password_hash);
    if (!valid) return res.status(401).json({ success: false, error: { code: 'INVALID_CREDENTIALS', message: 'Current password is incorrect' } });

    const hash = await bcrypt.hash(new_password, 12);
    await getUserRepo().update(
      { id: req.user.id },
      { password_hash: hash, force_password_change: false }
    );
    res.json({ success: true, message: 'Password changed successfully' });
  } catch (err) { next(err); }
};

module.exports = { login, me, changePassword };
