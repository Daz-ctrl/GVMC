const prisma = require('../config/prisma');
const { verifySecret } = require('../services/cryptoService');
const { createSignedFaceImageUrl } = require('../services/storageService');
const { logAdminAction } = require('../services/auditService');
const { PERSONAL_CODE_REGEX } = require('../middleware/validationMiddleware');

const REACTION_DEFS = [
  { key: 'LIKE', emoji: '👍' },
  { key: 'LOVE', emoji: '❤️' },
  { key: 'FIRE', emoji: '🔥' },
  { key: 'CLAP', emoji: '👏' },
];
const KEY_TO_EMOJI = new Map(REACTION_DEFS.map((r) => [r.key, r.emoji]));
const INPUT_TO_KEY = new Map([
  ...REACTION_DEFS.map((r) => [r.key, r.key]),
  ...REACTION_DEFS.map((r) => [r.emoji, r.key]),
]);
const ALLOWED_REACTIONS = REACTION_DEFS.map((r) => r.emoji);

function sanitizePollOptions(rawOptions) {
  if (!Array.isArray(rawOptions)) return [];
  const seen = new Set();
  const clean = [];
  for (const item of rawOptions) {
    const label = typeof item === 'string' ? item.trim() : '';
    if (!label || label.length > 150) continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    clean.push(label);
  }
  return clean;
}

async function resolveCreatorInfo(poll) {
  if (poll.createdByUser) {
    const u = poll.createdByUser;
    const candApp = u.candidateApplication;
    let avatarUrl = '/assets/candidate-1.svg';
    if (candApp?.photoPath) {
      avatarUrl = (await createSignedFaceImageUrl(candApp.photoPath, 600)) || avatarUrl;
    } else if (u.faceImagePath) {
      avatarUrl = (await createSignedFaceImageUrl(u.faceImagePath, 600)) || avatarUrl;
    } else if (candApp?.photoUrl) {
      avatarUrl = candApp.photoUrl;
    }
    return {
      name: `${u.firstName} ${u.lastName}`,
      role: candApp?.position || 'Leader',
      affiliation: candApp?.partyOrAffiliation || 'Independent',
      avatarUrl,
    };
  }
  if (poll.createdByAdmin) {
    const a = poll.createdByAdmin;
    return {
      name: a.fullName,
      role: a.role === 'ELECTION_OFFICER' ? 'Election Officer' : 'Administrator',
      affiliation: 'GVMC Portal',
      avatarUrl: '/assets/emblem.jpg',
    };
  }
  return {
    name: 'Portal Leader',
    role: 'Leader',
    affiliation: 'GVMC Portal',
    avatarUrl: '/assets/emblem.jpg',
  };
}

async function formatPolls(polls, currentUserId = null) {
  return Promise.all(
    polls.map(async (p) => {
      const creator = await resolveCreatorInfo(p);
      const totalVotes = (p.options || []).reduce((sum, o) => sum + o.voteCount, 0);
      const userVote = currentUserId
        ? (p.votes || []).find((v) => v.userId === currentUserId)
        : null;

      const reactionCounts = new Map(REACTION_DEFS.map((r) => [r.key, 0]));
      const userReacted = new Set();
      for (const r of p.reactions || []) {
        const key = INPUT_TO_KEY.get(r.emoji) || r.emoji;
        if (reactionCounts.has(key)) {
          reactionCounts.set(key, reactionCounts.get(key) + 1);
        }
        if (currentUserId && r.userId === currentUserId) {
          userReacted.add(key);
        }
      }

      return {
        id: p.id,
        question: p.question,
        isClosed: p.isClosed,
        createdAt: p.createdAt,
        creator,
        totalVotes,
        userVotedOptionId: userVote ? userVote.optionId : null,
        options: (p.options || []).map((o) => ({
          id: o.id,
          label: o.label,
          voteCount: o.voteCount,
          percentage: totalVotes > 0 ? Math.round((o.voteCount / totalVotes) * 100) : 0,
        })),
        reactions: REACTION_DEFS.map((def) => ({
          key: def.key,
          emoji: def.emoji,
          count: reactionCounts.get(def.key) || 0,
          reactedByMe: userReacted.has(def.key),
        })),
        isAuthor: Boolean(currentUserId && p.createdByUserId === currentUserId),
      };
    })
  );
}

