-- Usernames are case-sensitive: compared byte for byte, so `Alice` and `alice` are two
-- users. The service stores them in Unicode NFC, so one name has one encoding. Emails
-- keep the table's utf8mb4_unicode_ci and stay unique regardless of case.
--
-- schema.prisma can't declare a column's collation. A later change to `username` there
-- makes `prisma migrate dev` generate a MODIFY without it: add the COLLATE back by hand.

-- AlterTable
ALTER TABLE `users` MODIFY `username` VARCHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL;
