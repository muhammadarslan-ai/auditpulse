require('dotenv').config();
const { DataSource } = require('typeorm');
const entities = require('../entities');

const getSslConfig = (connectionString) => {
  if (process.env.DB_SSL === 'true') return { rejectUnauthorized: false };
  if (process.env.DB_SSL === 'false') return false;
  try {
    const parsed = new URL(connectionString);
    const localHosts = new Set(['localhost', '127.0.0.1', '::1']);
    return localHosts.has(parsed.hostname) ? false : { rejectUnauthorized: false };
  } catch {
    return /localhost|127\.0\.0\.1/.test(connectionString) ? false : { rejectUnauthorized: false };
  }
};

const dbSchema = process.env.DB_SCHEMA;
if (dbSchema && !/^[A-Za-z_][A-Za-z0-9_]*$/.test(dbSchema)) {
  throw new Error('DB_SCHEMA must be a valid PostgreSQL identifier.');
}
const searchPathOptions = dbSchema ? `-c search_path=${dbSchema},public` : undefined;
const databaseUrl = process.env.DATABASE_URL ? new URL(process.env.DATABASE_URL) : null;
if (databaseUrl && process.env.DB_NAME) {
  databaseUrl.pathname = `/${encodeURIComponent(process.env.DB_NAME)}`;
}
if (databaseUrl && searchPathOptions) {
  databaseUrl.searchParams.set('options', searchPathOptions);
}

const connectionOptions = databaseUrl
  ? {
      type: 'postgres',
      url: databaseUrl.toString(),
      ssl: getSslConfig(databaseUrl.toString()),
    }
  : {
      type: 'postgres',
      username: process.env.DB_USER || 'postgres',
      password: process.env.DB_PASSWORD,
      host: process.env.DB_HOST || 'localhost',
      port: parseInt(process.env.DB_PORT || '5432', 10),
      database: process.env.DB_NAME || 'audit_capa_db',
      ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
      ...(searchPathOptions ? { extra: { options: searchPathOptions } } : {}),
    };

const AppDataSource = new DataSource({
  ...connectionOptions,
  synchronize: false,
  logging: false,
  entities,
});

module.exports = AppDataSource;
