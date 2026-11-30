const prisma = require('../config/prisma');
const { verifySecret } = require('../services/cryptoService');
const { buildRegistrationsWorkbook, buildRegistrationsCsv } = require('../services/excelService');
const {
  createSignedFaceImageUrl,
  downloadFaceImageBuffer,
  uploadFaceImage,
  deleteFaceImage,
  parseImageDataUrl,
} = require('../services/storageService');
const { logAdminAction } = require('../services/auditService');
const { signSessionToken, setSessionCookie, clearSessionCookie } = require('../middleware/authMiddleware');
const { getOrIssueCsrfToken } = require('../middleware/csrfMiddleware');
const { CANDIDATE_POSITIONS, CANDIDATE_POSITIONS_SET } = require('../config/positions');

const ALLOWED_SORT_FIELDS = new Set([
  'id',
  'firstName',
  'lastName',
  'officeCode',
  'designation',
  'workingBranch',
  'faceQualityStatus',
  'createdAt',
  'registrationStatus',
]);

const ALLOWED_STATUS_FILTERS = new Set(['PENDING_VERIFICATION', 'VERIFIED', 'REJECTED']);

function buildUserWhereClause({ search, branch, status }) {
  const where = {};

  if (branch && branch !== 'ALL' && typeof branch === 'string' && branch.trim().length > 0) {
    where.workingBranch = branch.trim();
  }

  if (status && status !== 'ALL' && ALLOWED_STATUS_FILTERS.has(status)) {
    where.registrationStatus = status;
  }

  if (search && typeof search === 'string' && search.trim().length > 0) {
    const q = search.trim();
    const orConditions = [
      { firstName: { contains: q, mode: 'insensitive' } },
      { lastName: { contains: q, mode: 'insensitive' } },
      { email: { contains: q, mode: 'insensitive' } },
      { phoneNumber: { contains: q, mode: 'insensitive' } },
      { cmfsCodeMasked: { contains: q, mode: 'insensitive' } },
      { officeCode: { contains: q, mode: 'insensitive' } },
      { designation: { contains: q, mode: 'insensitive' } },
      { workingBranch: { contains: q, mode: 'insensitive' } },
    ];
    if (/^\d+$/.test(q)) {
      const numericId = Number(q);
      if (Number.isSafeInteger(numericId) && numericId > 0 && numericId <= 2147483647) {
        orConditions.push({ id: numericId });
      }
    }
    where.OR = orConditions;
  }

  return where;
}

function resolveOrderBy(sortBy, sortDir) {
  const field = ALLOWED_SORT_FIELDS.has(sortBy) ? sortBy : 'createdAt';
  const direction = sortDir === 'asc' ? 'asc' : 'desc';
  return { [field]: direction };
}

async function adminLogin(req, res) {
  try {
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!username || !password) {
      return res.status(400).json({ error: 'Administrator username and password are required.' });
    }

    const admin = await prisma.admin.findUnique({
      where: { username },
      select: {
        id: true,
        username: true,
        fullName: true,
        passwordHash: true,
        role: true,
      },
    });

    const isValid = admin ? await verifySecret(password, admin.passwordHash) : false;
    if (!admin || !isValid) {
      await logAdminAction({
        adminId: admin ? admin.id : null,
        action: 'ADMIN_LOGIN_FAILED',
        targetType: 'Admin',
        targetId: username,
        details: { reason: 'Invalid credentials' },
        req,
      });
      return res.status(401).json({ error: 'Invalid administrator credentials.' });
    }

    const token = signSessionToken({
      sub: admin.id,
      role: 'ADMIN',
      username: admin.username,
    });

    setSessionCookie(res, token);
    getOrIssueCsrfToken(req, res);

    await logAdminAction({
      adminId: admin.id,
      action: 'ADMIN_LOGIN_SUCCESS',
      targetType: 'Admin',
      targetId: admin.id,
      req,
    });

    return res.json({
      message: 'Administrator authenticated successfully.',
      admin: {
        id: admin.id,
        username: admin.username,
        fullName: admin.fullName,
        role: admin.role,
      },
    });
  } catch (err) {
    console.error('Admin login error:', err);
    return res.status(500).json({ error: 'Administrator authentication failed.' });
  }
}