const POLL_INCLUDE = {
  createdByUser: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
      faceImagePath: true,
      candidateApplication: {
        select: {
          position: true,
          partyOrAffiliation: true,
          photoPath: true,
          photoUrl: true,
        },
      },
    },
  },
  createdByAdmin: {
    select: {
      id: true,
      fullName: true,
      role: true,
    },
  },
  options: { orderBy: { id: 'asc' } },
  votes: { select: { userId: true, optionId: true } },
  reactions: { select: { userId: true, emoji: true } },
};

async function fetchFormattedPollById(pollId, currentUserId = null) {
  const poll = await prisma.communityPoll.findUnique({
    where: { id: pollId },
    include: POLL_INCLUDE,
  });
  if (!poll) return null;
  const [formatted] = await formatPolls([poll], currentUserId);
  return formatted;
}

async function listPolls(req, res) {
  try {
    const polls = await prisma.communityPoll.findMany({
      take: 40,
      orderBy: { createdAt: 'desc' },
      include: POLL_INCLUDE,
    });
    const formatted = await formatPolls(polls, req.user?.id || null);
    return res.json({ polls: formatted, allowedReactions: ALLOWED_REACTIONS });
  } catch (err) {
    console.error('List polls error:', err);
    return res.status(500).json({ error: 'Unable to load leader polls.' });
  }
}

async function createLeaderPoll(req, res) {
  try {
    const userId = req.user.id;
    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    const options = sanitizePollOptions(req.body?.options);
    const personalCode = typeof req.body?.personalCode === 'string' ? req.body.personalCode.trim() : '';

    if (question.length < 5 || question.length > 300) {
      return res.status(400).json({ error: 'Poll question must be between 5 and 300 characters.' });
    }
    if (options.length < 2 || options.length > 6) {
      return res.status(400).json({ error: 'Please provide between 2 and 6 unique poll options.' });
    }
    if (!PERSONAL_CODE_REGEX.test(personalCode)) {
      return res.status(400).json({ error: 'Please enter your valid 6-digit Personal Code to launch a poll.' });
    }

    const application = await prisma.candidateApplication.findUnique({
      where: { userId },
    });
    if (!application || application.status !== 'APPROVED') {
      return res.status(403).json({ error: 'Only approved leaders/candidates can conduct polls.' });
    }

    const isCodeValid = await verifySecret(personalCode, req.user.personalCodeHash);
    if (!isCodeValid) {
      return res.status(401).json({ error: 'Invalid 6-digit Personal Code.' });
    }

    const created = await prisma.communityPoll.create({
      data: {
        question,
        createdByUserId: userId,
        options: {
          create: options.map((label) => ({ label })),
        },
      },
    });

    const poll = await fetchFormattedPollById(created.id, userId);
    return res.status(201).json({
      message: 'Poll published successfully.',
      poll,
    });
  } catch (err) {
    console.error('Create leader poll error:', err);
    return res.status(500).json({ error: 'Unable to create poll.' });
  }
}

