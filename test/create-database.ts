import { Client } from 'pg';

export const WORKERS = 3;

/** Makes an empty "apepola_test" database for every run, and a copy for each worker. Your normal "apepola" database is never touched. */
export default async function () {
  const url = 'postgres://apepola:apepola@localhost:5433';
  const c = new Client(`${url}/postgres`);
  await c.connect();
  await c.query('DROP DATABASE IF EXISTS apepola_test WITH (FORCE)');
  await c.query('CREATE DATABASE apepola_test');
  Object.assign(process.env, { DATABASE_URL: `${url}/apepola_test`, REDIS_URL: 'redis://localhost:6380/1', JWT_SECRET: 'x'.repeat(40), CODE_SECRET: 'x'.repeat(40), SMTP_HOST: 'x', SMTP_FROM: 'x', AZURE_STORAGE_CONNECTION_STRING: 'UseDevelopmentStorage=true' });
  const { migrate } = await import('../src/database/migrate.js');
  await migrate(`${url}/apepola_test`);
  await migrate(`${url}/apepola_test`); // a second run must change nothing
  for (let i = 1; i <= WORKERS; i++) {
    await c.query(`DROP DATABASE IF EXISTS apepola_test_${i} WITH (FORCE)`);
    await c.query(`CREATE DATABASE apepola_test_${i} TEMPLATE apepola_test`);
  }
  await c.end();
}