async function adminLogout(req, res) {
  if (req.admin) {
    await logAdminAction({
      adminId: req.admin.id,
      action: 'ADMIN_LOGOUT',
      targetType: 'Admin',
      targetId: req.admin.id,
      req,
    });
  }
  clearSessionCookie(res);
  return res.json({ message: 'Administrator logged out successfully.' });
}

function getAdminSession(req, res) {
  return res.json({ admin: req.admin });
}

async function getDashboardStats(req, res) {
  try {
    const [
      totalRegisteredUsers,
      totalMockVotes,
      totalPendingVerification,
      totalVerified,
      totalRejected,
      faceGroup,
      branchGroup,
      activeElection,
      totalCandidateApps,
      pendingCandidateApps,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.mockVote.count(),
      prisma.user.count({ where: { registrationStatus: 'PENDING_VERIFICATION' } }),
      prisma.user.count({ where: { registrationStatus: 'VERIFIED' } }),
      prisma.user.count({ where: { registrationStatus: 'REJECTED' } }),
      prisma.user.groupBy({
        by: ['faceQualityStatus'],
        _count: { _all: true },
      }),
      prisma.user.groupBy({
        by: ['workingBranch'],
        _count: { _all: true },
        orderBy: { _count: { workingBranch: 'desc' } },
      }),
      prisma.mockElection.findFirst({
        where: { status: 'ACTIVE' },
        select: {
          id: true,
          title: true,
          status: true,
          _count: { select: { votes: true } },
        },
      }),
      prisma.candidateApplication.count(),
      prisma.candidateApplication.count({ where: { status: 'PENDING' } }),
    ]);

    const faceQualityBreakdown = {
      PASSED: 0,
      FAILED: 0,
      NOT_SUBMITTED: 0,
    };
    for (const row of faceGroup) {
      faceQualityBreakdown[row.faceQualityStatus] = row._count._all;
    }

    const branchDistribution = branchGroup.map((row) => ({
      branch: row.workingBranch,
      count: row._count._all,
    }));

    return res.json({
      stats: {
        totalRegisteredUsers,
        totalMockVotes,
        totalPendingVerification,
        totalVerified,
        totalRejected,
        faceQualityBreakdown,
        branchDistribution,
        candidateApplications: {
          total: totalCandidateApps,
          pending: pendingCandidateApps,
        },
        activeElection: activeElection
          ? {
              id: activeElection.id,
              title: activeElection.title,
              status: activeElection.status,
              totalVotes: activeElection._count.votes,
            }
          : null,
      },
      branches: branchDistribution.map((b) => b.branch),
    });
  } catch (err) {
    console.error('Admin stats error:', err);
    return res.status(500).json({ error: 'Unable to load administrator statistics.' });
  }
}

async function listUsers(req, res) {
  try {
    const {
      search = '',
      branch = 'ALL',
      status = 'ALL',
      sortBy = 'createdAt',
      sortDir = 'desc',
    } = req.query;

    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 10));
    const skip = (page - 1) * limit;

    const where = buildUserWhereClause({ search, branch, status });
    const orderBy = resolveOrderBy(sortBy, sortDir);

    const [totalCount, users] = await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        orderBy,
        skip,
        take: limit,
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          phoneNumber: true,
          cmfsCodeMasked: true,
          officeCode: true,
          designation: true,
          workingBranch: true,
          faceQualityStatus: true,
          registrationStatus: true,
          lastLoginAt: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
    ]);

    return res.json({
      users,
      pagination: {
        page,
        limit,
        totalCount,
        totalPages: Math.max(1, Math.ceil(totalCount / limit)),
      },
    });
  } catch (err) {
    console.error('Admin list users error:', err);
    return res.status(500).json({ error: 'Failed to retrieve registered accounts.' });
  }
}

