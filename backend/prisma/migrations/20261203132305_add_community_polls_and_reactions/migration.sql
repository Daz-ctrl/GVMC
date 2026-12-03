-- CreateTable
CREATE TABLE "CommunityPoll" (
    "id" SERIAL NOT NULL,
    "question" VARCHAR(300) NOT NULL,
    "createdByUserId" INTEGER,
    "createdByAdminId" INTEGER,
    "isClosed" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CommunityPoll_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommunityPollOption" (
    "id" SERIAL NOT NULL,
    "pollId" INTEGER NOT NULL,
    "label" VARCHAR(150) NOT NULL,
    "voteCount" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "CommunityPollOption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommunityPollVote" (
    "id" SERIAL NOT NULL,
    "pollId" INTEGER NOT NULL,
    "optionId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommunityPollVote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommunityPollReaction" (
    "id" SERIAL NOT NULL,
    "pollId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,
    "emoji" VARCHAR(16) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommunityPollReaction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CommunityPoll_createdAt_idx" ON "CommunityPoll"("createdAt");

-- CreateIndex
CREATE INDEX "CommunityPoll_createdByUserId_idx" ON "CommunityPoll"("createdByUserId");

-- CreateIndex
CREATE INDEX "CommunityPollOption_pollId_idx" ON "CommunityPollOption"("pollId");

-- CreateIndex
CREATE INDEX "CommunityPollVote_pollId_idx" ON "CommunityPollVote"("pollId");

-- CreateIndex
CREATE INDEX "CommunityPollVote_userId_idx" ON "CommunityPollVote"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "CommunityPollVote_pollId_userId_key" ON "CommunityPollVote"("pollId", "userId");

-- CreateIndex
CREATE INDEX "CommunityPollReaction_pollId_idx" ON "CommunityPollReaction"("pollId");

-- CreateIndex
CREATE INDEX "CommunityPollReaction_userId_idx" ON "CommunityPollReaction"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "CommunityPollReaction_pollId_userId_emoji_key" ON "CommunityPollReaction"("pollId", "userId", "emoji");

-- AddForeignKey
ALTER TABLE "CommunityPoll" ADD CONSTRAINT "CommunityPoll_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityPoll" ADD CONSTRAINT "CommunityPoll_createdByAdminId_fkey" FOREIGN KEY ("createdByAdminId") REFERENCES "Admin"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityPollOption" ADD CONSTRAINT "CommunityPollOption_pollId_fkey" FOREIGN KEY ("pollId") REFERENCES "CommunityPoll"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityPollVote" ADD CONSTRAINT "CommunityPollVote_pollId_fkey" FOREIGN KEY ("pollId") REFERENCES "CommunityPoll"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityPollVote" ADD CONSTRAINT "CommunityPollVote_optionId_fkey" FOREIGN KEY ("optionId") REFERENCES "CommunityPollOption"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityPollVote" ADD CONSTRAINT "CommunityPollVote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityPollReaction" ADD CONSTRAINT "CommunityPollReaction_pollId_fkey" FOREIGN KEY ("pollId") REFERENCES "CommunityPoll"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityPollReaction" ADD CONSTRAINT "CommunityPollReaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
