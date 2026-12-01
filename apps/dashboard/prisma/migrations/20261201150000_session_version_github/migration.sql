-- GitHub login: accounts created through GitHub have no password.
ALTER TABLE "User" ALTER COLUMN "passwordHash" DROP NOT NULL;

-- "Log out everywhere": session cookies carry this number; bumping it invalidates them all.
ALTER TABLE "User" ADD COLUMN "sessionVersion" INTEGER NOT NULL DEFAULT 0;