async function getUserDetails(req, res) {
  try {
    const userId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        phoneNumber: true,
        cmfsCodeMasked: true,
        officeCode: true,
        designation: true,
        workingBranch: true,
        faceQualityStatus: true,
        faceQualityMeta: true,
        faceImagePath: true,
        registrationStatus: true,
        personalCodeEmailSentAt: true,
        role: true,
        lastLoginAt: true,
        createdAt: true,
        updatedAt: true,
        _count: {
          select: { votes: true },
        },
      },
    });

    if (!user) {
      return res.status(404).json({ error: 'Registered account not found.' });
    }

    const faceImageUrl = user.faceImagePath
      ? await createSignedFaceImageUrl(user.faceImagePath, 120)
      : null;

    await logAdminAction({
      adminId: req.admin.id,
      action: 'ADMIN_VIEW_USER_DETAILS',
      targetType: 'User',
      targetId: user.id,
      req,
    });

    return res.json({
      user: {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        phoneNumber: user.phoneNumber,
        cmfsCodeMasked: user.cmfsCodeMasked,
        officeCode: user.officeCode || '—',
        designation: user.designation || '—',
        officeLocation: user.workingBranch,
        workingBranch: user.workingBranch,
        faceQualityStatus: user.faceQualityStatus,
        faceQualityMeta: user.faceQualityMeta,
        faceImageUrl,
        registrationStatus: user.registrationStatus,
        personalCodeEmailSentAt: user.personalCodeEmailSentAt,
        role: user.role,
        lastLoginAt: user.lastLoginAt,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
        hasCastMockVote: user._count.votes > 0,
      },
    });
  } catch (err) {
    console.error('Admin get user details error:', err);
    return res.status(500).json({ error: 'Failed to retrieve account details.' });
  }
}

async function updateUserStatus(req, res) {
  try {
    const userId = Number.parseInt(req.params.id, 10);
    const nextStatus = typeof req.body?.registrationStatus === 'string' ? req.body.registrationStatus.trim() : '';

    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }
    if (!ALLOWED_STATUS_FILTERS.has(nextStatus)) {
      return res.status(400).json({ error: 'Invalid registration status value.' });
    }

    const existing = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, registrationStatus: true },
    });

    if (!existing) {
      return res.status(404).json({ error: 'Registered account not found.' });
    }

    const updated = await prisma.user.update({
      where: { id: userId },
      data: { registrationStatus: nextStatus },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        registrationStatus: true,
        updatedAt: true,
      },
    });

    await logAdminAction({
      adminId: req.admin.id,
      action: 'ADMIN_UPDATE_USER_STATUS',
      targetType: 'User',
      targetId: userId,
      details: {
        previousStatus: existing.registrationStatus,
        newStatus: nextStatus,
      },
      req,
    });

    return res.json({
      message: 'Account registration status updated.',
      user: updated,
    });
  } catch (err) {
    console.error('Admin update status error:', err);
    return res.status(500).json({ error: 'Failed to update account status.' });
  }
}

async function fetchFilteredExportUsers(query) {
  const {
    search = '',
    branch = 'ALL',
    status = 'ALL',
    sortBy = 'id',
    sortDir = 'asc',
  } = query;

  const where = buildUserWhereClause({ search, branch, status });
  const orderBy = resolveOrderBy(sortBy, sortDir);

  const users = await prisma.user.findMany({
    where,
    orderBy,
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      phoneNumber: true,
      cmfsCodeMasked: true,
      officeCode: true,
      designation: true,
      workingBranch: true,
      faceQualityStatus: true,
      faceImagePath: true,
      registrationStatus: true,
      lastLoginAt: true,
      createdAt: true,
    },
  });

  return { users, filters: { search: search ? '[REDACTED_QUERY]' : '', branch, status } };
}

async function fetchUserPhotoBuffers(users) {
  const map = {};
  const usersWithPhotos = users.filter((u) => Boolean(u.faceImagePath));
  const chunkSize = 10;

  for (let i = 0; i < usersWithPhotos.length; i += chunkSize) {
    const chunk = usersWithPhotos.slice(i, i + chunkSize);
    const results = await Promise.all(
      chunk.map(async (u) => {
        const media = await downloadFaceImageBuffer(u.faceImagePath);
        return [u.id, media];
      })
    );
    for (const [id, media] of results) {
      if (media) map[id] = media;
    }
  }

  return map;
}

