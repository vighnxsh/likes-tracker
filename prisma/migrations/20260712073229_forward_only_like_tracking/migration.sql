-- DropIndex
DROP INDEX "LikedPost_userId_firstSeenAt_idx";

-- AlterTable
ALTER TABLE "LikedPost" ADD COLUMN     "preTracked" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "likeTrackingSince" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "LikedPost_userId_preTracked_firstSeenAt_idx" ON "LikedPost"("userId", "preTracked", "firstSeenAt" DESC);
