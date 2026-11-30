const prisma = require('../config/prisma');
const env = require('../config/env');
const { hashSecret, hashCmfsCode, maskCmfsCode } = require('../services/cryptoService');

async function seedDatabase() {
  const adminPasswordHash = await hashSecret(env.adminDefault.password);

  const existingTargetAdmin = await prisma.admin.findUnique({
    where: { username: env.adminDefault.username },
  });

  if (existingTargetAdmin) {
    await prisma.admin.update({
      where: { id: existingTargetAdmin.id },
      data: { passwordHash: adminPasswordHash },
    });
  } else {
    const legacyDefaultAdmin =
      env.adminDefault.username !== 'gvmc_admin'
        ? await prisma.admin.findUnique({ where: { username: 'gvmc_admin' } })
        : null;

    if (legacyDefaultAdmin) {
      await prisma.admin.update({
        where: { id: legacyDefaultAdmin.id },
        data: {
          username: env.adminDefault.username,
          passwordHash: adminPasswordHash,
        },
      });
    } else {
      await prisma.admin.create({
        data: {
          username: env.adminDefault.username,
          fullName: 'Portal Demo Administrator',
          passwordHash: adminPasswordHash,
          role: 'ADMIN',
        },
      });
    }
  }

  // Seed or update Election Officer account (eo / eo1234)
  const eoPasswordHash = await hashSecret('eo1234');
  await prisma.admin.upsert({
    where: { username: 'eo' },
    update: {
      passwordHash: eoPasswordHash,
      role: 'ELECTION_OFFICER',
      fullName: 'GVMC Election Officer',
    },
    create: {
      username: 'eo',
      passwordHash: eoPasswordHash,
      fullName: 'GVMC Election Officer',
      role: 'ELECTION_OFFICER',
    },
  });

  const placeholderCandidates = [
    {
      position: 'President',
      label: 'Kiran Kumar',
      description: 'Placeholder Candidate — Civic Infrastructure & Ward Services',
      photoUrl: '/assets/candidate-1.svg',
    },
    {
      position: 'Working President',
      label: 'Priya Deshmukh',
      description: 'Placeholder Candidate — Public Parks & Sanitation',
      photoUrl: '/assets/candidate-2.svg',
    },
    {
      position: 'General Secretary',
      label: 'Ramesh Naidu',
      description: 'Placeholder Candidate — Urban Mobility & Streetlighting',
      photoUrl: '/assets/candidate-3.svg',
    },
    {
      position: 'Treasurer',
      label: 'Sneha Reddy',
      description: 'Placeholder Candidate — Digital Civic Services & Welfare',
      photoUrl: '/assets/candidate-4.svg',
    },
  ];

  const existingElection = await prisma.mockElection.findFirst({
    where: { title: 'GVMC Educational Mock Civic Priorities Poll 2026' },
    include: { options: true, _count: { select: { votes: true } } },
  });

  if (!existingElection) {
    const startDate = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const endDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    await prisma.mockElection.create({
      data: {
        title: 'GVMC Educational Mock Civic Priorities Poll 2026',
        description:
          'Fictional municipal demonstration ballot to illustrate secure mock voting and administrative candidate management.',
        status: 'ACTIVE',
        startDate,
        endDate,
        options: {
          create: placeholderCandidates,
        },
      },
    });
  } else if (
    existingElection._count.votes === 0 &&
    existingElection.options.some((o) => o.label.startsWith('Proposal A —'))
  ) {
    await prisma.$transaction([
      prisma.mockElectionOption.deleteMany({ where: { electionId: existingElection.id } }),
      prisma.mockElectionOption.createMany({
        data: placeholderCandidates.map((c) => ({
          ...c,
          electionId: existingElection.id,
        })),
      }),
    ]);
  }

  const shouldSeedSampleVoters = process.env.SEED_SAMPLE_VOTERS === 'true';
  const existingUsers = shouldSeedSampleVoters ? await prisma.user.count() : -1;
  if (shouldSeedSampleVoters && existingUsers === 0) {
    const demoPasswordHash = await hashSecret('DemoUser@2026');
    const demoCodeHash = await hashSecret('123456');

    const sampleVoters = [
      {
        firstName: 'Aarav',
        lastName: 'Rao',
        email: 'aarav.rao.demo@gmail.com',
        phoneNumber: '9000010001',
        cmfsCode: 'CMFS-DEMO01',
        workingBranch: 'Zone 3 - Central City',
        faceQualityStatus: 'PASSED',
        registrationStatus: 'VERIFIED',
      },
      {
        firstName: 'Ananya',
        lastName: 'Sharma',
        email: 'ananya.sharma.demo@gmail.com',
        phoneNumber: '9000010002',
        cmfsCode: 'CMFS-DEMO02',
        workingBranch: 'Zone 2 - Madhurawada',
        faceQualityStatus: 'PASSED',
        registrationStatus: 'PENDING_VERIFICATION',
      },
      {
        firstName: 'Vikram',
        lastName: 'Nair',
        email: 'vikram.nair.demo@gmail.com',
        phoneNumber: '9000010003',
        cmfsCode: 'CMFS-DEMO03',
        workingBranch: 'Zone 5 - Gajuwaka',
        faceQualityStatus: 'FAILED',
        registrationStatus: 'PENDING_VERIFICATION',
      },
      {
        firstName: 'Meera',
        lastName: 'Reddy',
        email: 'meera.reddy.demo@gmail.com',
        phoneNumber: '9000010004',
        cmfsCode: 'CMFS-DEMO04',
        workingBranch: 'Zone 4 - Dwaraka Nagar',
        faceQualityStatus: 'PASSED',
        registrationStatus: 'VERIFIED',
      },
      {
        firstName: 'Karthik',
        lastName: 'Varma',
        email: 'karthik.varma.demo@gmail.com',
        phoneNumber: '9000010005',
        cmfsCode: 'CMFS-DEMO05',
        workingBranch: 'Head Office - Engineering',
        faceQualityStatus: 'NOT_SUBMITTED',
        registrationStatus: 'PENDING_VERIFICATION',
      },
    ];

    for (const sample of sampleVoters) {
      await prisma.user.create({
        data: {
          firstName: sample.firstName,
          lastName: sample.lastName,
          email: sample.email,
          phoneNumber: sample.phoneNumber,
          cmfsCodeHash: hashCmfsCode(sample.cmfsCode),
          cmfsCodeMasked: maskCmfsCode(sample.cmfsCode),
          workingBranch: sample.workingBranch,
          passwordHash: demoPasswordHash,
          faceQualityStatus: sample.faceQualityStatus,
          faceQualityMeta:
            sample.faceQualityStatus === 'PASSED'
              ? { brightness: 138, sharpness: 64, centered: true, faceCoverage: 0.31 }
              : null,
          personalCodeHash: demoCodeHash,
          registrationStatus: sample.registrationStatus,
          role: 'VOTER',
        },
      });
    }
  }
}

if (require.main === module) {
  seedDatabase()
    .then(async () => {
      console.log('Seed completed successfully.');
      await prisma.$disconnect();
    })
    .catch(async (err) => {
      console.error('Seed failed:', err);
      await prisma.$disconnect();
      process.exit(1);
    });
}

module.exports = { seedDatabase };
