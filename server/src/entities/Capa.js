const { EntitySchema } = require('typeorm');

module.exports = new EntitySchema({
  name: 'Capa',
  tableName: 'capas',
  columns: {
    id: {
      type: 'uuid',
      primary: true,
      generated: 'uuid',
      default: () => 'gen_random_uuid()',
    },
    finding_id: {
      type: 'uuid',
      nullable: true,
    },
    title: {
      type: 'varchar',
      length: 300,
      nullable: false,
    },
    description: {
      type: 'text',
      nullable: false,
    },
    required_action: {
      type: 'text',
      nullable: false,
    },
    severity: {
      type: 'enum',
      enum: ['critical', 'major', 'minor', 'observation'],
      enumName: 'capa_severity',
      nullable: false,
    },
    status: {
      type: 'enum',
      enum: ['open', 'pending_review', 'resubmit_required', 'closed'],
      enumName: 'capa_status',
      default: 'open',
    },
    created_by: {
      type: 'uuid',
      nullable: true,
    },
    assigned_to: {
      type: 'uuid',
      nullable: true,
    },
    due_date: {
      type: 'date',
      nullable: false,
    },
    is_overdue: {
      type: 'boolean',
      default: false,
    },
    completed_at: {
      type: 'timestamptz',
      nullable: true,
    },
    closed_at: {
      type: 'timestamptz',
      nullable: true,
    },
    rejection_comment: {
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
    finding: {
      type: 'many-to-one',
      target: 'Finding',
      joinColumn: { name: 'finding_id' },
      inverseSide: 'capas',
      nullable: true,
    },
    creator: {
      type: 'many-to-one',
      target: 'User',
      joinColumn: { name: 'created_by' },
      nullable: true,
    },
    assignee: {
      type: 'many-to-one',
      target: 'User',
      joinColumn: { name: 'assigned_to' },
      nullable: true,
    },
    evidence: {
      type: 'one-to-many',
      target: 'CapaEvidence',
      inverseSide: 'capa',
    },
  },
});
