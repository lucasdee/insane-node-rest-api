import { defineConfig } from 'vitest/config';

/**
 * The environment of every test. src/config/env.ts throws on import if any of these are
 * missing. dotenv never overrides variables that are already set, so a developer's .env
 * is not used for any of them.
 */
const testEnv = {
  NODE_ENV: 'test',
  PORT: '3000',
  CORS_ORIGIN: 'http://localhost:3000',
  JWT_SECRET: 'test-secret',
  JWT_REFRESH_SECRET: 'test-refresh-secret',
  JWT_REFRESH_HASH_SECRET: 'test-refresh-hash-secret',
  JWT_ACCESS_TOKEN_EXPIRES_IN_MINUTES: '5',
  JWT_REFRESH_TOKEN_EXPIRES_IN_DAYS: '7',
  // The unit tests never connect: they mock src/config/db.ts.
  DATABASE_USER: 'test',
  DATABASE_PASSWORD: 'test',
  DATABASE_NAME: 'test',
  DATABASE_HOST: 'localhost',
  DATABASE_PORT: '3306',
  SHADOW_DATABASE_NAME: 'test_shadow',
  // All requests in a test come from the same IP. rate-limit.test.ts turns it back on.
  RATE_LIMIT_ENABLED: 'false',
};

/** The database of compose.test.yml. src/__test__/db/global-setup.ts migrates it with these too. */
const testDbEnv = {
  DATABASE_HOST: '127.0.0.1',
  DATABASE_PORT: process.env.TEST_DB_PORT ?? '3308',
  DATABASE_USER: 'root',
  DATABASE_PASSWORD: 'test',
  DATABASE_NAME: 'memotag_test',
  // Required by the config, but only `prisma migrate dev` uses it.
  SHADOW_DATABASE_NAME: 'memotag_test_shadow',
};

const DB_TESTS = 'src/__test__/**/*.db.test.ts';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    env: testEnv,
    projects: [
      {
        // Mocks Prisma or the repositories: needs no database and no Docker.
        extends: true,
        test: {
          name: 'unit',
          include: ['src/__test__/**/*.test.ts'],
          exclude: [DB_TESTS],
        },
      },
      {
        // Runs against the MariaDB of compose.test.yml, which the global setup starts in Docker.
        extends: true,
        test: {
          name: 'db',
          include: [DB_TESTS],
          env: { ...testEnv, ...testDbEnv },
          globalSetup: ['src/__test__/db/global-setup.ts'],
          setupFiles: ['src/__test__/db/setup.ts'],
          // The files share one database, and each test empties it first.
          fileParallelism: false,
        },
      },
    ],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      // Generated code (Prisma client, tsoa routes) and the tests themselves.
      exclude: ['src/generated/**', 'src/routes/**', 'src/__test__/**'],
      reporter: ['text', 'html'],
      reportsDirectory: './coverage',
    },
  },
});
