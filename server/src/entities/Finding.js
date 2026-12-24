const { EntitySchema } = require('typeorm');

module.exports = new EntitySchema({
  name: 'Finding',
  tableName: 'findings',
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
    title: {
      type: 'varchar',
      length: 300,
      nullable: false,
    },
    description: {
      type: 'text',
      nullable: false,
    },
    severity: {
      type: 'enum',
      enum: ['critical', 'major', 'minor', 'observation'],
      enumName: 'finding_severity',
      nullable: false,
    },
    source: {
      type: 'enum',
      enum: ['ai_suggested', 'manual'],
      enumName: 'finding_source',
      nullable: false,
    },
    ai_raw_output: {
      type: 'text',
      nullable: true,
    },
    status: {
      type: 'enum',
      enum: ['open', 'capa_created', 'closed'],
      enumName: 'finding_status',
      default: 'open',
    },
    is_recurring: {
      type: 'boolean',
      default: false,
    },
    confirmed_by: {
      type: 'uuid',
      nullable: true,
    },
    confirmed_at: {
      type: 'timestamptz',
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
      inverseSide: 'findings',
    },
    confirmedByUser: {
      type: 'many-to-one',
      target: 'User',
      joinColumn: { name: 'confirmed_by' },
      nullable: true,
    },
    capas: {
      type: 'one-to-many',
      target: 'Capa',
      inverseSide: 'finding',
    },
  },
});