async function exportUsersExcel(req, res) {
  try {
    const { users, filters } = await fetchFilteredExportUsers(req.query);
    const imageBuffersByUserId = await fetchUserPhotoBuffers(users);
    const buffer = await buildRegistrationsWorkbook(users, req.admin.username, imageBuffersByUserId);

    await logAdminAction({
      adminId: req.admin.id,
      action: 'ADMIN_EXPORT_EXCEL',
      targetType: 'UserExport',
      details: {
        exportedCount: users.length,
        filters,
      },
      req,
    });

    const dateStamp = new Date().toISOString().slice(0, 10);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="gvmc-demo-registrations-${dateStamp}.xlsx"`
    );
    return res.send(Buffer.from(buffer));
  } catch (err) {
    console.error('Excel export error:', err);
    return res.status(500).json({ error: 'Failed to generate Excel export.' });
  }
}

async function exportUsersCsv(req, res) {
  try {
    const { users, filters } = await fetchFilteredExportUsers(req.query);
    const csvContent = buildRegistrationsCsv(users);

    await logAdminAction({
      adminId: req.admin.id,
      action: 'ADMIN_EXPORT_CSV',
      targetType: 'UserExport',
      details: {
        exportedCount: users.length,
        filters,
      },
      req,
    });

    const dateStamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="gvmc-demo-registrations-${dateStamp}.csv"`
    );
    return res.send(csvContent);
  } catch (err) {
    console.error('CSV export error:', err);
    return res.status(500).json({ error: 'Failed to generate CSV export.' });
  }
}

async function getAuditLogs(req, res) {
  try {
    const logs = await prisma.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 30,
      include: {
        admin: {
          select: { username: true },
        },
      },
    });

    return res.json({
      logs: logs.map((entry) => ({
        id: entry.id,
        adminUsername: entry.admin?.username || 'System',
        action: entry.action,
        targetType: entry.targetType,
        targetId: entry.targetId,
        details: entry.details,
        ipAddress: entry.ipAddress,
        createdAt: entry.createdAt,
      })),
    });
  } catch (err) {
    console.error('Audit logs error:', err);
    return res.status(500).json({ error: 'Failed to load audit logs.' });
  }
}

async function listCandidates(req, res) {
  try {
    const election = await prisma.mockElection.findFirst({
      where: { status: 'ACTIVE' },
      orderBy: { startDate: 'desc' },
      include: {
        options: {
          orderBy: { id: 'asc' },
        },
      },
    });

    if (!election) {
      return res.json({ election: null, candidates: [] });
    }

    const candidates = await Promise.all(
      election.options.map(async (opt) => {
        let resolvedUrl = opt.photoUrl || '/assets/candidate-1.svg';
        if (opt.photoPath) {
          const signed = await createSignedFaceImageUrl(opt.photoPath, 600);
          if (signed) resolvedUrl = signed;
        }
        return {
          id: opt.id,
          position: opt.position || 'President',
          name: opt.label,
          description: opt.description,
          photoUrl: resolvedUrl,
          voteCount: opt.voteCount,
        };
      })
    );

    return res.json({
      election: {
        id: election.id,
        title: election.title,
        status: election.status,
      },
      positions: CANDIDATE_POSITIONS,
      candidates,
    });
  } catch (err) {
    console.error('List candidates error:', err);
    return res.status(500).json({ error: 'Failed to load mock ballot candidates.' });
  }
}

