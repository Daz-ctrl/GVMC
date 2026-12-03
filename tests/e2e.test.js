const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');
const ExcelJS = require('exceljs');
const EmbeddedPostgres = require('embedded-postgres').default;

class CookieClient {
  constructor(baseUrl) {
    this.baseUrl = baseUrl;
    this.cookies = new Map();
  }

  _updateCookies(response) {
    const setCookieHeaders = response.headers.getSetCookie
      ? response.headers.getSetCookie()
      : [];
    for (const raw of setCookieHeaders) {
      const [pair] = raw.split(';');
      const eqIdx = pair.indexOf('=');
      if (eqIdx === -1) continue;
      const name = pair.slice(0, eqIdx).trim();
      const val = pair.slice(eqIdx + 1).trim();
      if (!val) {
        this.cookies.delete(name);
      } else {
        this.cookies.set(name, val);
      }
    }
  }

  _cookieHeader() {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }

  async ensureCsrf() {
    const res = await this.rawRequest('GET', '/api/auth/csrf-token');
    const json = await res.json();
    return json.csrfToken;
  }

  async rawRequest(method, urlPath, body = null, extraHeaders = {}) {
    const headers = { ...extraHeaders };
    const cookieStr = this._cookieHeader();
    if (cookieStr) headers.Cookie = cookieStr;

    if (body !== null && !(body instanceof Buffer)) {
      headers['Content-Type'] = 'application/json';
    }

    const res = await fetch(`${this.baseUrl}${urlPath}`, {
      method,
      headers,
      body: body !== null && !(body instanceof Buffer) ? JSON.stringify(body) : body,
    });
    this._updateCookies(res);
    return res;
  }

  async request(method, urlPath, body = null) {
    const headers = {};
    if (!['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase())) {
      const csrf = this.cookies.get('gvmc_csrf') || (await this.ensureCsrf());
      headers['X-CSRF-Token'] = csrf;
    }
    return this.rawRequest(method, urlPath, body, headers);
  }
}

async function runTests() {
  const dbDir = path.resolve(__dirname, '../.tmp-pg-e2e');
  fs.rmSync(dbDir, { recursive: true, force: true });

  const pg = new EmbeddedPostgres({
    databaseDir: dbDir,
    user: 'postgres',
    password: 'e2e_test_password',
    port: 54399,
    persistent: false,
  });

  await pg.initialise();
  await pg.start();

  let server = null;
  let prisma = null;

  try {
    await pg.createDatabase('gvmc_vote_portal_e2e');
    const databaseUrl = 'postgresql://postgres:e2e_test_password@localhost:54399/gvmc_vote_portal_e2e?schema=public';
    process.env.DATABASE_URL = databaseUrl;
    process.env.NODE_ENV = 'test';
    process.env.DISABLE_RATE_LIMIT = 'true';
    process.env.SEED_SAMPLE_VOTERS = 'true';

    execSync('npx prisma migrate deploy --schema=backend/prisma/schema.prisma', {
      stdio: 'inherit',
      env: { ...process.env, DATABASE_URL: databaseUrl },
    });

    prisma = require('../backend/config/prisma');
    const { seedDatabase } = require('../backend/prisma/seed');
    await seedDatabase();

    const { createApp } = require('../backend/server');
    const app = createApp();
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', resolve);
    });

    const port = server.address().port;
    const baseUrl = `http://127.0.0.1:${port}`;
    console.log(`E2E server listening on ${baseUrl}`);

    const voter = new CookieClient(baseUrl);
    const admin = new CookieClient(baseUrl);

    // 1. Health & Static frontend pages
    const healthRes = await voter.rawRequest('GET', '/api/health');
    assert.equal(healthRes.status, 200);

    for (const page of ['/', '/register.html', '/dashboard.html', '/admin.html']) {
      const htmlRes = await voter.rawRequest('GET', page);
      assert.equal(htmlRes.status, 200, `Expected ${page} to load`);
    }

    // 2. CSRF protection rejects POST without token
    const noCsrfRes = await voter.rawRequest('POST', '/api/auth/login', {
      phoneNumber: '9000010001',
      password: 'DemoUser@2026',
    });
    assert.equal(noCsrfRes.status, 403);

