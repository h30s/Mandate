-- AlterTable
ALTER TABLE "mandate" ADD COLUMN "shareToken" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "mandate_shareToken_key" ON "mandate"("shareToken");
