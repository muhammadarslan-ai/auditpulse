const { EntitySchema } = require('typeorm');

module.exports = new EntitySchema({
  name: 'Notification',
  tableName: 'notifications',
  columns: {
    id: {
      type: 'uuid',
      primary: true,
      generated: 'uuid',
      default: () => 'gen_random_uuid()',
    },
    user_id: {
      type: 'uuid',
      nullable: false,
    },
    type: {
      type: 'varchar',
      length: 100,
      nullable: false,
    },
    title: {
      type: 'varchar',
      length: 200,
      nullable: false,
    },
    message: {
      type: 'text',
      nullable: false,
    },
    is_read: {
      type: 'boolean',
      default: false,
    },
    related_id: {
      type: 'uuid',
      nullable: true,
    },
    related_type: {
      type: 'varchar',
      length: 50,
      nullable: true,
    },
    created_at: {
      type: 'timestamptz',
      createDate: true,
      default: () => 'NOW()',
    },
  },
  relations: {
    user: {
      type: 'many-to-one',
      target: 'User',
      joinColumn: { name: 'user_id' },
    },
  },
});
