const prisma = require('../config/prisma');
const {
  hashSecret,
  verifySecret,
  generatePersonalCode,
  generateReceiptCode,
} = require('../services/cryptoService');
const { sendPersonalCodeEmail } = require('../services/emailService');
const { createSignedFaceImageUrl } = require('../services/storageService');
const { PERSONAL_CODE_REGEX } = require('../middleware/validationMiddleware');

async function resolveOptionPhotoUrl(opt) {
  if (opt.photoPath) {
    const signed = await createSignedFaceImageUrl(opt.photoPath, 600);
    if (signed) return signed;
  }
  return opt.photoUrl || '/assets/candidate-1.svg';
}

async function getDashboard(req, res) {
  try {
    const userId = req.user.id;

    const optionSelect = {
      id: true,
      label: true,
      description: true,
      photoUrl: true,
      photoPath: true,
    };

    let election = await prisma.mockElection.findFirst({
      where: { status: 'ACTIVE' },
      orderBy: { startDate: 'desc' },
      include: {
        options: {
          orderBy: { id: 'asc' },
          select: optionSelect,
        },
      },
    });

    if (!election) {
      election = await prisma.mockElection.findFirst({
        orderBy: { createdAt: 'desc' },
        include: {
          options: {
            orderBy: { id: 'asc' },
            select: optionSelect,
          },
        },
      });
    }

    let userVote = null;
    let resolvedOptions = [];
    if (election) {
      [userVote, resolvedOptions] = await Promise.all([
        prisma.mockVote.findUnique({
          where: {
            userId_electionId: {
              userId,
              electionId: election.id,
            },
          },
          select: {
            receiptCode: true,
            createdAt: true,
          },
        }),
        Promise.all(
          election.options.map(async (opt) => ({
            id: opt.id,
            label: opt.label,
            description: opt.description,
            photoUrl: await resolveOptionPhotoUrl(opt),
          }))
        ),
      ]);
    }

    return res.json({
      voter: {
        id: req.user.id,
        firstName: req.user.firstName,
        lastName: req.user.lastName,
        email: req.user.email,
        phoneNumber: req.user.phoneNumber,
        cmfsCodeMasked: req.user.cmfsCodeMasked,
        officeCode: req.user.officeCode || '—',
        designation: req.user.designation || '—',
        officeLocation: req.user.workingBranch,
        workingBranch: req.user.workingBranch,
        faceQualityStatus: req.user.faceQualityStatus,
        registrationStatus: req.user.registrationStatus,
        personalCodeStatus: 'ACTIVE_HASHED',
        personalCodeEmailSentAt: req.user.personalCodeEmailSentAt,
        createdAt: req.user.createdAt,
      },
      election: election
        ? {
            id: election.id,
            title: election.title,
            description: election.description,
            status: election.status,
            startDate: election.startDate,
            endDate: election.endDate,
            options: resolvedOptions,
            hasVoted: Boolean(userVote),
            receiptCode: userVote ? userVote.receiptCode : null,
            votedAt: userVote ? userVote.createdAt : null,
          }
        : null,
    });
  } catch (err) {
    console.error('Voter dashboard error:', err);
    return res.status(500).json({ error: 'Unable to load dashboard data.' });
  }
}