async function addCandidate(req, res) {
  let uploadedPhotoPath = null;
  try {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const rawPosition = typeof req.body?.position === 'string' ? req.body.position.trim() : 'President';
    const position = CANDIDATE_POSITIONS_SET.has(rawPosition) ? rawPosition : 'President';
    const description =
      typeof req.body?.description === 'string' && req.body.description.trim()
        ? req.body.description.trim()
        : 'Mock Election Candidate';
    const photoBase64 = typeof req.body?.photoBase64 === 'string' ? req.body.photoBase64.trim() : '';
    const rawPhotoUrl = typeof req.body?.photoUrl === 'string' ? req.body.photoUrl.trim() : '';

    if (name.length < 2 || name.length > 150) {
      return res.status(400).json({ error: 'Candidate name must be between 2 and 150 characters.' });
    }
    if (description.length > 300) {
      return res.status(400).json({ error: 'Candidate role/description must be 300 characters or fewer.' });
    }

    const election = await prisma.mockElection.findFirst({
      where: { status: 'ACTIVE' },
      orderBy: { startDate: 'desc' },
      include: { _count: { select: { options: true } } },
    });

    if (!election) {
      return res.status(404).json({ error: 'No active mock election found.' });
    }

    let photoUrl = null;
    if (photoBase64) {
      if (!parseImageDataUrl(photoBase64)) {
        return res.status(400).json({
          error: 'Candidate photo must be a compressed JPEG, PNG, or WebP under 450 KB.',
        });
      }
      uploadedPhotoPath = await uploadFaceImage(photoBase64, 'candidates');
    } else if (rawPhotoUrl) {
      if (!/^(\/assets\/[A-Za-z0-9._-]+|https?:\/\/.+)$/.test(rawPhotoUrl) || rawPhotoUrl.length > 500) {
        return res.status(400).json({ error: 'Photo URL must be an https:// URL or /assets/ path.' });
      }
      photoUrl = rawPhotoUrl;
    } else {
      const idx = (election._count.options % 4) + 1;
      photoUrl = `/assets/candidate-${idx}.svg`;
    }

    const created = await prisma.mockElectionOption.create({
      data: {
        electionId: election.id,
        position,
        label: name,
        description,
        photoUrl,
        photoPath: uploadedPhotoPath,
      },
    });

    await logAdminAction({
      adminId: req.admin.id,
      action: 'ADMIN_ADD_CANDIDATE',
      targetType: 'MockElectionOption',
      targetId: created.id,
      details: { name: created.label, position: created.position, electionId: election.id },
      req,
    });

    return res.status(201).json({
      message: `Candidate "${created.label}" (${created.position}) added to the mock ballot.`,
      candidate: {
        id: created.id,
        position: created.position,
        name: created.label,
        description: created.description,
        photoUrl: created.photoPath
          ? (await createSignedFaceImageUrl(created.photoPath, 600)) || '/assets/candidate-1.svg'
          : created.photoUrl,
        voteCount: created.voteCount,
      },
    });
  } catch (err) {
    if (uploadedPhotoPath) {
      await deleteFaceImage(uploadedPhotoPath);
    }
    console.error('Add candidate error:', err);
    return res.status(500).json({ error: 'Failed to add candidate.' });
  }
}

async function removeCandidate(req, res) {
  try {
    const candidateId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(candidateId) || candidateId <= 0) {
      return res.status(400).json({ error: 'Invalid candidate ID.' });
    }

    const existing = await prisma.mockElectionOption.findUnique({
      where: { id: candidateId },
    });

    if (!existing) {
      return res.status(404).json({ error: 'Candidate not found.' });
    }

    await prisma.mockElectionOption.delete({
      where: { id: candidateId },
    });

    if (existing.photoPath) {
      await deleteFaceImage(existing.photoPath);
    }

    await logAdminAction({
      adminId: req.admin.id,
      action: 'ADMIN_REMOVE_CANDIDATE',
      targetType: 'MockElectionOption',
      targetId: candidateId,
      details: { name: existing.label },
      req,
    });

    return res.json({ message: `Candidate "${existing.label}" removed from the mock ballot.` });
  } catch (err) {
    console.error('Remove candidate error:', err);
    return res.status(500).json({ error: 'Failed to remove candidate.' });
  }
}

