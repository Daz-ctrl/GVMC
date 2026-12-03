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

  // Candidate Application elements
  const applyCandidateBtn = document.getElementById('apply-candidate-btn');
  const candidateStatusPill = document.getElementById('candidate-status-pill');
  const candAppModal = document.getElementById('candidate-app-modal');
  const closeCandAppX = document.getElementById('close-cand-app-x');
  const cancelCandAppBtn = document.getElementById('cancel-cand-app-btn');
  const candAppForm = document.getElementById('cand-app-form');
  const candAppAlert = document.getElementById('cand-app-alert');
  const appCandidateName = document.getElementById('appCandidateName');
  const appPosition = document.getElementById('appPosition');
  const appParty = document.getElementById('appParty');
  const appManifesto = document.getElementById('appManifesto');
  const appPhotoFile = document.getElementById('appPhotoFile');
  const submitCandAppBtn = document.getElementById('submit-cand-app-btn');

  // Candidate Post (Twitter-style In-App Feed) elements
  const makePostBtn = document.getElementById('make-post-btn');
  const feedMakePostBtn = document.getElementById('feed-make-post-btn');
  const candidatePostModal = document.getElementById('candidate-post-modal');
  const closePostX = document.getElementById('close-post-x');
  const cancelPostBtn = document.getElementById('cancel-post-btn');
  const candidatePostForm = document.getElementById('candidate-post-form');
  const postModalAlert = document.getElementById('post-modal-alert');
  const postContent = document.getElementById('postContent');
  const postPhotoFile = document.getElementById('postPhotoFile');
  const postPersonalCode = document.getElementById('postPersonalCode');
  const submitPostBtn = document.getElementById('submit-post-btn');
  const candidatePostsList = document.getElementById('candidate-posts-list');
  const refreshPostsBtn = document.getElementById('refresh-posts-btn');
  const postsAlert = document.getElementById('posts-alert');

  // Leader Polls & Reactions elements
  const conductPollBtn = document.getElementById('conduct-poll-btn');
  const feedConductPollBtn = document.getElementById('feed-conduct-poll-btn');
  const conductPollModal = document.getElementById('conduct-poll-modal');
  const closePollX = document.getElementById('close-poll-x');
  const cancelPollBtn = document.getElementById('cancel-poll-btn');
  const conductPollForm = document.getElementById('conduct-poll-form');
  const pollModalAlert = document.getElementById('poll-modal-alert');
  const pollQuestionInput = document.getElementById('pollQuestion');
  const pollOptionsInputs = document.getElementById('poll-options-inputs');
  const addPollOptionBtn = document.getElementById('add-poll-option-btn');
  const pollPersonalCode = document.getElementById('pollPersonalCode');
  const submitPollBtn = document.getElementById('submit-poll-btn');
  const leaderPollsList = document.getElementById('leader-polls-list');
  const refreshPollsBtn = document.getElementById('refresh-polls-btn');
  const pollsAlert = document.getElementById('polls-alert');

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

    // Candidate application & posting controls
    const candApp = data.candidateApplication;
    const isApprovedCandidate = Boolean(data.isCandidate);

    if (isApprovedCandidate) {
      candidateStatusPill.classList.remove('hidden', 'badge-warning', 'badge-danger', 'badge-info');
      candidateStatusPill.classList.add('badge-success');
      candidateStatusPill.textContent = 'Verified Candidate';
      applyCandidateBtn.classList.add('hidden');
      makePostBtn.classList.remove('hidden');
      feedMakePostBtn.classList.remove('hidden');
      conductPollBtn.classList.remove('hidden');
      feedConductPollBtn.classList.remove('hidden');
    } else if (candApp && candApp.status === 'PENDING') {
      candidateStatusPill.classList.remove('hidden', 'badge-success', 'badge-danger', 'badge-info');
      candidateStatusPill.classList.add('badge-warning');
      candidateStatusPill.textContent = 'Nomination: Under EO Review';
      applyCandidateBtn.classList.remove('hidden');
      applyCandidateBtn.textContent = 'Nomination Pending Review';
      applyCandidateBtn.disabled = true;
      makePostBtn.classList.add('hidden');
      feedMakePostBtn.classList.add('hidden');
      conductPollBtn.classList.add('hidden');
      feedConductPollBtn.classList.add('hidden');
    } else if (candApp && candApp.status === 'REJECTED') {
      candidateStatusPill.classList.remove('hidden', 'badge-success', 'badge-warning', 'badge-info');
      candidateStatusPill.classList.add('badge-danger');
      candidateStatusPill.textContent = 'Nomination Declined (Voter Only)';
      applyCandidateBtn.classList.remove('hidden');
      applyCandidateBtn.textContent = 'Re-apply as Candidate';
      applyCandidateBtn.disabled = false;
      makePostBtn.classList.add('hidden');
      feedMakePostBtn.classList.add('hidden');
      conductPollBtn.classList.add('hidden');
      feedConductPollBtn.classList.add('hidden');
    } else {
      candidateStatusPill.classList.add('hidden');
      applyCandidateBtn.classList.remove('hidden');
      applyCandidateBtn.textContent = 'Apply to be a Candidate';
      applyCandidateBtn.disabled = false;
      makePostBtn.classList.add('hidden');
      feedMakePostBtn.classList.add('hidden');
      conductPollBtn.classList.add('hidden');
      feedConductPollBtn.classList.add('hidden');
    }

    renderBallotOptions(election.options || [], election.positions || []);
    loadPolls();
    loadCandidatePosts();
  }

  let activeBallotCategories = [];

  function renderBallotOptions(options, positions) {
    if (!options || options.length === 0) {
      activeBallotCategories = [];
      ballotOptionsList.innerHTML =
        '<p class="field-hint">No candidates have been added to this mock election yet.</p>';
      return;
    }

    const grouped = new Map();
    for (const opt of options) {
      const pos = opt.position || 'President';
      if (!grouped.has(pos)) grouped.set(pos, []);
      grouped.get(pos).push(opt);
    }

    const orderedCategories = [];
    const seen = new Set();
    for (const pos of positions || []) {
      if (grouped.has(pos)) {
        orderedCategories.push(pos);
        seen.add(pos);
      }
    }
    for (const pos of grouped.keys()) {
      if (!seen.has(pos)) orderedCategories.push(pos);
    }

    activeBallotCategories = orderedCategories;

    ballotOptionsList.innerHTML = orderedCategories
      .map((category, idx) => {
        const cands = grouped.get(category) || [];
        return `
          <div class="ballot-category-group" data-category-index="${idx}" data-category-name="${escapeHtml(category)}">
            <h4 class="ballot-category-title">
              <span>${escapeHtml(category)}</span>
              <span class="badge badge-info" style="font-size: 0.7rem;">Select 1</span>
            </h4>
            <div class="ballot-grid">
              ${cands
                .map(
                  (opt) => `
                <label class="ballot-option" data-option-id="${opt.id}" data-category-index="${idx}">
                  <input type="radio" name="ballotOption_${idx}" value="${opt.id}" />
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
                .join('')}
            </div>
          </div>
        `;
      })
      .join('');

    ballotOptionsList.querySelectorAll('.ballot-option').forEach((card) => {
      card.addEventListener('click', () => {
        const catIdx = card.getAttribute('data-category-index');
        ballotOptionsList
          .querySelectorAll(`.ballot-option[data-category-index="${catIdx}"]`)
          .forEach((c) => c.classList.remove('selected'));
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

    if (activeBallotCategories.length === 0) {
      showAlert(voteModalAlert, 'No active ballot categories are available.', 'error');
      return;
    }

    const optionIds = [];
    for (let i = 0; i < activeBallotCategories.length; i += 1) {
      const selected = castVoteForm.querySelector(`input[name="ballotOption_${i}"]:checked`);
      if (!selected) {
        showAlert(
          voteModalAlert,
          `Please select one candidate for "${activeBallotCategories[i]}". You must vote in all categories.`,
          'error'
        );
        return;
      }
      optionIds.push(Number(selected.value));
    }

    const personalCode = document.getElementById('votePersonalCode').value.trim();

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
          optionIds,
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

  function compressImageFile(file, maxDimension = 720, quality = 0.82) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          let { width, height } = img;
          if (width > maxDimension || height > maxDimension) {
            if (width > height) {
              height = Math.round((height * maxDimension) / width);
              width = maxDimension;
            } else {
              width = Math.round((width * maxDimension) / height);
              height = maxDimension;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.onerror = reject;
        img.src = e.target.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  function formatRelativeTime(dateInput) {
    if (!dateInput) return '';
    const diff = Math.floor((Date.now() - new Date(dateInput).getTime()) / 1000);
    if (diff < 60) return 'Just now';
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return formatDateTime(dateInput);
  }

  // Candidate Application Modal
  applyCandidateBtn.addEventListener('click', () => {
    if (!dashboardData?.voter) return;
    showAlert(candAppAlert, '');
    candAppForm.reset();
    appCandidateName.value = `${dashboardData.voter.firstName} ${dashboardData.voter.lastName}`;
    candAppModal.classList.add('open');
  });

  const closeCandApp = () => candAppModal.classList.remove('open');
  closeCandAppX.addEventListener('click', closeCandApp);
  cancelCandAppBtn.addEventListener('click', closeCandApp);

  candAppForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    showAlert(candAppAlert, '');

    const position = appPosition.value.trim();
    const manifesto = appManifesto.value.trim();
    const partyOrAffiliation = appParty.value.trim();

    if (!position) {
      showAlert(candAppAlert, 'Please select which position you are applying to run for.', 'error');
      return;
    }
    if (!manifesto || manifesto.length < 10) {
      showAlert(candAppAlert, 'Please describe your civic promises and manifesto (at least 10 characters).', 'error');
      return;
    }

    submitCandAppBtn.disabled = true;
    submitCandAppBtn.textContent = 'Submitting Nomination...';

    try {
      let photoBase64 = null;
      if (appPhotoFile.files && appPhotoFile.files[0]) {
        photoBase64 = await compressImageFile(appPhotoFile.files[0]);
      }

      const res = await apiRequest('/api/voter/candidate-application', {
        method: 'POST',
        body: JSON.stringify({
          position,
          manifesto,
          partyOrAffiliation,
          photoBase64,
        }),
      });

      closeCandApp();
      showAlert(dashboardAlert, res.message, 'success');
      await loadDashboard();
    } catch (err) {
      showAlert(candAppAlert, err.message || 'Failed to submit candidate nomination.', 'error');
    } finally {
      submitCandAppBtn.disabled = false;
      submitCandAppBtn.textContent = 'Submit Nomination to Election Officer';
    }
  });

  // Candidate Post Modal (Twitter-style In-App Post)
  const openPostModal = () => {
    showAlert(postModalAlert, '');
    candidatePostForm.reset();
    candidatePostModal.classList.add('open');
  };

  makePostBtn.addEventListener('click', openPostModal);
  feedMakePostBtn.addEventListener('click', openPostModal);

  const closePostModal = () => candidatePostModal.classList.remove('open');
  closePostX.addEventListener('click', closePostModal);
  cancelPostBtn.addEventListener('click', closePostModal);

  candidatePostForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    showAlert(postModalAlert, '');

    const content = postContent.value.trim();
    const personalCode = postPersonalCode.value.trim();

    if (!content || content.length < 5) {
      showAlert(postModalAlert, 'Please enter a message or promise (at least 5 characters).', 'error');
      return;
    }
    if (!/^\d{6}$/.test(personalCode)) {
      showAlert(postModalAlert, 'Please enter your valid 6-digit Personal Code to verify this post.', 'error');
      return;
    }

    submitPostBtn.disabled = true;
    submitPostBtn.textContent = 'Publishing...';

    try {
      let photoBase64 = null;
      if (postPhotoFile.files && postPhotoFile.files[0]) {
        photoBase64 = await compressImageFile(postPhotoFile.files[0]);
      }

      const res = await apiRequest('/api/voter/candidate-posts', {
        method: 'POST',
        body: JSON.stringify({
          content,
          personalCode,
          photoBase64,
        }),
      });

      closePostModal();
      showAlert(dashboardAlert, res.message, 'success');
      await loadCandidatePosts();
    } catch (err) {
      showAlert(postModalAlert, err.message || 'Failed to publish post.', 'error');
    } finally {
      submitPostBtn.disabled = false;
      submitPostBtn.textContent = 'Publish Post';
    }
  });

  async function loadCandidatePosts() {
    try {
      const res = await apiRequest('/api/voter/candidate-posts');
      const posts = res.posts || [];
      renderCandidatePosts(posts);
    } catch (err) {
      candidatePostsList.innerHTML = `<p class="field-hint" style="text-align: center; color: var(--red-700);">Failed to load candidate stream: ${escapeHtml(err.message)}</p>`;
    }
  }

  function renderCandidatePosts(posts) {
    if (!posts || posts.length === 0) {
      candidatePostsList.innerHTML =
        '<p class="field-hint" style="text-align: center; padding: 2rem;">No candidate campaign promises or posts published yet. Verified candidates can post promises here!</p>';
      return;
    }

    candidatePostsList.innerHTML = posts
      .map(
        (p) => `
      <div class="tweet-card" data-post-id="${p.id}">
        <img
          src="${escapeHtml(p.candidate.avatarUrl || '/assets/candidate-1.svg')}"
          alt="${escapeHtml(p.candidate.name)}"
          class="tweet-avatar"
        />
        <div class="tweet-body">
          <div class="tweet-header">
            <span class="tweet-author">${escapeHtml(p.candidate.name)}</span>
            <span class="tweet-badge">&#x2713; ${escapeHtml(p.candidate.position || 'Candidate')}</span>
            <span class="tweet-meta">&bull; ${escapeHtml(p.candidate.partyOrAffiliation || 'Independent')} &bull; ${escapeHtml(p.candidate.workingBranch)}</span>
            <span class="tweet-meta" style="margin-left: auto;">${formatRelativeTime(p.createdAt)}</span>
          </div>
          <div class="tweet-content">${escapeHtml(p.content)}</div>
          ${
            p.photoUrl
              ? `<div class="tweet-media"><img src="${escapeHtml(p.photoUrl)}" alt="Campaign visual attachment" /></div>`
              : ''
          }
          ${
            p.isAuthor
              ? `<div class="tweet-footer"><button type="button" class="btn btn-danger-outline btn-sm delete-post-btn" data-id="${p.id}">Delete Post</button></div>`
              : ''
          }

          <div class="tweet-comments">
            ${
              p.comments && p.comments.length > 0
                ? p.comments
                    .map(
                      (c) => `
                  <div class="tweet-comment-item">
                    <div class="tweet-comment-meta">
                      <strong style="color: var(--navy-900);">${escapeHtml(c.author.name)}</strong>
                      ${c.author.isCandidate ? '<span class="tweet-badge" style="font-size: 0.65rem;">Candidate</span>' : ''}
                      <span>&bull; ${formatRelativeTime(c.createdAt)}</span>
                      ${
                        c.isAuthor
                          ? `<button type="button" class="btn btn-danger-outline btn-sm delete-comment-btn" data-post-id="${p.id}" data-comment-id="${c.id}" style="margin-left: auto; padding: 0.1rem 0.4rem; font-size: 0.7rem;">Delete</button>`
                          : ''
                      }
                    </div>
                    <div style="color: var(--slate-800); word-break: break-word;">${escapeHtml(c.content)}</div>
                  </div>
                `
                    )
                    .join('')
                : '<div class="field-hint" style="font-size: 0.78rem;">No comments yet. Be the first to comment!</div>'
            }
            <form class="tweet-comment-form" data-post-id="${p.id}">
              <input type="text" name="commentContent" placeholder="Write a comment..." maxlength="500" required />
              <button type="submit" class="btn btn-outline btn-sm">Comment</button>
            </form>
          </div>
        </div>
      </div>
    `
      )
      .join('');

    candidatePostsList.querySelectorAll('.delete-post-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-id');
        if (!confirm('Are you sure you want to delete this campaign post?')) return;
        try {
          await apiRequest(`/api/voter/candidate-posts/${id}`, { method: 'DELETE' });
          showAlert(dashboardAlert, 'Campaign post deleted.', 'success');
          await loadCandidatePosts();
        } catch (err) {
          showAlert(dashboardAlert, err.message || 'Failed to delete post.', 'error');
        }
      });
    });

    candidatePostsList.querySelectorAll('.delete-comment-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const postId = btn.getAttribute('data-post-id');
        const commentId = btn.getAttribute('data-comment-id');
        try {
          await apiRequest(`/api/voter/candidate-posts/${postId}/comments/${commentId}`, { method: 'DELETE' });
          await loadCandidatePosts();
        } catch (err) {
          showAlert(postsAlert, err.message || 'Failed to delete comment.', 'error');
        }
      });
    });

    candidatePostsList.querySelectorAll('.tweet-comment-form').forEach((form) => {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const postId = form.getAttribute('data-post-id');
        const input = form.querySelector('input[name="commentContent"]');
        const submitBtn = form.querySelector('button[type="submit"]');
        const content = input.value.trim();
        if (!content) return;

        submitBtn.disabled = true;
        try {
          await apiRequest(`/api/voter/candidate-posts/${postId}/comments`, {
            method: 'POST',
            body: JSON.stringify({ content }),
          });
          await loadCandidatePosts();
        } catch (err) {
          showAlert(postsAlert, err.message || 'Failed to post comment.', 'error');
          submitBtn.disabled = false;
        }
      });
    });
  }

  refreshPostsBtn.addEventListener('click', loadCandidatePosts);

  // Leader Polls & Community Reactions
  function resetPollOptionInputs() {
    pollOptionsInputs.innerHTML = `
      <input type="text" class="poll-option-input" placeholder="Option 1" maxlength="150" required />
      <input type="text" class="poll-option-input" placeholder="Option 2" maxlength="150" required />
    `;
    addPollOptionBtn.disabled = false;
  }

  const openPollModal = () => {
    showAlert(pollModalAlert, '');
    conductPollForm.reset();
    resetPollOptionInputs();
    conductPollModal.classList.add('open');
  };

  conductPollBtn.addEventListener('click', openPollModal);
  feedConductPollBtn.addEventListener('click', openPollModal);
  closePollX.addEventListener('click', () => conductPollModal.classList.remove('open'));
  cancelPollBtn.addEventListener('click', () => conductPollModal.classList.remove('open'));

  addPollOptionBtn.addEventListener('click', () => {
    const count = pollOptionsInputs.querySelectorAll('.poll-option-input').length;
    if (count >= 6) return;
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'poll-option-input';
    input.placeholder = `Option ${count + 1}`;
    input.maxLength = 150;
    pollOptionsInputs.appendChild(input);
    if (count + 1 >= 6) {
      addPollOptionBtn.disabled = true;
    }
  });

  conductPollForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    showAlert(pollModalAlert, '');

    const question = pollQuestionInput.value.trim();
    const options = Array.from(pollOptionsInputs.querySelectorAll('.poll-option-input'))
      .map((el) => el.value.trim())
      .filter(Boolean);
    const personalCode = pollPersonalCode.value.trim();

    if (question.length < 5) {
      showAlert(pollModalAlert, 'Please enter a poll question (at least 5 characters).', 'error');
      return;
    }
    if (options.length < 2) {
      showAlert(pollModalAlert, 'Please provide at least 2 poll options.', 'error');
      return;
    }
    if (!/^\d{6}$/.test(personalCode)) {
      showAlert(pollModalAlert, 'Please enter your valid 6-digit Personal Code.', 'error');
      return;
    }

    submitPollBtn.disabled = true;
    submitPollBtn.textContent = 'Launching...';
    try {
      const res = await apiRequest('/api/voter/polls', {
        method: 'POST',
        body: JSON.stringify({ question, options, personalCode }),
      });
      conductPollModal.classList.remove('open');
      showAlert(dashboardAlert, res.message, 'success');
      await loadPolls();
    } catch (err) {
      showAlert(pollModalAlert, err.message || 'Failed to launch poll.', 'error');
    } finally {
      submitPollBtn.disabled = false;
      submitPollBtn.textContent = 'Launch Poll';
    }
  });

  async function loadPolls() {
    try {
      const res = await apiRequest('/api/voter/polls');
      renderPolls(res.polls || []);
    } catch (err) {
      leaderPollsList.innerHTML = `<p class="field-hint" style="text-align: center; color: var(--red-700);">Failed to load polls: ${escapeHtml(err.message)}</p>`;
    }
  }

  function renderPolls(polls) {
    if (!polls || polls.length === 0) {
      leaderPollsList.innerHTML =
        '<p class="field-hint" style="text-align: center; padding: 1.5rem;">No leader polls have been conducted yet.</p>';
      return;
    }

    leaderPollsList.innerHTML = polls
      .map(
        (poll) => `
      <div class="poll-card" data-poll-id="${poll.id}">
        <div class="tweet-header">
          <img
            src="${escapeHtml(poll.creator.avatarUrl || '/assets/candidate-1.svg')}"
            alt="${escapeHtml(poll.creator.name)}"
            class="tweet-avatar"
            style="width: 38px; height: 38px;"
          />
          <div>
            <div style="display: flex; align-items: center; gap: 0.4rem; flex-wrap: wrap;">
              <span class="tweet-author">${escapeHtml(poll.creator.name)}</span>
              <span class="tweet-badge">${escapeHtml(poll.creator.role || 'Leader')}</span>
              ${poll.isClosed ? '<span class="badge badge-neutral" style="font-size:0.7rem;">Closed</span>' : '<span class="badge badge-success" style="font-size:0.7rem;">Open</span>'}
            </div>
            <div class="tweet-meta">${formatRelativeTime(poll.createdAt)} &bull; ${poll.totalVotes} vote${poll.totalVotes === 1 ? '' : 's'}</div>
          </div>
          ${
            poll.isAuthor
              ? `<div style="margin-left: auto; display: flex; gap: 0.4rem;">
                   <button type="button" class="btn btn-outline btn-sm toggle-poll-close-btn" data-poll-id="${poll.id}">${poll.isClosed ? 'Reopen' : 'Close Poll'}</button>
                   <button type="button" class="btn btn-danger-outline btn-sm delete-poll-btn" data-poll-id="${poll.id}">Delete</button>
                 </div>`
              : ''
          }
        </div>

        <div class="poll-question">${escapeHtml(poll.question)}</div>

        <div class="poll-options-list">
          ${poll.options
            .map((opt) => {
              const isSelected = poll.userVotedOptionId === opt.id;
              return `
                <button
                  type="button"
                  class="poll-option-btn ${isSelected ? 'selected' : ''}"
                  data-poll-id="${poll.id}"
                  data-option-id="${opt.id}"
                  ${poll.isClosed ? 'disabled' : ''}
                >
                  <span class="poll-option-bar" style="width: ${opt.percentage}%;"></span>
                  <span class="poll-option-label">${isSelected ? '&#x2713; ' : ''}${escapeHtml(opt.label)}</span>
                  <span class="poll-option-stats">${opt.voteCount} (${opt.percentage}%)</span>
                </button>
              `;
            })
            .join('')}
        </div>

        <div class="poll-footer">
          <div class="poll-reactions">
            ${(poll.reactions || [])
              .map(
                (r) => `
              <button
                type="button"
                class="poll-react-btn ${r.reactedByMe ? 'active' : ''}"
                data-poll-id="${poll.id}"
                data-emoji="${escapeHtml(r.emoji)}"
              >
                <span>${r.emoji}</span>
                <span>${r.count}</span>
              </button>
            `
              )
              .join('')}
          </div>
          <span class="field-hint" style="font-size: 0.78rem;">Click an option to vote or switch vote &bull; React with emojis</span>
        </div>
      </div>
    `
      )
      .join('');

    leaderPollsList.querySelectorAll('.poll-option-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const pollId = btn.getAttribute('data-poll-id');
        const optionId = Number(btn.getAttribute('data-option-id'));
        showAlert(pollsAlert, '');
        try {
          await apiRequest(`/api/voter/polls/${pollId}/vote`, {
            method: 'POST',
            body: JSON.stringify({ optionId }),
          });
          await loadPolls();
        } catch (err) {
          showAlert(pollsAlert, err.message || 'Unable to vote on poll.', 'error');
        }
      });
    });

    leaderPollsList.querySelectorAll('.poll-react-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const pollId = btn.getAttribute('data-poll-id');
        const emoji = btn.getAttribute('data-emoji');
        showAlert(pollsAlert, '');
        try {
          await apiRequest(`/api/voter/polls/${pollId}/react`, {
            method: 'POST',
            body: JSON.stringify({ emoji }),
          });
          await loadPolls();
        } catch (err) {
          showAlert(pollsAlert, err.message || 'Unable to react to poll.', 'error');
        }
      });
    });

    leaderPollsList.querySelectorAll('.toggle-poll-close-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const pollId = btn.getAttribute('data-poll-id');
        try {
          await apiRequest(`/api/voter/polls/${pollId}/close`, { method: 'PATCH' });
          await loadPolls();
        } catch (err) {
          showAlert(pollsAlert, err.message || 'Unable to update poll.', 'error');
        }
      });
    });

    leaderPollsList.querySelectorAll('.delete-poll-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const pollId = btn.getAttribute('data-poll-id');
        if (!window.confirm('Delete this poll?')) return;
        try {
          await apiRequest(`/api/voter/polls/${pollId}`, { method: 'DELETE' });
          await loadPolls();
        } catch (err) {
          showAlert(pollsAlert, err.message || 'Unable to delete poll.', 'error');
        }
      });
    });
  }

  refreshPollsBtn.addEventListener('click', loadPolls);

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
