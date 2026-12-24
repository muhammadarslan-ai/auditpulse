const { EntitySchema } = require('typeorm');

module.exports = new EntitySchema({
  name: 'CapaEvidence',
  tableName: 'capa_evidence',
  columns: {
    id: {
      type: 'uuid',
      primary: true,
      generated: 'uuid',
      default: () => 'gen_random_uuid()',
    },
    capa_id: {
      type: 'uuid',
      nullable: false,
    },
    file_name: {
      type: 'varchar',
      length: 255,
      nullable: false,
    },
    file_path: {
      type: 'text',
      nullable: false,
    },
    file_type: {
      type: 'varchar',
      length: 150,
      nullable: false,
    },
    description: {
      type: 'text',
      nullable: true,
    },
    uploaded_by: {
      type: 'uuid',
      nullable: true,
    },
    uploaded_at: {
      type: 'timestamptz',
      createDate: true,
      default: () => 'NOW()',
    },
  },
  relations: {
    capa: {
      type: 'many-to-one',
      target: 'Capa',
      joinColumn: { name: 'capa_id' },
      inverseSide: 'evidence',
      onDelete: 'CASCADE',
    },
    uploader: {
      type: 'many-to-one',
      target: 'User',
      joinColumn: { name: 'uploaded_by' },
      nullable: true,
    },
  },
});