    // 3. Registration validation checks (invalid inputs & failed face quality)
    await voter.ensureCsrf();
    const badRegRes = await voter.request('POST', '/api/auth/register', {
      firstName: 'A',
      lastName: '',
      email: 'not-an-email',
      phoneNumber: '123',
      cmfsCode: '',
      officeCode: '',
      designation: '',
      officeLocation: '',
      password: 'weak',
      confirmPassword: 'different',
      faceVerification: {
        status: 'FAILED',
        consent: false,
        metrics: { brightness: 15, sharpness: 5, centered: false },
      },
    });
    assert.equal(badRegRes.status, 400);
    const badRegJson = await badRegRes.json();
    assert.ok(badRegJson.fieldErrors.firstName);
    assert.ok(badRegJson.fieldErrors.email);
    assert.ok(badRegJson.fieldErrors.phoneNumber);
    assert.ok(badRegJson.fieldErrors.cmfsCode);
    assert.ok(badRegJson.fieldErrors.officeCode);
    assert.ok(badRegJson.fieldErrors.designation);
    assert.ok(badRegJson.fieldErrors.officeLocation);
    assert.ok(badRegJson.fieldErrors.password);
    assert.ok(badRegJson.fieldErrors.confirmPassword);
    assert.ok(badRegJson.fieldErrors.faceVerification);

    // 4. Successful registration (free-form CMFS code, office code, designation & office location)
    const sampleJpegBase64 = `data:image/jpeg;base64,${Buffer.alloc(300, 0xab).toString('base64')}`;
    const validRegPayload = {
      firstName: 'Surya',
      lastName: 'Kiran',
      email: 'surya.kiran.demo@gmail.com',
      phoneNumber: '9876543210',
      cmfsCode: 'DEMO7741',
      officeCode: 'OFF-12A',
      designation: 'Assistant Engineer',
      officeLocation: 'Custom Ward 12 Office',
      password: 'StrongPass@2026',
      confirmPassword: 'StrongPass@2026',
      faceVerification: {
        status: 'PASSED',
        consent: true,
        imageBase64: sampleJpegBase64,
        metrics: { brightness: 142, sharpness: 75, centered: true, faceCoverage: 0.32 },
      },
    };
    const regRes = await voter.request('POST', '/api/auth/register', validRegPayload);
    assert.equal(regRes.status, 201);
    const regJson = await regRes.json();
    assert.equal(regJson.title, 'Account Successfully Created!');
    assert.match(regJson.personalCode, /^\d{6}$/);
    assert.ok(regJson.emailDeliveryToken);

    // Verify plaintext password & personal code are NOT stored in DB
    const dbUser = await prisma.user.findUnique({ where: { id: regJson.user.id } });
    assert.notEqual(dbUser.passwordHash, validRegPayload.password);
    assert.notEqual(dbUser.personalCodeHash, regJson.personalCode);
    assert.equal(dbUser.cmfsCodeMasked, '******41');
    assert.equal(dbUser.officeCode, 'OFF-12A');
    assert.equal(dbUser.designation, 'Assistant Engineer');
    assert.equal(dbUser.workingBranch, 'Custom Ward 12 Office');
    assert.equal(dbUser.faceQualityStatus, 'PASSED');

    // 5. Duplicate rejection (phone & email)
    const dupRes = await voter.request('POST', '/api/auth/register', validRegPayload);
    assert.equal(dupRes.status, 409);
    const dupJson = await dupRes.json();
    assert.ok(dupJson.fieldErrors.email);
    assert.ok(dupJson.fieldErrors.phoneNumber);
    assert.ok(dupJson.fieldErrors.cmfsCode);

    // 6. Send Personal Code email (and verify single-use control)
    const emailRes = await voter.request('POST', '/api/auth/send-personal-code-email', {
      emailDeliveryToken: regJson.emailDeliveryToken,
    });
    assert.equal(emailRes.status, 200);
    const replayEmailRes = await voter.request('POST', '/api/auth/send-personal-code-email', {
      emailDeliveryToken: regJson.emailDeliveryToken,
    });
    assert.equal(replayEmailRes.status, 409);

