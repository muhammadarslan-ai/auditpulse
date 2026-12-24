const AppDataSource = require('../config/data-source');
const Notification = require('../entities/Notification');

const create = async (userId, type, title, message, relatedId = null, relatedType = null) => {
  if (!userId) return;
  try {
    await AppDataSource.getRepository(Notification).insert({
      user_id: userId,
      type,
      title,
      message,
      related_id: relatedId,
      related_type: relatedType,
    });
  } catch (err) {
    console.error('Notification create error:', err.message);
  }
};

module.exports = { create };
