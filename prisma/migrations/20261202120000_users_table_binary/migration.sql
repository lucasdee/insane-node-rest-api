-- Every text column of `users` compares bytes (utf8mb4_bin), so usernames are case-sensitive.
--
-- The collation is set on the whole table, not on `username` alone: schema.prisma can't
-- declare a collation, and the MODIFY that `prisma migrate dev` generates for a changed
-- column names none, so the column takes the table's default. With a binary table, those
-- generated migrations keep usernames case-sensitive without editing them by hand.
--
-- What must ignore case does so in code: the service stores emails lowercased (in NFC),
-- user search names utf8mb4_unicode_ci in its query, and a lookup by user uuid lowercases
-- it first.

-- AlterTable
ALTER TABLE `users` CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;