async function listCandidateApplications(req, res) {
  try {
    const status = typeof req.query?.status === 'string' ? req.query.status.trim() : '';
    const where = {};
    if (status && status !== 'ALL' && ['PENDING', 'APPROVED', 'REJECTED'].includes(status)) {
      where.status = status;
    }

    const applications = await prisma.candidateApplication.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            phoneNumber: true,
            cmfsCodeMasked: true,
            officeCode: true,
            designation: true,
            workingBranch: true,
            faceImagePath: true,
            faceQualityStatus: true,
            registrationStatus: true,
          },
        },
      },
    });

    const resolved = await Promise.all(
      applications.map(async (app) => {
        let appPhoto = app.photoUrl;
        if (app.photoPath) {
          appPhoto = await createSignedFaceImageUrl(app.photoPath, 600);
        }
        let facePhoto = null;
        if (app.user.faceImagePath) {
          facePhoto = await createSignedFaceImageUrl(app.user.faceImagePath, 600);
        }

        return {
          id: app.id,
          status: app.status,
          position: app.position || 'President',
          manifesto: app.manifesto,
          partyOrAffiliation: app.partyOrAffiliation || 'Independent',
          photoUrl: appPhoto || facePhoto || '/assets/candidate-1.svg',
          reviewNotes: app.reviewNotes,
          reviewedAt: app.reviewedAt,
          createdAt: app.createdAt,
          user: {
            ...app.user,
            faceImageUrl: facePhoto,
          },
        };
      })
    );

    return res.json({ applications: resolved });
  } catch (err) {
    console.error('List candidate applications error:', err);
    return res.status(500).json({ error: 'Failed to retrieve candidate applications.' });
  }
}

async function approveCandidateApplication(req, res) {
  try {
    const applicationId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(applicationId) || applicationId <= 0) {
      return res.status(400).json({ error: 'Invalid application ID.' });
    }

    const app = await prisma.candidateApplication.findUnique({
      where: { id: applicationId },
      include: { user: true },
    });
    if (!app) {
      return res.status(404).json({ error: 'Candidate application not found.' });
    }

    const updated = await prisma.candidateApplication.update({
      where: { id: applicationId },
      data: {
        status: 'APPROVED',
        reviewedByAdminId: req.admin.id,
        reviewedAt: new Date(),
        reviewNotes: req.body?.notes || 'Approved by Election Officer',
      },
    });

    let election = await prisma.mockElection.findFirst({
      where: { status: 'ACTIVE' },
      orderBy: { startDate: 'desc' },
    });
    if (!election) {
      election = await prisma.mockElection.findFirst({
        orderBy: { createdAt: 'desc' },
      });
    }

    if (election) {
      const existingOption = await prisma.mockElectionOption.findFirst({
        where: {
          electionId: election.id,
          candidateUserId: app.userId,
        },
      });

      const candidateName = `${app.user.firstName} ${app.user.lastName}`;
      const candidateDesc = app.partyOrAffiliation
        ? `${app.partyOrAffiliation} — ${app.manifesto.slice(0, 150)}`
        : app.manifesto.slice(0, 200);

      if (!existingOption) {
        await prisma.mockElectionOption.create({
          data: {
            electionId: election.id,
            candidateUserId: app.userId,
            position: app.position || 'President',
            label: candidateName,
            description: candidateDesc,
            photoPath: app.photoPath || app.user.faceImagePath,
            photoUrl: app.photoUrl || '/assets/candidate-1.svg',
          },
        });
      } else {
        await prisma.mockElectionOption.update({
          where: { id: existingOption.id },
          data: {
            position: app.position || existingOption.position || 'President',
            label: candidateName,
            description: candidateDesc,
            photoPath: app.photoPath || app.user.faceImagePath || existingOption.photoPath,
            photoUrl: app.photoUrl || existingOption.photoUrl,
          },
        });
      }
    }

    await logAdminAction({
      adminId: req.admin.id,
      action: 'EO_APPROVE_CANDIDATE',
      targetType: 'CandidateApplication',
      targetId: applicationId,
      details: {
        applicantName: `${app.user.firstName} ${app.user.lastName}`,
        userId: app.userId,
      },
      req,
    });

    return res.json({
      message: `Candidate application for ${app.user.firstName} ${app.user.lastName} has been approved. They can now campaign and receive votes on the mock ballot.`,
      application: updated,
    });
  } catch (err) {
    console.error('Approve candidate application error:', err);
    return res.status(500).json({ error: 'Failed to approve candidate application.' });
  }
}