async function voteOnPoll(req, res) {
  try {
    const pollId = Number(req.params.id);
    const optionId = Number(req.body?.optionId);
    const userId = req.user.id;

    if (!Number.isInteger(pollId) || pollId <= 0 || !Number.isInteger(optionId) || optionId <= 0) {
      return res.status(400).json({ error: 'Invalid poll or option selected.' });
    }

    const poll = await prisma.communityPoll.findUnique({
      where: { id: pollId },
      include: { options: { select: { id: true } } },
    });
    if (!poll) {
      return res.status(404).json({ error: 'Poll not found.' });
    }
    if (poll.isClosed) {
      return res.status(400).json({ error: 'This poll is closed and no longer accepts votes.' });
    }
    if (!poll.options.some((o) => o.id === optionId)) {
      return res.status(400).json({ error: 'Selected option does not belong to this poll.' });
    }

    await prisma.$transaction(async (tx) => {
      const existingVote = await tx.communityPollVote.findUnique({
        where: { pollId_userId: { pollId, userId } },
      });

      if (!existingVote) {
        await tx.communityPollVote.create({
          data: { pollId, optionId, userId },
        });
        await tx.communityPollOption.update({
          where: { id: optionId },
          data: { voteCount: { increment: 1 } },
        });
      } else if (existingVote.optionId !== optionId) {
        await tx.communityPollOption.update({
          where: { id: existingVote.optionId },
          data: { voteCount: { decrement: 1 } },
        });
        await tx.communityPollVote.update({
          where: { id: existingVote.id },
          data: { optionId },
        });
        await tx.communityPollOption.update({
          where: { id: optionId },
          data: { voteCount: { increment: 1 } },
        });
      }
    });

    const updated = await fetchFormattedPollById(pollId, userId);
    return res.json({
      message: 'Your vote has been recorded.',
      poll: updated,
    });
  } catch (err) {
    console.error('Vote on poll error:', err);
    return res.status(500).json({ error: 'Unable to record poll vote.' });
  }
}

async function reactToPoll(req, res) {
  try {
    const pollId = Number(req.params.id);
    const rawEmoji = typeof req.body?.emoji === 'string' ? req.body.emoji.trim() : '';
    const reactionKey = INPUT_TO_KEY.get(rawEmoji);
    const userId = req.user.id;

    if (!Number.isInteger(pollId) || pollId <= 0) {
      return res.status(400).json({ error: 'Invalid poll ID.' });
    }
    if (!reactionKey) {
      return res.status(400).json({ error: 'Unsupported reaction emoji.' });
    }

    const poll = await prisma.communityPoll.findUnique({ where: { id: pollId } });
    if (!poll) {
      return res.status(404).json({ error: 'Poll not found.' });
    }

    const existing = await prisma.communityPollReaction.findUnique({
      where: { pollId_userId_emoji: { pollId, userId, emoji: reactionKey } },
    });

    let reacted = false;
    if (existing) {
      await prisma.communityPollReaction.delete({ where: { id: existing.id } });
      reacted = false;
    } else {
      await prisma.communityPollReaction.create({
        data: { pollId, userId, emoji: reactionKey },
      });
      reacted = true;
    }

    const displayEmoji = KEY_TO_EMOJI.get(reactionKey) || reactionKey;
    const updated = await fetchFormattedPollById(pollId, userId);
    return res.json({
      message: reacted ? `Reacted with ${displayEmoji}` : `Removed ${displayEmoji} reaction`,
      reacted,
      poll: updated,
    });
  } catch (err) {
    console.error('React to poll error:', err);
    return res.status(500).json({ error: 'Unable to update reaction.' });
  }
}

async function toggleCloseLeaderPoll(req, res) {
  try {
    const pollId = Number(req.params.id);
    if (!Number.isInteger(pollId) || pollId <= 0) {
      return res.status(400).json({ error: 'Invalid poll ID.' });
    }

    const poll = await prisma.communityPoll.findUnique({ where: { id: pollId } });
    if (!poll) {
      return res.status(404).json({ error: 'Poll not found.' });
    }
    if (poll.createdByUserId !== req.user.id) {
      return res.status(403).json({ error: 'You can only manage your own polls.' });
    }

    await prisma.communityPoll.update({
      where: { id: pollId },
      data: { isClosed: !poll.isClosed },
    });

    const updated = await fetchFormattedPollById(pollId, req.user.id);
    return res.json({
      message: updated.isClosed ? 'Poll closed.' : 'Poll reopened.',
      poll: updated,
    });
  } catch (err) {
    console.error('Toggle close leader poll error:', err);
    return res.status(500).json({ error: 'Unable to update poll status.' });
  }
}