async function castMockVote(req, res) {
  try {
    const userId = req.user.id;
    const electionId = Number(req.body?.electionId);
    const optionId = Number(req.body?.optionId);
    const personalCode = typeof req.body?.personalCode === 'string' ? req.body.personalCode.trim() : '';

    if (!Number.isInteger(electionId) || electionId <= 0) {
      return res.status(400).json({ error: 'Invalid mock election selected.' });
    }
    if (!Number.isInteger(optionId) || optionId <= 0) {
      return res.status(400).json({ error: 'Please select a mock ballot option before submitting.' });
    }
    if (!PERSONAL_CODE_REGEX.test(personalCode)) {
      return res.status(400).json({ error: 'Please enter a valid 6-digit Personal Code.' });
    }

    if (req.user.registrationStatus === 'REJECTED') {
      return res.status(403).json({
        error: 'This demo account has been marked Rejected and cannot submit a mock vote.',
      });
    }

    const userRecord = await prisma.user.findUnique({
      where: { id: userId },
      select: { personalCodeHash: true },
    });

    if (!userRecord) {
      return res.status(404).json({ error: 'Voter account not found.' });
    }

    const codeMatches = await verifySecret(personalCode, userRecord.personalCodeHash);
    if (!codeMatches) {
      return res.status(401).json({
        error: 'The 6-digit Personal Code entered is incorrect.',
      });
    }

    const election = await prisma.mockElection.findUnique({
      where: { id: electionId },
      include: { options: { select: { id: true } } },
    });

    if (!election || election.status !== 'ACTIVE') {
      return res.status(400).json({ error: 'This mock election is not currently active.' });
    }

    const now = new Date();
    if (now < election.startDate || now > election.endDate) {
      return res.status(400).json({ error: 'This mock election is outside its scheduled voting window.' });
    }

    const validOption = election.options.some((opt) => opt.id === optionId);
    if (!validOption) {
      return res.status(400).json({ error: 'Selected option does not belong to this mock election.' });
    }

    const receiptCode = generateReceiptCode();

    const vote = await prisma.$transaction(async (tx) => {
      const existingVote = await tx.mockVote.findUnique({
        where: {
          userId_electionId: { userId, electionId },
        },
      });

      if (existingVote) {
        const conflict = new Error('ALREADY_VOTED');
        conflict.statusCode = 409;
        throw conflict;
      }

      // Notice: MockVote intentionally omits optionId so individual selections cannot be linked to voters.
      const createdVote = await tx.mockVote.create({
        data: {
          userId,
          electionId,
          receiptCode,
        },
        select: {
          receiptCode: true,
          createdAt: true,
        },
      });

      await tx.mockElectionOption.update({
        where: { id: optionId },
        data: { voteCount: { increment: 1 } },
      });

      return createdVote;
    });

    return res.status(201).json({
      message: 'Your mock vote has been securely recorded for this educational demonstration.',
      receiptCode: vote.receiptCode,
      votedAt: vote.createdAt,
    });
  } catch (err) {
    if (err.statusCode === 409 || err.code === 'P2002') {
      return res.status(409).json({
        error: 'Each demo account can submit only one mock vote per election.',
      });
    }
    console.error('Cast mock vote error:', err);
    return res.status(500).json({ error: 'Failed to record mock vote. Please try again.' });
  }
}

async function regeneratePersonalCode(req, res) {
  try {
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    if (!currentPassword) {
      return res.status(400).json({ error: 'Please enter your current password to regenerate your Personal Code.' });
    }

    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: {
        id: true,
        firstName: true,
        email: true,
        passwordHash: true,
      },
    });

    if (!user) {
      return res.status(404).json({ error: 'Voter account not found.' });
    }

    const passwordValid = await verifySecret(currentPassword, user.passwordHash);
    if (!passwordValid) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }

    const newPersonalCode = generatePersonalCode();
    const newHash = await hashSecret(newPersonalCode);

    const delivery = await sendPersonalCodeEmail({
      to: user.email,
      firstName: user.firstName,
      personalCode: newPersonalCode,
      isRegenerated: true,
    });

    await prisma.user.update({
      where: { id: user.id },
      data: {
        personalCodeHash: newHash,
        personalCodeEmailSentAt: new Date(),
      },
    });

    return res.json({
      message: `A new 6-digit Personal Code has been generated and sent to ${user.email}.`,
      personalCode: newPersonalCode,
      deliveredVia: delivery.deliveredVia,
    });
  } catch (err) {
    console.error('Regenerate personal code error:', err);
    return res.status(500).json({ error: 'Unable to regenerate Personal Code. Please try again.' });
  }
}

module.exports = {
  getDashboard,
  castMockVote,
  regeneratePersonalCode,
};