    // 7. Voter login (invalid then valid)
    const badLoginRes = await voter.request('POST', '/api/auth/login', {
      phoneNumber: '9876543210',
      password: 'WrongPassword@1',
    });
    assert.equal(badLoginRes.status, 401);

    const loginRes = await voter.request('POST', '/api/auth/login', {
      phoneNumber: '9876543210',
      password: validRegPayload.password,
    });
    assert.equal(loginRes.status, 200);
    assert.ok(voter.cookies.get('gvmc_session'));

    // 8. Voter dashboard & mock voting
    const dashRes = await voter.request('GET', '/api/voter/dashboard');
    assert.equal(dashRes.status, 200);
    const dashJson = await dashRes.json();
    assert.equal(dashJson.voter.firstName, 'Surya');
    assert.equal(dashJson.voter.officeCode, 'OFF-12A');
    assert.equal(dashJson.voter.designation, 'Assistant Engineer');
    assert.equal(dashJson.voter.officeLocation, 'Custom Ward 12 Office');
    assert.equal(dashJson.election.hasVoted, false);
    assert.ok(dashJson.election.options.length >= 2);
    assert.ok(dashJson.election.options[0].photoUrl);

    const electionId = dashJson.election.id;
    const optionIdsByPos = new Map();
    for (const opt of dashJson.election.options) {
      if (!optionIdsByPos.has(opt.position)) {
        optionIdsByPos.set(opt.position, opt.id);
      }
    }
    const allOptionIds = Array.from(optionIdsByPos.values());
    assert.ok(allOptionIds.length >= 2);

    // Partial vote (missing categories) fails
    const partialVoteRes = await voter.request('POST', '/api/voter/vote', {
      electionId,
      optionIds: [allOptionIds[0]],
      personalCode: regJson.personalCode,
    });
    assert.equal(partialVoteRes.status, 400);

    // Wrong personal code fails
    const badVoteRes = await voter.request('POST', '/api/voter/vote', {
      electionId,
      optionIds: allOptionIds,
      personalCode: '000000',
    });
    assert.equal(badVoteRes.status, 401);

    // Correct personal code with all categories succeeds
    const voteRes = await voter.request('POST', '/api/voter/vote', {
      electionId,
      optionIds: allOptionIds,
      personalCode: regJson.personalCode,
    });
    assert.equal(voteRes.status, 201);
    const voteJson = await voteRes.json();
    assert.match(voteJson.receiptCode, /^GVMC-[A-F0-9]+$/);

    // Duplicate vote in same election is blocked
    const dupVoteRes = await voter.request('POST', '/api/voter/vote', {
      electionId,
      optionIds: allOptionIds,
      personalCode: regJson.personalCode,
    });
    assert.equal(dupVoteRes.status, 409);

    // 9. Role-based access control: voter cannot access admin endpoints
    const forbiddenAdminRes = await voter.request('GET', '/api/admin/users');
    assert.equal(forbiddenAdminRes.status, 403);

    // 10. Administrator login, stats, filtering, sorting, status update, audit logs & Excel export
    await admin.ensureCsrf();
    const adminLoginRes = await admin.request('POST', '/api/admin/login', {
      username: process.env.ADMIN_DEFAULT_USERNAME || 'admin',
      password: process.env.ADMIN_DEFAULT_PASSWORD || 'admin1234',
    });
    assert.equal(adminLoginRes.status, 200);

    const statsRes = await admin.request('GET', '/api/admin/stats');
    assert.equal(statsRes.status, 200);
    const statsJson = await statsRes.json();
    assert.equal(statsJson.stats.totalRegisteredUsers, 6);
    assert.equal(statsJson.stats.totalMockVotes, 1);
    assert.ok(statsJson.stats.totalPendingVerification >= 1);

    const usersSearchRes = await admin.request(
      'GET',
      '/api/admin/users?search=Surya&branch=Custom%20Ward%2012%20Office&sortBy=id&sortDir=asc'
    );
    assert.equal(usersSearchRes.status, 200);
    const usersSearchJson = await usersSearchRes.json();
    assert.equal(usersSearchJson.users.length, 1);
    assert.equal(usersSearchJson.users[0].email, 'surya.kiran.demo@gmail.com');
    assert.equal(usersSearchJson.users[0].faceQualityStatus, 'PASSED');

