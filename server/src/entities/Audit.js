const { EntitySchema } = require('typeorm');

module.exports = new EntitySchema({
  name: 'Audit',
  tableName: 'audits',
  columns: {
    id: {
      type: 'uuid',
      primary: true,
      generated: 'uuid',
      default: () => 'gen_random_uuid()',
    },
    title: {
      type: 'varchar',
      length: 200,
      nullable: false,
    },
    department_id: {
      type: 'uuid',
      nullable: false,
    },
    template_id: {
      type: 'uuid',
      nullable: true,
    },
    auditor_id: {
      type: 'uuid',
      nullable: false,
    },
    audit_date: {
      type: 'date',
      nullable: false,
    },
    status: {
      type: 'enum',
      enum: ['draft', 'in_progress', 'completed', 'closed'],
      enumName: 'audit_status',
      default: 'draft',
    },
    notes: {
      type: 'text',
      nullable: true,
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
      inverseSide: 'audits',
    },
    template: {
      type: 'many-to-one',
      target: 'AuditTemplate',
      joinColumn: { name: 'template_id' },
      nullable: true,
    },
    auditor: {
      type: 'many-to-one',
      target: 'User',
      joinColumn: { name: 'auditor_id' },
    },
    documents: {
      type: 'one-to-many',
      target: 'AuditDocument',
      inverseSide: 'audit',
    },
    findings: {
      type: 'one-to-many',
      target: 'Finding',
      inverseSide: 'audit',
    },
    checklist_responses: {
      type: 'one-to-many',
      target: 'AuditChecklistResponse',
      inverseSide: 'audit',
    },
  },
});
