import { spawnSync, type SpawnSyncOptions } from 'node:child_process';
import { resolve } from 'node:path';
import type { TestProject } from 'vitest/node';

const root = resolve(import.meta.dirname, '../../..');

/** Runs a command, showing its output only if it fails. */
const run = (command: string, args: string[], options: SpawnSyncOptions = {}) => {
  const result = spawnSync(command, args, { cwd: root, encoding: 'utf8', ...options });
  if (result.error) return { ok: false, output: String(result.error) };
  return { ok: result.status === 0, output: `${result.stdout}${result.stderr}` };
};

/**
 * Starts the database of compose.test.yml, or keeps the one already running, and applies
 * the migrations. Runs once before the tests of the `db` project. The database keeps
 * running afterwards, so the next run starts fast; `npm run test:db:down` removes it.
 */
export default function setup(project: TestProject) {
  const compose = ['compose', '-f', 'compose.test.yml', 'up', '--detach', '--wait'];
  const up = run('docker', compose);
  if (!up.ok) {
    throw new Error(
      `Could not start the test database (compose.test.yml). The db tests need Docker; ` +
        `\`npm run test:unit\` runs the others without it.\n${up.output}`,
    );
  }

  // prisma.config.ts reads the connection from src/config/env.ts. The project's env (see
  // vitest.config.mts) sets every variable it needs, and dotenv doesn't override them, so
  // the database in .env is never touched.
  const prismaCli = resolve(root, 'node_modules/prisma/build/index.js');
  const migrate = run(process.execPath, [prismaCli, 'migrate', 'deploy'], {
    env: { ...process.env, ...project.config.env },
  });
  if (!migrate.ok) {
    throw new Error(`Could not apply the migrations to the test database.\n${migrate.output}`);
  }
}
