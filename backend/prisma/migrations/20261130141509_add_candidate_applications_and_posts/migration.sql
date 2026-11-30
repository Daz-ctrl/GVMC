-- CreateEnum
CREATE TYPE "CandidateApplicationStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- AlterTable
ALTER TABLE "MockElectionOption" ADD COLUMN     "candidateUserId" INTEGER;

-- CreateTable
CREATE TABLE "CandidateApplication" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "status" "CandidateApplicationStatus" NOT NULL DEFAULT 'PENDING',
    "manifesto" TEXT NOT NULL,
    "partyOrAffiliation" VARCHAR(120),
    "photoUrl" VARCHAR(500),
    "photoPath" VARCHAR(255),
    "reviewedByAdminId" INTEGER,
    "reviewNotes" VARCHAR(255),
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CandidateApplication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CandidatePost" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "content" TEXT NOT NULL,
    "photoUrl" VARCHAR(500),
    "photoPath" VARCHAR(255),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CandidatePost_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CandidateApplication_userId_key" ON "CandidateApplication"("userId");

-- CreateIndex
CREATE INDEX "CandidateApplication_status_idx" ON "CandidateApplication"("status");

-- CreateIndex
CREATE INDEX "CandidateApplication_userId_idx" ON "CandidateApplication"("userId");

-- CreateIndex
CREATE INDEX "CandidatePost_userId_idx" ON "CandidatePost"("userId");

-- CreateIndex
CREATE INDEX "CandidatePost_createdAt_idx" ON "CandidatePost"("createdAt");

-- CreateIndex
CREATE INDEX "MockElectionOption_candidateUserId_idx" ON "MockElectionOption"("candidateUserId");

-- AddForeignKey
ALTER TABLE "CandidateApplication" ADD CONSTRAINT "CandidateApplication_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CandidateApplication" ADD CONSTRAINT "CandidateApplication_reviewedByAdminId_fkey" FOREIGN KEY ("reviewedByAdminId") REFERENCES "Admin"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CandidatePost" ADD CONSTRAINT "CandidatePost_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
