-- AlterTable
ALTER TABLE "Project" ADD COLUMN     "readTokenHash" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Project_readTokenHash_key" ON "Project"("readTokenHash");

