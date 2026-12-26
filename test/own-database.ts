import { Client } from 'pg';

// The test files run side by side. Each worker has its own database and its own part of Redis, so they never disturb each other.
// Every file starts with an empty copy, so the result never depends on which file ran before.
const n = Number(process.env.VITEST_POOL_ID);
const server = 'postgres://apepola:apepola@localhost:5433';
const c = new Client(`${server}/postgres`);
await c.connect();
await c.query(`DROP DATABASE IF EXISTS apepola_test_${n} WITH (FORCE)`);
await c.query(`CREATE DATABASE apepola_test_${n} TEMPLATE apepola_test`);
await c.end();
process.env.DATABASE_URL = `${server}/apepola_test_${n}`;
process.env.REDIS_URL = `redis://localhost:6380/${n}`;
