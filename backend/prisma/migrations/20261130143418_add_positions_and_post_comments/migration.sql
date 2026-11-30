-- AlterTable
ALTER TABLE "CandidateApplication" ADD COLUMN     "position" VARCHAR(80) NOT NULL DEFAULT 'President';

-- AlterTable
ALTER TABLE "MockElectionOption" ADD COLUMN     "position" VARCHAR(80) NOT NULL DEFAULT 'President';

-- CreateTable
CREATE TABLE "CandidatePostComment" (
    "id" SERIAL NOT NULL,
    "postId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,
    "content" VARCHAR(500) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CandidatePostComment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CandidatePostComment_postId_idx" ON "CandidatePostComment"("postId");

-- CreateIndex
CREATE INDEX "CandidatePostComment_userId_idx" ON "CandidatePostComment"("userId");

-- CreateIndex
CREATE INDEX "CandidatePostComment_createdAt_idx" ON "CandidatePostComment"("createdAt");

-- CreateIndex
CREATE INDEX "MockElectionOption_position_idx" ON "MockElectionOption"("position");

-- AddForeignKey
ALTER TABLE "CandidatePostComment" ADD CONSTRAINT "CandidatePostComment_postId_fkey" FOREIGN KEY ("postId") REFERENCES "CandidatePost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CandidatePostComment" ADD CONSTRAINT "CandidatePostComment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