    const userDetailRes = await admin.request('GET', `/api/admin/users/${regJson.user.id}`);
    assert.equal(userDetailRes.status, 200);
    const userDetailJson = await userDetailRes.json();
    assert.equal(userDetailJson.user.passwordHash, undefined);
    assert.equal(userDetailJson.user.personalCodeHash, undefined);
    assert.ok(userDetailJson.user.lastLoginAt);

    const statusUpdateRes = await admin.request('PATCH', `/api/admin/users/${regJson.user.id}/status`, {
      registrationStatus: 'VERIFIED',
    });
    assert.equal(statusUpdateRes.status, 200);

    const exportRes = await admin.request('GET', '/api/admin/users/export');
    assert.equal(exportRes.status, 200);
    const xlsxBuffer = Buffer.from(await exportRes.arrayBuffer());
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(xlsxBuffer);
    const sheet = workbook.getWorksheet('Registered Accounts');
    assert.ok(sheet);
    const headers = sheet.getRow(4).values.slice(1);
    assert.ok(headers.includes('Office Code'));
    assert.ok(headers.includes('Designation'));
    assert.ok(headers.includes('Office Location'));
    assert.ok(headers.includes('Face Verification'));
    assert.ok(headers.includes('Last Login'));
    assert.ok(headers.includes('Verification Photo'));
    assert.ok(!headers.includes('Password'));
    assert.ok(!headers.includes('Personal Code'));
    assert.ok(!headers.includes('Selected Option'));

    // Verify ExcelJS image embedding directly with a sample JPEG buffer
    const { buildRegistrationsWorkbook } = require('../backend/services/excelService');
    const imgWbBuffer = await buildRegistrationsWorkbook([dbUser], 'admin', {
      [dbUser.id]: { buffer: Buffer.alloc(300, 0xff), extension: 'jpeg' },
    });
    const imgWb = new ExcelJS.Workbook();
    await imgWb.xlsx.load(Buffer.from(imgWbBuffer));
    const imgSheet = imgWb.getWorksheet('Registered Accounts');
    assert.equal(imgSheet.getImages().length, 1);

    const csvRes = await admin.request('GET', '/api/admin/users/export-csv');
    assert.equal(csvRes.status, 200);
    const csvText = await csvRes.text();
    assert.ok(csvText.startsWith('ID,First Name,Last Name,Gmail,Phone Number,CMFS Code,Office Code,Designation,Office Location,Face Verification,Registration Date,Last Login,Status'));
    assert.ok(csvText.includes('OFF-12A'));
    assert.ok(csvText.includes('Assistant Engineer'));
    assert.ok(csvText.includes('surya.kiran.demo@gmail.com'));

    // Admin candidate management (list, add, remove)
    const candListRes = await admin.request('GET', '/api/admin/candidates');
    assert.equal(candListRes.status, 200);
    const candListJson = await candListRes.json();
    assert.ok(candListJson.candidates.length >= 4);

    const addCandRes = await admin.request('POST', '/api/admin/candidates', {
      name: 'Test Candidate',
      description: 'Test Ward Nominee',
    });
    assert.equal(addCandRes.status, 201);
    const addCandJson = await addCandRes.json();
    assert.equal(addCandJson.candidate.name, 'Test Candidate');
    assert.ok(addCandJson.candidate.photoUrl);

    const delCandRes = await admin.request('DELETE', `/api/admin/candidates/${addCandJson.candidate.id}`);
    assert.equal(delCandRes.status, 200);

    // 11. Voter candidate nomination application (invalid position fails, valid position succeeds)
    const badCandAppRes = await voter.request('POST', '/api/voter/candidate-application', {
      position: 'Invalid Position',
      manifesto: 'I pledge improved stormwater drainage and 24/7 civic maintenance.',
    });
    assert.equal(badCandAppRes.status, 400);

    const candAppRes = await voter.request('POST', '/api/voter/candidate-application', {
      position: 'Legal & Service Matters Secretary',
      manifesto: 'I pledge improved stormwater drainage, tree-lined walking tracks, and 24/7 civic maintenance.',
      partyOrAffiliation: 'Civic Progress Slate',
    });
    assert.equal(candAppRes.status, 201);
    const candAppJson = await candAppRes.json();
    assert.equal(candAppJson.application.status, 'PENDING');
    assert.equal(candAppJson.application.position, 'Legal & Service Matters Secretary');