async function rejectCandidateApplication(req, res) {
  try {
    const applicationId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(applicationId) || applicationId <= 0) {
      return res.status(400).json({ error: 'Invalid application ID.' });
    }

    const app = await prisma.candidateApplication.findUnique({
      where: { id: applicationId },
      include: { user: true },
    });
    if (!app) {
      return res.status(404).json({ error: 'Candidate application not found.' });
    }

    const updated = await prisma.candidateApplication.update({
      where: { id: applicationId },
      data: {
        status: 'REJECTED',
        reviewedByAdminId: req.admin.id,
        reviewedAt: new Date(),
        reviewNotes: req.body?.notes || 'Declined by Election Officer',
      },
    });

    const existingOption = await prisma.mockElectionOption.findFirst({
      where: { candidateUserId: app.userId },
    });
    if (existingOption && existingOption.voteCount === 0) {
      await prisma.mockElectionOption.delete({
        where: { id: existingOption.id },
      });
    }

    await logAdminAction({
      adminId: req.admin.id,
      action: 'EO_REJECT_CANDIDATE',
      targetType: 'CandidateApplication',
      targetId: applicationId,
      details: {
        applicantName: `${app.user.firstName} ${app.user.lastName}`,
        userId: app.userId,
      },
      req,
    });

    return res.json({
      message: `Candidate application for ${app.user.firstName} ${app.user.lastName} has been declined. Account remains an active voter only.`,
      application: updated,
    });
  } catch (err) {
    console.error('Reject candidate application error:', err);
    return res.status(500).json({ error: 'Failed to reject candidate application.' });
  }
}

async function deleteUser(req, res) {
  try {
    const userId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        candidateApplication: true,
        candidatePosts: true,
      },
    });

    if (!user) {
      return res.status(404).json({ error: 'Voter account not found.' });
    }

    if (user.faceImagePath) {
      await deleteFaceImage(user.faceImagePath);
    }
    if (user.candidateApplication?.photoPath) {
      await deleteFaceImage(user.candidateApplication.photoPath);
    }
    for (const post of user.candidatePosts || []) {
      if (post.photoPath) {
        await deleteFaceImage(post.photoPath);
      }
    }

    const options = await prisma.mockElectionOption.findMany({
      where: { candidateUserId: userId },
    });
    for (const opt of options) {
      if (opt.voteCount === 0) {
        await prisma.mockElectionOption.delete({ where: { id: opt.id } });
      } else {
        await prisma.mockElectionOption.update({
          where: { id: opt.id },
          data: { candidateUserId: null },
        });
      }
    }

    await prisma.user.delete({
      where: { id: userId },
    });

    await logAdminAction({
      adminId: req.admin.id,
      action: 'ADMIN_DELETE_USER',
      targetType: 'User',
      targetId: userId,
      details: {
        email: user.email,
        name: `${user.firstName} ${user.lastName}`,
        phoneNumber: user.phoneNumber,
      },
      req,
    });

    return res.json({
      message: `Voter account for "${user.firstName} ${user.lastName}" (ID: ${userId}) has been deleted successfully.`,
    });
  } catch (err) {
    console.error('Delete user error:', err);
    return res.status(500).json({ error: 'Failed to delete voter account.' });
  }
}

module.exports = {
  adminLogin,
  adminLogout,
  getAdminSession,
  getDashboardStats,
  listUsers,
  getUserDetails,
  updateUserStatus,
  exportUsersExcel,
  exportUsersCsv,
  getAuditLogs,
  listCandidates,
  addCandidate,
  removeCandidate,
  listCandidateApplications,
  approveCandidateApplication,
  rejectCandidateApplication,
  deleteUser,
};