async function deleteLeaderPoll(req, res) {
  try {
    const pollId = Number(req.params.id);
    if (!Number.isInteger(pollId) || pollId <= 0) {
      return res.status(400).json({ error: 'Invalid poll ID.' });
    }

    const poll = await prisma.communityPoll.findUnique({ where: { id: pollId } });
    if (!poll) {
      return res.status(404).json({ error: 'Poll not found.' });
    }
    if (poll.createdByUserId !== req.user.id) {
      return res.status(403).json({ error: 'You can only delete your own polls.' });
    }

    await prisma.communityPoll.delete({ where: { id: pollId } });
    return res.json({ message: 'Poll deleted.' });
  } catch (err) {
    console.error('Delete leader poll error:', err);
    return res.status(500).json({ error: 'Unable to delete poll.' });
  }
}

async function createAdminPoll(req, res) {
  try {
    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    const options = sanitizePollOptions(req.body?.options);

    if (question.length < 5 || question.length > 300) {
      return res.status(400).json({ error: 'Poll question must be between 5 and 300 characters.' });
    }
    if (options.length < 2 || options.length > 6) {
      return res.status(400).json({ error: 'Please provide between 2 and 6 unique poll options.' });
    }

    const created = await prisma.communityPoll.create({
      data: {
        question,
        createdByAdminId: req.admin.id,
        options: {
          create: options.map((label) => ({ label })),
        },
      },
    });

    await logAdminAction({
      adminId: req.admin.id,
      action: 'ADMIN_CREATE_POLL',
      targetType: 'CommunityPoll',
      targetId: created.id,
      details: { question, optionCount: options.length },
      req,
    });

    const poll = await fetchFormattedPollById(created.id, null);
    return res.status(201).json({
      message: 'Poll published successfully.',
      poll,
    });
  } catch (err) {
    console.error('Admin create poll error:', err);
    return res.status(500).json({ error: 'Unable to create poll.' });
  }
}

async function adminToggleClosePoll(req, res) {
  try {
    const pollId = Number(req.params.id);
    if (!Number.isInteger(pollId) || pollId <= 0) {
      return res.status(400).json({ error: 'Invalid poll ID.' });
    }

    const poll = await prisma.communityPoll.findUnique({ where: { id: pollId } });
    if (!poll) {
      return res.status(404).json({ error: 'Poll not found.' });
    }

    const updatedRecord = await prisma.communityPoll.update({
      where: { id: pollId },
      data: { isClosed: !poll.isClosed },
    });

    await logAdminAction({
      adminId: req.admin.id,
      action: updatedRecord.isClosed ? 'ADMIN_CLOSE_POLL' : 'ADMIN_REOPEN_POLL',
      targetType: 'CommunityPoll',
      targetId: pollId,
      req,
    });

    const formatted = await fetchFormattedPollById(pollId, null);
    return res.json({
      message: formatted.isClosed ? 'Poll closed.' : 'Poll reopened.',
      poll: formatted,
    });
  } catch (err) {
    console.error('Admin toggle poll error:', err);
    return res.status(500).json({ error: 'Unable to update poll.' });
  }
}

async function adminDeletePoll(req, res) {
  try {
    const pollId = Number(req.params.id);
    if (!Number.isInteger(pollId) || pollId <= 0) {
      return res.status(400).json({ error: 'Invalid poll ID.' });
    }

    const poll = await prisma.communityPoll.findUnique({ where: { id: pollId } });
    if (!poll) {
      return res.status(404).json({ error: 'Poll not found.' });
    }

    await prisma.communityPoll.delete({ where: { id: pollId } });

    await logAdminAction({
      adminId: req.admin.id,
      action: 'ADMIN_DELETE_POLL',
      targetType: 'CommunityPoll',
      targetId: pollId,
      details: { question: poll.question },
      req,
    });

    return res.json({ message: 'Poll deleted.' });
  } catch (err) {
    console.error('Admin delete poll error:', err);
    return res.status(500).json({ error: 'Unable to delete poll.' });
  }
}

module.exports = {
  listPolls,
  createLeaderPoll,
  voteOnPoll,
  reactToPoll,
  toggleCloseLeaderPoll,
  deleteLeaderPoll,
  createAdminPoll,
  adminToggleClosePoll,
  adminDeletePoll,
};
