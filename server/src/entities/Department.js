const { EntitySchema } = require('typeorm');

module.exports = new EntitySchema({
  name: 'Department',
  tableName: 'departments',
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
      unique: true,
      nullable: false,
    },
    description: {
      type: 'text',
      nullable: true,
    },
    manager_id: {
      type: 'uuid',
      nullable: true,
    },
    created_at: {
      type: 'timestamptz',
      createDate: true,
      default: () => 'NOW()',
    },
  },
  relations: {
    manager: {
      type: 'many-to-one',
      target: 'User',
      joinColumn: { name: 'manager_id' },
      nullable: true,
    },
    users: {
      type: 'one-to-many',
      target: 'User',
      inverseSide: 'department',
    },
    audits: {
      type: 'one-to-many',
      target: 'Audit',
      inverseSide: 'department',
    },
  },
});
