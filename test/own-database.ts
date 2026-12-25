// The test files run side by side. Each worker has its own database and its own part of Redis, so they never disturb each other.
const n = process.env.VITEST_POOL_ID;
process.env.DATABASE_URL = `postgres://apepola:apepola@localhost:5433/apepola_test_${n}`;
process.env.REDIS_URL = `redis://localhost:6380/${n}`;
