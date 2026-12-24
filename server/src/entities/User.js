const { EntitySchema } = require('typeorm');

module.exports = new EntitySchema({
  name: 'User',
  tableName: 'users',
  columns: {
    id: {
      type: 'uuid',
      primary: true,
      generated: 'uuid',
      default: () => 'gen_random_uuid()',
    },
    name: {
      type: 'varchar',
      length: 100,
      nullable: false,
    },
    email: {
      type: 'varchar',
      length: 150,
      unique: true,
      nullable: false,
    },
    password_hash: {
      type: 'text',
      nullable: false,
      select: false,
    },
    role: {
      type: 'enum',
      enum: ['admin', 'auditor', 'manager', 'employee'],
      enumName: 'user_role',
      nullable: false,
    },
    department_id: {
      type: 'uuid',
      nullable: true,
    },
    is_active: {
      type: 'boolean',
      default: true,
    },
    force_password_change: {
      type: 'boolean',
      default: false,
    },
    created_at: {
      type: 'timestamptz',
      createDate: true,
      default: () => 'NOW()',
    },
    updated_at: {
      type: 'timestamptz',
      updateDate: true,
      default: () => 'NOW()',
    },
  },
  relations: {
    department: {
      type: 'many-to-one',
      target: 'Department',
      joinColumn: { name: 'department_id' },
      inverseSide: 'users',
      nullable: true,
    },
  },
});