    // 12. Election Officer login (eo / eo1234) & candidate application review
    const eo = new CookieClient(baseUrl);
    await eo.ensureCsrf();
    const eoLoginRes = await eo.request('POST', '/api/admin/login', {
      username: 'eo',
      password: 'eo1234',
    });
    assert.equal(eoLoginRes.status, 200);
    const eoLoginJson = await eoLoginRes.json();
    assert.equal(eoLoginJson.admin.role, 'ELECTION_OFFICER');

    const eoAppsRes = await eo.request('GET', '/api/admin/candidate-applications?status=PENDING');
    assert.equal(eoAppsRes.status, 200);
    const eoAppsJson = await eoAppsRes.json();
    assert.ok(eoAppsJson.applications.length >= 1);
    const userApp = eoAppsJson.applications.find((a) => a.id === candAppJson.application.id);
    assert.ok(userApp);

    const approveRes = await eo.request('POST', `/api/admin/candidate-applications/${userApp.id}/approve`, {
      notes: 'Approved nomination by Election Officer',
    });
    assert.equal(approveRes.status, 200);

    // Voter dashboard reflects approved candidate status
    const candDashRes = await voter.request('GET', '/api/voter/dashboard');
    assert.equal(candDashRes.status, 200);
    const candDashJson = await candDashRes.json();
    assert.equal(candDashJson.isCandidate, true);
    assert.equal(candDashJson.candidateApplication.status, 'APPROVED');

    // 13. Candidate campaign posts with 6-digit Personal Code authentication
    const badPostRes = await voter.request('POST', '/api/voter/candidate-posts', {
      content: 'Our vision for clean water and green neighborhood parks is ready!',
      personalCode: '000000',
    });
    assert.equal(badPostRes.status, 401);

    const postRes = await voter.request('POST', '/api/voter/candidate-posts', {
      content: 'Our vision for clean water and green neighborhood parks is ready!',
      personalCode: regJson.personalCode,
    });
    assert.equal(postRes.status, 201);
    const postJson = await postRes.json();
    assert.ok(postJson.post.id);

    // Add comment on candidate post
    const commentRes = await voter.request('POST', `/api/voter/candidate-posts/${postJson.post.id}/comments`, {
      content: 'Great initiative! Looking forward to cleaner ward parks.',
    });
    assert.equal(commentRes.status, 201);
    const commentJson = await commentRes.json();
    assert.equal(commentJson.comment.content, 'Great initiative! Looking forward to cleaner ward parks.');

    const feedRes = await voter.request('GET', '/api/voter/candidate-posts');
    assert.equal(feedRes.status, 200);
    const feedJson = await feedRes.json();
    assert.ok(feedJson.posts.length >= 1);
    assert.equal(feedJson.posts[0].content, 'Our vision for clean water and green neighborhood parks is ready!');
    assert.equal(feedJson.posts[0].candidate.position, 'Legal & Service Matters Secretary');
    assert.equal(feedJson.posts[0].comments.length, 1);
    assert.equal(feedJson.posts[0].comments[0].content, 'Great initiative! Looking forward to cleaner ward parks.');

    // 13b. Leader Polls & Community Reactions
    const badPollRes = await voter.request('POST', '/api/voter/polls', {
      question: 'Which ward project should start first?',
      options: ['Water Pipeline Upgrade', 'Solar Streetlights'],
      personalCode: '000000',
    });
    assert.equal(badPollRes.status, 401);

    const pollRes = await voter.request('POST', '/api/voter/polls', {
      question: 'Which ward project should start first?',
      options: ['Water Pipeline Upgrade', 'Solar Streetlights', 'Drainage Cleaning'],
      personalCode: regJson.personalCode,
    });
    assert.equal(pollRes.status, 201);
    const pollJson = await pollRes.json();
    assert.equal(pollJson.poll.options.length, 3);

