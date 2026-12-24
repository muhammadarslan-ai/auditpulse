const { EntitySchema } = require('typeorm');

module.exports = new EntitySchema({
  name: 'AuditChecklistResponse',
  tableName: 'audit_checklist_responses',
  columns: {
    id: {
      type: 'uuid',
      primary: true,
      generated: 'uuid',
      default: () => 'gen_random_uuid()',
    },
    audit_id: {
      type: 'uuid',
      nullable: false,
    },
    checklist_item_id: {
      type: 'integer',
      nullable: false,
    },
    response: {
      type: 'enum',
      enum: ['yes', 'no', 'n/a', 'partial'],
      enumName: 'checklist_response',
      nullable: false,
    },
    comment: {
      type: 'text',
      nullable: true,
    },
    created_at: {
      type: 'timestamptz',
      createDate: true,
      default: () => 'NOW()',
    },
  },
  relations: {
    audit: {
      type: 'many-to-one',
      target: 'Audit',
      joinColumn: { name: 'audit_id' },
      inverseSide: 'checklist_responses',
    },
  },
});
