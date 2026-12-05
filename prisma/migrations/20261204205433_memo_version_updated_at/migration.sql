-- Memos get a version, raised by every edit, which PATCH /memos/{memoUuid} compares to
-- reject edits made to a memo that has changed since, and the time of their last change.
--
-- `updatedAt` is NOT NULL without a default (Prisma sets it), which can't be added to a table
-- that has rows. So it is added as nullable, existing memos count as last changed when they
-- were created, and only then is it made NOT NULL, which is what schema.prisma declares.

-- AlterTable
ALTER TABLE `memos` ADD COLUMN `updatedAt` DATETIME(3) NULL,
    ADD COLUMN `version` INTEGER UNSIGNED NOT NULL DEFAULT 1;

UPDATE `memos` SET `updatedAt` = `createdAt`;

ALTER TABLE `memos` MODIFY `updatedAt` DATETIME(3) NOT NULL;
