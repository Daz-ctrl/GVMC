document.addEventListener('DOMContentLoaded', () => {
  const { apiRequest, escapeHtml, formatDateTime, showAlert } = window.GVMC;

  const dashboardAlert = document.getElementById('dashboard-alert');
  const openVoteBtn = document.getElementById('open-vote-modal-btn');
  const secondaryVoteBtn = document.getElementById('cast-vote-secondary-btn');
  const logoutBtn = document.getElementById('logout-btn');

  // Vote modal elements
  const voteModal = document.getElementById('vote-modal');
  const voteFormView = document.getElementById('vote-form-view');
  const voteSuccessView = document.getElementById('vote-success-view');
  const voteModalAlert = document.getElementById('vote-modal-alert');
  const castVoteForm = document.getElementById('cast-vote-form');
  const ballotOptionsList = document.getElementById('ballot-options-list');
  const submitVoteBtn = document.getElementById('submit-vote-btn');
  const cancelVoteBtn = document.getElementById('cancel-vote-btn');
  const doneVoteBtn = document.getElementById('done-vote-btn');

  // Regenerate modal elements
  const regenModal = document.getElementById('regen-modal');
  const openRegenBtn = document.getElementById('open-regen-modal-btn');
  const closeRegenBtn = document.getElementById('close-regen-btn');
  const regenForm = document.getElementById('regen-form');
  const regenAlert = document.getElementById('regen-alert');
  const regenResultBox = document.getElementById('regen-result-box');
  const regenNewCodeEl = document.getElementById('regen-new-code');
  const submitRegenBtn = document.getElementById('submit-regen-btn');

  let dashboardData = null;

  const STATUS_LABELS = {
    PENDING_VERIFICATION: 'Pending Verification',
    VERIFIED: 'Verified',
    REJECTED: 'Rejected',
  };

  const FACE_LABELS = {
    PASSED: 'Passed',
    FAILED: 'Failed',
    NOT_SUBMITTED: 'Not Submitted',
  };

  async function loadDashboard() {
    try {
      dashboardData = await apiRequest('/api/voter/dashboard');
      renderDashboard(dashboardData);
    } catch (err) {
      if (err.status === 401 || err.status === 403) {
        window.location.href = '/index.html';
        return;
      }
      showAlert(dashboardAlert, err.message || 'Failed to load voter dashboard.', 'error');
    }
  }

  function renderDashboard(data) {
    const { voter, election } = data;

    document.getElementById('header-user-pill').textContent = `${voter.firstName} ${voter.lastName}`;
    document.getElementById('welcome-heading').textContent = `Welcome, ${voter.firstName}!`;
    document.getElementById('voter-branch-meta').textContent = `${voter.designation && voter.designation !== '—' ? `${voter.designation} • ` : ''}${voter.officeLocation || voter.workingBranch} • Demo Account #${voter.id}`;

    document.getElementById('card-reg-status').textContent =
      STATUS_LABELS[voter.registrationStatus] || voter.registrationStatus;
    document.getElementById('card-face-status').textContent =
      `Face Quality Check: ${FACE_LABELS[voter.faceQualityStatus] || 'Not Submitted'}`;

    document.getElementById('summary-name').textContent = `${voter.firstName} ${voter.lastName}`;
    document.getElementById('summary-phone').textContent = voter.phoneNumber;
    document.getElementById('summary-email').textContent = voter.email;
    document.getElementById('summary-cmfs').textContent = voter.cmfsCodeMasked;
    document.getElementById('summary-office-code').textContent = voter.officeCode || '—';
    document.getElementById('summary-designation').textContent = voter.designation || '—';
    document.getElementById('summary-branch').textContent = voter.officeLocation || voter.workingBranch;

    if (!election) {
      document.getElementById('card-election-status').textContent = 'No Active Election';
      document.getElementById('card-vote-participation').textContent = 'Check back later';
      document.getElementById('election-title').textContent = 'No Mock Election Scheduled';
      document.getElementById('election-description').textContent = 'There is currently no active mock election.';
      openVoteBtn.disabled = true;
      secondaryVoteBtn.disabled = true;
      return;
    }

    document.getElementById('election-title').textContent = election.title;
    document.getElementById('election-description').textContent = election.description;
    document.getElementById('election-window').textContent =
      `Mock Voting Window: ${formatDateTime(election.startDate)} – ${formatDateTime(election.endDate)}`;
    document.getElementById('vote-modal-election-name').textContent = election.title;

    const canVote =
      election.status === 'ACTIVE' &&
      !election.hasVoted &&
      voter.registrationStatus !== 'REJECTED';

    document.getElementById('card-election-status').textContent =
      election.status === 'ACTIVE' ? 'Active (Mock Poll)' : election.status;
    document.getElementById('card-vote-participation').textContent = election.hasVoted
      ? 'Vote Submitted (1 of 1)'
      : 'Not Yet Voted';

    const confirmationBox = document.getElementById('vote-confirmation-box');
    const voteCtaBox = document.getElementById('vote-cta-box');

    if (election.hasVoted) {
      confirmationBox.classList.remove('hidden');
      document.getElementById('vote-receipt-code').textContent = election.receiptCode;
      document.getElementById('vote-submitted-at').textContent = formatDateTime(election.votedAt);
      voteCtaBox.classList.add('hidden');
      openVoteBtn.disabled = true;
      openVoteBtn.textContent = 'Mock Vote Submitted';
    } else {
      confirmationBox.classList.add('hidden');
      voteCtaBox.classList.remove('hidden');
      openVoteBtn.disabled = !canVote;
      secondaryVoteBtn.disabled = !canVote;
      openVoteBtn.textContent = 'Cast Mock Vote';
    }

    if (voter.registrationStatus === 'REJECTED') {
      showAlert(
        dashboardAlert,
        'Your demo registration status is Rejected. Contact an administrator to review your account.',
        'error'
      );
    }

    renderBallotOptions(election.options || []);
  }

  function renderBallotOptions(options) {
    if (!options || options.length === 0) {
      ballotOptionsList.innerHTML =
        '<p class="field-hint">No candidates have been added to this mock election yet.</p>';
      return;
    }

    ballotOptionsList.innerHTML = options
      .map(
        (opt) => `
      <label class="ballot-option" data-option-id="${opt.id}">
        <input type="radio" name="ballotOption" value="${opt.id}" />
        <img
          src="${escapeHtml(opt.photoUrl || '/assets/candidate-1.svg')}"
          alt="${escapeHtml(opt.label)}"
          class="candidate-avatar"
        />
        <div>
          <div style="font-weight: 700; color: var(--navy-900); font-size: 0.96rem;">${escapeHtml(opt.label)}</div>
          <div style="font-size: 0.8rem; color: var(--slate-600); margin-top: 0.15rem;">${escapeHtml(opt.description)}</div>
        </div>
      </label>
    `
      )
      .join('');

    ballotOptionsList.querySelectorAll('.ballot-option').forEach((card) => {
      card.addEventListener('click', () => {
        ballotOptionsList.querySelectorAll('.ballot-option').forEach((c) => c.classList.remove('selected'));
        card.classList.add('selected');
      });
    });
  }

  function openVoteModal() {
    if (!dashboardData?.election || dashboardData.election.hasVoted) return;
    showAlert(voteModalAlert, '');
    castVoteForm.reset();
    ballotOptionsList.querySelectorAll('.ballot-option').forEach((c) => c.classList.remove('selected'));
    voteFormView.classList.remove('hidden');
    voteSuccessView.classList.add('hidden');
    voteModal.classList.add('open');
  }

  openVoteBtn.addEventListener('click', openVoteModal);
  secondaryVoteBtn.addEventListener('click', openVoteModal);
  cancelVoteBtn.addEventListener('click', () => voteModal.classList.remove('open'));

  castVoteForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    showAlert(voteModalAlert, '');

    const selected = castVoteForm.querySelector('input[name="ballotOption"]:checked');
    const personalCode = document.getElementById('votePersonalCode').value.trim();

    if (!selected) {
      showAlert(voteModalAlert, 'Please select one mock ballot option.', 'error');
      return;
    }
    if (!/^\d{6}$/.test(personalCode)) {
      showAlert(voteModalAlert, 'Please enter your valid 6-digit Personal Code.', 'error');
      return;
    }

    submitVoteBtn.disabled = true;
    submitVoteBtn.textContent = 'Submitting...';

    try {
      const res = await apiRequest('/api/voter/vote', {
        method: 'POST',
        body: JSON.stringify({
          electionId: dashboardData.election.id,
          optionId: Number(selected.value),
          personalCode,
        }),
      });

      document.getElementById('modal-receipt-code').textContent = res.receiptCode;
      voteFormView.classList.add('hidden');
      voteSuccessView.classList.remove('hidden');
      await loadDashboard();
    } catch (err) {
      showAlert(voteModalAlert, err.message || 'Unable to submit mock vote.', 'error');
    } finally {
      submitVoteBtn.disabled = false;
      submitVoteBtn.textContent = 'Submit Mock Vote';
    }
  });

  doneVoteBtn.addEventListener('click', () => {
    voteModal.classList.remove('open');
  });

  // Regenerate Personal Code modal
  openRegenBtn.addEventListener('click', () => {
    showAlert(regenAlert, '');
    regenForm.reset();
    regenResultBox.classList.add('hidden');
    regenModal.classList.add('open');
  });

  closeRegenBtn.addEventListener('click', () => regenModal.classList.remove('open'));

  regenForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    showAlert(regenAlert, '');
    const currentPassword = document.getElementById('regenCurrentPassword').value;
    if (!currentPassword) {
      showAlert(regenAlert, 'Please enter your current password.', 'error');
      return;
    }

    submitRegenBtn.disabled = true;
    submitRegenBtn.textContent = 'Generating...';

    try {
      const res = await apiRequest('/api/voter/regenerate-personal-code', {
        method: 'POST',
        body: JSON.stringify({ currentPassword }),
      });
      regenNewCodeEl.textContent = res.personalCode;
      regenResultBox.classList.remove('hidden');
      showAlert(regenAlert, res.message, 'success');
      regenForm.reset();
    } catch (err) {
      showAlert(regenAlert, err.message || 'Failed to regenerate Personal Code.', 'error');
    } finally {
      submitRegenBtn.disabled = false;
      submitRegenBtn.textContent = 'Regenerate & Email';
    }
  });

  logoutBtn.addEventListener('click', async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore logout network error and redirect
    }
    window.location.href = '/index.html';
  });

  loadDashboard();
});
