const { EntitySchema } = require('typeorm');

module.exports = new EntitySchema({
  name: 'AuditTemplate',
  tableName: 'audit_templates',
  columns: {
    id: {
      type: 'uuid',
      primary: true,
      generated: 'uuid',
      default: () => 'gen_random_uuid()',
    },
    name: {
      type: 'varchar',
      length: 150,
      nullable: false,
    },
    audit_type: {
      type: 'varchar',
      length: 100,
      nullable: false,
    },
    checklist_items: {
      type: 'jsonb',
      nullable: false,
      default: () => "'[]'",
    },
    created_by: {
      type: 'uuid',
      nullable: true,
    },
    is_active: {
      type: 'boolean',
      default: true,
    },
    created_at: {
      type: 'timestamptz',
      createDate: true,
      default: () => 'NOW()',
    },
  },
  relations: {
    creator: {
      type: 'many-to-one',
      target: 'User',
      joinColumn: { name: 'created_by' },
      nullable: true,
    },
  },
});
