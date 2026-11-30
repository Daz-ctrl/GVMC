const prisma = require('../config/prisma');
const {
  hashSecret,
  verifySecret,
  generatePersonalCode,
  generateReceiptCode,
} = require('../services/cryptoService');
const { sendPersonalCodeEmail } = require('../services/emailService');
const {
  createSignedFaceImageUrl,
  uploadFaceImage,
  deleteFaceImage,
} = require('../services/storageService');
const { PERSONAL_CODE_REGEX } = require('../middleware/validationMiddleware');

async function resolveOptionPhotoUrl(opt) {
  if (opt.photoPath) {
    const signed = await createSignedFaceImageUrl(opt.photoPath, 600);
    if (signed) return signed;
  }
  return opt.photoUrl || '/assets/candidate-1.svg';
}

async function resolveApplicationPhotoUrl(app, defaultFacePath) {
  if (app?.photoPath) {
    const signed = await createSignedFaceImageUrl(app.photoPath, 600);
    if (signed) return signed;
  }
  if (defaultFacePath) {
    const signed = await createSignedFaceImageUrl(defaultFacePath, 600);
    if (signed) return signed;
  }
  return app?.photoUrl || '/assets/candidate-1.svg';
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
    const [userApp, voteResult] = await Promise.all([
      prisma.candidateApplication.findUnique({
        where: { userId },
      }),
      election
        ? prisma.mockVote.findUnique({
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
          })
        : null,
    ]);
    userVote = voteResult;

    if (election) {
      resolvedOptions = await Promise.all(
        election.options.map(async (opt) => ({
          id: opt.id,
          label: opt.label,
          description: opt.description,
          photoUrl: await resolveOptionPhotoUrl(opt),
        }))
      );
    }

    const candidatePhoto = userApp
      ? await resolveApplicationPhotoUrl(userApp, req.user.faceImagePath)
      : null;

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
      candidateApplication: userApp
        ? {
            id: userApp.id,
            status: userApp.status,
            manifesto: userApp.manifesto,
            partyOrAffiliation: userApp.partyOrAffiliation || 'Independent',
            photoUrl: candidatePhoto,
            reviewNotes: userApp.reviewNotes,
            reviewedAt: userApp.reviewedAt,
            createdAt: userApp.createdAt,
          }
        : null,
      isCandidate: userApp?.status === 'APPROVED',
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

async function applyCandidate(req, res) {
  try {
    const userId = req.user.id;
    const manifesto = typeof req.body?.manifesto === 'string' ? req.body.manifesto.trim() : '';
    const partyOrAffiliation = typeof req.body?.partyOrAffiliation === 'string' ? req.body.partyOrAffiliation.trim() : '';
    const photoBase64 = typeof req.body?.photoBase64 === 'string' ? req.body.photoBase64.trim() : '';

    if (!manifesto || manifesto.length < 10) {
      return res.status(400).json({ error: 'Please provide a candidate manifesto or vision promises (at least 10 characters).' });
    }
    if (manifesto.length > 2000) {
      return res.status(400).json({ error: 'Candidate manifesto must not exceed 2000 characters.' });
    }
    if (partyOrAffiliation.length > 120) {
      return res.status(400).json({ error: 'Party or affiliation must not exceed 120 characters.' });
    }

    const existing = await prisma.candidateApplication.findUnique({
      where: { userId },
    });

    if (existing) {
      if (existing.status === 'APPROVED') {
        return res.status(400).json({ error: 'You are already an approved candidate.' });
      }
      if (existing.status === 'PENDING') {
        return res.status(400).json({ error: 'Your candidate application is currently under review by the Election Officer.' });
      }
    }

    let photoPath = null;
    let photoUrl = '/assets/candidate-1.svg';
    if (photoBase64) {
      try {
        photoPath = await uploadFaceImage(photoBase64, 'candidates');
      } catch (err) {
        return res.status(err.statusCode || 400).json({ error: err.message });
      }
    }

    let application;
    if (existing) {
      application = await prisma.candidateApplication.update({
        where: { id: existing.id },
        data: {
          status: 'PENDING',
          manifesto,
          partyOrAffiliation: partyOrAffiliation || 'Independent',
          photoPath: photoPath || existing.photoPath,
          photoUrl: photoUrl || existing.photoUrl,
          reviewNotes: null,
          reviewedAt: null,
          reviewedByAdminId: null,
        },
      });
    } else {
      application = await prisma.candidateApplication.create({
        data: {
          userId,
          status: 'PENDING',
          manifesto,
          partyOrAffiliation: partyOrAffiliation || 'Independent',
          photoPath,
          photoUrl,
        },
      });
    }

    return res.status(201).json({
      message: 'Candidate application submitted successfully and sent to Election Officer for review.',
      application: {
        id: application.id,
        status: application.status,
        manifesto: application.manifesto,
        partyOrAffiliation: application.partyOrAffiliation,
        createdAt: application.createdAt,
      },
    });
  } catch (err) {
    console.error('Apply candidate error:', err);
    return res.status(500).json({ error: 'Unable to submit candidate application.' });
  }
}

async function createCandidatePost(req, res) {
  try {
    const userId = req.user.id;
    const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
    const personalCode = typeof req.body?.personalCode === 'string' ? req.body.personalCode.trim() : '';
    const photoBase64 = typeof req.body?.photoBase64 === 'string' ? req.body.photoBase64.trim() : '';

    if (!content || content.length < 5) {
      return res.status(400).json({ error: 'Please enter a message or promise for your post (at least 5 characters).' });
    }
    if (content.length > 1000) {
      return res.status(400).json({ error: 'Post content cannot exceed 1000 characters.' });
    }
    if (!PERSONAL_CODE_REGEX.test(personalCode)) {
      return res.status(400).json({ error: 'Please enter your valid 6-digit Personal Code to verify this post.' });
    }

    // Verify candidate is APPROVED
    const application = await prisma.candidateApplication.findUnique({
      where: { userId },
    });
    if (!application || application.status !== 'APPROVED') {
      return res.status(403).json({ error: 'Only approved candidates are authorized to publish campaign posts.' });
    }

    // Verify 6-digit personal code
    const isCodeValid = await verifySecret(personalCode, req.user.personalCodeHash);
    if (!isCodeValid) {
      return res.status(401).json({ error: 'Invalid 6-digit personal code. Correct personal code required to publish candidate posts.' });
    }

    let photoPath = null;
    let photoUrl = null;
    if (photoBase64) {
      try {
        photoPath = await uploadFaceImage(photoBase64, 'posts');
      } catch (err) {
        return res.status(err.statusCode || 400).json({ error: err.message });
      }
    }

    const post = await prisma.candidatePost.create({
      data: {
        userId,
        content,
        photoPath,
        photoUrl,
      },
    });

    let resolvedPostPhoto = null;
    if (photoPath) {
      resolvedPostPhoto = await createSignedFaceImageUrl(photoPath, 600);
    }

    return res.status(201).json({
      message: 'Candidate post published successfully.',
      post: {
        id: post.id,
        content: post.content,
        photoUrl: resolvedPostPhoto,
        createdAt: post.createdAt,
      },
    });
  } catch (err) {
    console.error('Create candidate post error:', err);
    return res.status(500).json({ error: 'Unable to publish candidate post.' });
  }
}

async function listCandidatePosts(req, res) {
  try {
    const posts = await prisma.candidatePost.findMany({
      take: 60,
      orderBy: { createdAt: 'desc' },
      include: {
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            designation: true,
            workingBranch: true,
            faceImagePath: true,
            candidateApplication: {
              select: {
                partyOrAffiliation: true,
                photoPath: true,
                photoUrl: true,
                status: true,
              },
            },
          },
        },
      },
    });

    const resolved = await Promise.all(
      posts.map(async (p) => {
        let postPhoto = p.photoUrl;
        if (p.photoPath) {
          postPhoto = await createSignedFaceImageUrl(p.photoPath, 600);
        }

        let avatarUrl = '/assets/candidate-1.svg';
        const candApp = p.user.candidateApplication;
        if (candApp?.photoPath) {
          avatarUrl = (await createSignedFaceImageUrl(candApp.photoPath, 600)) || avatarUrl;
        } else if (p.user.faceImagePath) {
          avatarUrl = (await createSignedFaceImageUrl(p.user.faceImagePath, 600)) || avatarUrl;
        } else if (candApp?.photoUrl) {
          avatarUrl = candApp.photoUrl;
        }

        return {
          id: p.id,
          content: p.content,
          photoUrl: postPhoto,
          createdAt: p.createdAt,
          candidate: {
            id: p.user.id,
            name: `${p.user.firstName} ${p.user.lastName}`,
            designation: p.user.designation || 'Candidate',
            workingBranch: p.user.workingBranch,
            partyOrAffiliation: candApp?.partyOrAffiliation || 'Independent',
            avatarUrl,
          },
          isAuthor: req.user ? req.user.id === p.userId : false,
        };
      })
    );

    return res.json({ posts: resolved });
  } catch (err) {
    console.error('List candidate posts error:', err);
    return res.status(500).json({ error: 'Unable to load candidate posts feed.' });
  }
}

async function deleteCandidatePost(req, res) {
  try {
    const postId = Number(req.params.id);
    if (!Number.isInteger(postId) || postId <= 0) {
      return res.status(400).json({ error: 'Invalid post ID.' });
    }

    const post = await prisma.candidatePost.findUnique({
      where: { id: postId },
    });
    if (!post) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    if (post.userId !== req.user.id) {
      return res.status(403).json({ error: 'You are only permitted to delete your own posts.' });
    }

    if (post.photoPath) {
      await deleteFaceImage(post.photoPath);
    }

    await prisma.candidatePost.delete({
      where: { id: postId },
    });

    return res.json({ message: 'Campaign post deleted successfully.' });
  } catch (err) {
    console.error('Delete candidate post error:', err);
    return res.status(500).json({ error: 'Unable to delete candidate post.' });
  }
}

module.exports = {
  getDashboard,
  castMockVote,
  regeneratePersonalCode,
  applyCandidate,
  createCandidatePost,
  listCandidatePosts,
  deleteCandidatePost,
};