    // Vote on poll option
    const pollVoteRes = await voter.request('POST', `/api/voter/polls/${pollJson.poll.id}/vote`, {
      optionId: pollJson.poll.options[0].id,
    });
    assert.equal(pollVoteRes.status, 200);
    const pollVoteJson = await pollVoteRes.json();
    assert.equal(pollVoteJson.poll.totalVotes, 1);
    assert.equal(pollVoteJson.poll.userVotedOptionId, pollJson.poll.options[0].id);

    // React to poll with emoji
    const reactRes = await voter.request('POST', `/api/voter/polls/${pollJson.poll.id}/react`, {
      emoji: '👍',
    });
    assert.equal(reactRes.status, 200);
    const reactJson = await reactRes.json();
    assert.equal(reactJson.reacted, true);
    const thumbsUp = reactJson.poll.reactions.find((r) => r.emoji === '👍');
    assert.equal(thumbsUp.count, 1);
    assert.equal(thumbsUp.reactedByMe, true);

    // Admin creates & deletes a poll
    const adminPollRes = await admin.request('POST', '/api/admin/polls', {
      question: 'Official Demo Feedback Poll',
      options: ['Excellent', 'Needs Improvement'],
    });
    assert.equal(adminPollRes.status, 201);
    const adminPollJson = await adminPollRes.json();
    const adminDelPollRes = await admin.request('DELETE', `/api/admin/polls/${adminPollJson.poll.id}`);
    assert.equal(adminDelPollRes.status, 200);

    // 14. Admin ability to delete user
    const dispClient = new CookieClient(baseUrl);
    const dispCsrf = await dispClient.ensureCsrf();
    const disposableRegRes = await dispClient.rawRequest(
      'POST',
      '/api/auth/register',
      {
        firstName: 'Disposable',
        lastName: 'Voter',
        email: 'disposable.voter@gmail.com',
        phoneNumber: '9000088888',
        cmfsCode: 'CMFS-888888',
        officeCode: 'OFF-DISP',
        designation: 'Clerk',
        officeLocation: 'Visakhapatnam Zone 1 - Main Office',
        password: 'Password@2026',
        confirmPassword: 'Password@2026',
        faceVerification: {
          status: 'PASSED',
          consent: true,
          imageBase64: sampleJpegBase64,
          metrics: { brightness: 142, sharpness: 75, centered: true, faceCoverage: 0.32 },
        },
      },
      { 'x-csrf-token': dispCsrf }
    );
    assert.equal(disposableRegRes.status, 201);
    const dispJson = await disposableRegRes.json();

    const deleteUserRes = await admin.request('DELETE', `/api/admin/users/${dispJson.user.id}`);
    assert.equal(deleteUserRes.status, 200);

    const checkDeletedRes = await admin.request('GET', `/api/admin/users/${dispJson.user.id}`);
    assert.equal(checkDeletedRes.status, 404);

    const auditRes = await admin.request('GET', '/api/admin/audit-logs');
    assert.equal(auditRes.status, 200);
    const auditJson = await auditRes.json();
    const actions = auditJson.logs.map((l) => l.action);
    assert.ok(actions.includes('ADMIN_LOGIN_SUCCESS'));
    assert.ok(actions.includes('ADMIN_VIEW_USER_DETAILS'));
    assert.ok(actions.includes('ADMIN_UPDATE_USER_STATUS'));
    assert.ok(actions.includes('ADMIN_EXPORT_EXCEL'));
    assert.ok(actions.includes('ADMIN_EXPORT_CSV'));
    assert.ok(actions.includes('ADMIN_ADD_CANDIDATE'));
    assert.ok(actions.includes('ADMIN_REMOVE_CANDIDATE'));
    assert.ok(actions.includes('EO_APPROVE_CANDIDATE'));
    assert.ok(actions.includes('ADMIN_DELETE_USER'));
    assert.ok(actions.includes('ADMIN_CREATE_POLL'));
    assert.ok(actions.includes('ADMIN_DELETE_POLL'));

    console.log('ALL E2E TESTS PASSED SUCCESSFULLY!');
  } finally {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (prisma) {
      await prisma.$disconnect();
    }
    await pg.stop();
    fs.rmSync(dbDir, { recursive: true, force: true });
  }
}

runTests().catch((err) => {
  console.error('E2E TEST FAILED:', err);
  process.exit(1);
});
