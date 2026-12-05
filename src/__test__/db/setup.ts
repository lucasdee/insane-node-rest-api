import { afterAll, beforeEach } from 'vitest';
import { prisma } from '../../config/db';
import { resetDb } from '../helpers/test-db';

// Runs before each file of the `db` project. Its hooks run before the file's own, so every
// test starts with an empty database.
beforeEach(resetDb);

afterAll(() => prisma.$disconnect());
