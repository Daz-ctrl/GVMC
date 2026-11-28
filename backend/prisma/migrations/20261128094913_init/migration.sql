-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('VOTER');

-- CreateEnum
CREATE TYPE "FaceQualityStatus" AS ENUM ('PASSED', 'FAILED', 'NOT_SUBMITTED');

-- CreateEnum
CREATE TYPE "RegistrationStatus" AS ENUM ('PENDING_VERIFICATION', 'VERIFIED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ElectionStatus" AS ENUM ('UPCOMING', 'ACTIVE', 'CLOSED');

-- CreateTable
CREATE TABLE "User" (
    "id" SERIAL NOT NULL,
    "firstName" VARCHAR(80) NOT NULL,
    "lastName" VARCHAR(80) NOT NULL,
    "email" VARCHAR(180) NOT NULL,
    "phoneNumber" VARCHAR(20) NOT NULL,
    "cmfsCodeHash" VARCHAR(128) NOT NULL,
    "cmfsCodeMasked" VARCHAR(32) NOT NULL,
    "workingBranch" VARCHAR(120) NOT NULL,
    "passwordHash" VARCHAR(255) NOT NULL,
    "faceQualityStatus" "FaceQualityStatus" NOT NULL DEFAULT 'NOT_SUBMITTED',
    "faceQualityMeta" JSONB,
    "personalCodeHash" VARCHAR(255) NOT NULL,
    "personalCodeEmailSentAt" TIMESTAMP(3),
    "registrationStatus" "RegistrationStatus" NOT NULL DEFAULT 'PENDING_VERIFICATION',
    "role" "UserRole" NOT NULL DEFAULT 'VOTER',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MockElection" (
    "id" SERIAL NOT NULL,
    "title" VARCHAR(180) NOT NULL,
    "description" TEXT NOT NULL,
    "status" "ElectionStatus" NOT NULL DEFAULT 'ACTIVE',
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MockElection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MockElectionOption" (
    "id" SERIAL NOT NULL,
    "electionId" INTEGER NOT NULL,
    "label" VARCHAR(150) NOT NULL,
    "description" VARCHAR(300) NOT NULL,
    "voteCount" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "MockElectionOption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MockVote" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "electionId" INTEGER NOT NULL,
    "receiptCode" VARCHAR(32) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MockVote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Admin" (
    "id" SERIAL NOT NULL,
    "username" VARCHAR(80) NOT NULL,
    "fullName" VARCHAR(120) NOT NULL,
    "passwordHash" VARCHAR(255) NOT NULL,
    "role" VARCHAR(30) NOT NULL DEFAULT 'ADMIN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Admin_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" SERIAL NOT NULL,
    "adminId" INTEGER,
    "action" VARCHAR(100) NOT NULL,
    "targetType" VARCHAR(60),
    "targetId" VARCHAR(60),
    "details" JSONB,
    "ipAddress" VARCHAR(64),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "User_phoneNumber_key" ON "User"("phoneNumber");

-- CreateIndex
CREATE UNIQUE INDEX "User_cmfsCodeHash_key" ON "User"("cmfsCodeHash");

-- CreateIndex
CREATE INDEX "User_workingBranch_idx" ON "User"("workingBranch");

-- CreateIndex
CREATE INDEX "User_registrationStatus_idx" ON "User"("registrationStatus");

-- CreateIndex
CREATE INDEX "User_faceQualityStatus_idx" ON "User"("faceQualityStatus");

-- CreateIndex
CREATE INDEX "User_createdAt_idx" ON "User"("createdAt");

-- CreateIndex
CREATE INDEX "MockElection_status_idx" ON "MockElection"("status");

-- CreateIndex
CREATE INDEX "MockElectionOption_electionId_idx" ON "MockElectionOption"("electionId");

-- CreateIndex
CREATE UNIQUE INDEX "MockVote_receiptCode_key" ON "MockVote"("receiptCode");

-- CreateIndex
CREATE INDEX "MockVote_electionId_idx" ON "MockVote"("electionId");

-- CreateIndex
CREATE UNIQUE INDEX "MockVote_userId_electionId_key" ON "MockVote"("userId", "electionId");

-- CreateIndex
CREATE UNIQUE INDEX "Admin_username_key" ON "Admin"("username");

-- CreateIndex
CREATE INDEX "AuditLog_adminId_idx" ON "AuditLog"("adminId");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- AddForeignKey
ALTER TABLE "MockElectionOption" ADD CONSTRAINT "MockElectionOption_electionId_fkey" FOREIGN KEY ("electionId") REFERENCES "MockElection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MockVote" ADD CONSTRAINT "MockVote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MockVote" ADD CONSTRAINT "MockVote_electionId_fkey" FOREIGN KEY ("electionId") REFERENCES "MockElection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "Admin"("id") ON DELETE SET NULL ON UPDATE CASCADE;
