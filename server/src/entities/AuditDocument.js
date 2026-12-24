const { EntitySchema } = require('typeorm');

module.exports = new EntitySchema({
  name: 'AuditDocument',
  tableName: 'audit_documents',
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
    file_size_bytes: {
      type: 'bigint',
      nullable: true,
    },
    text_content: {
      type: 'text',
      nullable: true,
    },
    gemini_analyzed: {
      type: 'boolean',
      default: false,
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
    audit: {
      type: 'many-to-one',
      target: 'Audit',
      joinColumn: { name: 'audit_id' },
      inverseSide: 'documents',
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
