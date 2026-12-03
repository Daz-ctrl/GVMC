document.addEventListener('DOMContentLoaded', () => {
  const { apiRequest, ensureCsrfToken, escapeHtml, formatDateTime, showAlert, wirePasswordToggles } =
    window.GVMC;

  wirePasswordToggles();
  ensureCsrfToken().catch(() => {});

  const loginView = document.getElementById('admin-login-view');
  const dashboardView = document.getElementById('admin-dashboard-view');
  const adminUserPill = document.getElementById('admin-user-pill');
  const adminLogoutBtn = document.getElementById('admin-logout-btn');
  const backToVoterLink = document.getElementById('back-to-voter-link');

  const adminLoginForm = document.getElementById('admin-login-form');
  const adminLoginAlert = document.getElementById('admin-login-alert');
  const adminLoginBtn = document.getElementById('admin-login-btn');
  const adminDashAlert = document.getElementById('admin-dash-alert');

  // Table & filter elements
  const searchInput = document.getElementById('filter-search');
  const branchSelect = document.getElementById('filter-branch');
  const statusSelect = document.getElementById('filter-status');
  const limitSelect = document.getElementById('filter-limit');
  const tableBody = document.getElementById('users-table-body');
  const paginationInfo = document.getElementById('pagination-info');
  const pageIndicator = document.getElementById('page-indicator');
  const prevPageBtn = document.getElementById('prev-page-btn');
  const nextPageBtn = document.getElementById('next-page-btn');

  // Detail modal
  const detailModal = document.getElementById('user-detail-modal');
  const detailFields = document.getElementById('detail-fields');
  const detailAlert = document.getElementById('detail-alert');
  const detailStatusSelect = document.getElementById('detail-status-select');
  const saveStatusBtn = document.getElementById('save-status-btn');
  const deleteUserDetailBtn = document.getElementById('delete-user-detail-btn');
  const closeDetailX = document.getElementById('close-detail-x');

  // Candidate Nominations (EO) elements
  const filterCandAppsStatus = document.getElementById('filter-cand-apps-status');
  const candAppsList = document.getElementById('cand-apps-list');
  const refreshCandAppsBtn = document.getElementById('refresh-cand-apps-btn');
  const candAppsAlert = document.getElementById('cand-apps-alert');

  // Export modal
  const exportModal = document.getElementById('export-confirm-modal');
  const exportModalTitle = document.getElementById('export-modal-title');
  const exportCsvBtn = document.getElementById('export-csv-btn');
  const exportExcelBtn = document.getElementById('export-excel-btn');
  const cancelExportBtn = document.getElementById('cancel-export-btn');
  const confirmExportBtn = document.getElementById('confirm-export-btn');
  const exportScopeSummary = document.getElementById('export-scope-summary');

  const state = {
    page: 1,
    limit: 10,
    totalCount: 0,
    totalPages: 1,
    sortBy: 'createdAt',
    sortDir: 'desc',
    search: '',
    branch: 'ALL',
    status: 'ALL',
    selectedUserId: null,
    exportFormat: 'xlsx',
  };

  function faceBadge(status) {
    if (status === 'PASSED') return '<span class="badge badge-success">Passed</span>';
    if (status === 'FAILED') return '<span class="badge badge-danger">Failed</span>';
    return '<span class="badge badge-neutral">Not Submitted</span>';
  }

  function statusBadge(status) {
    if (status === 'VERIFIED') return '<span class="badge badge-success">Verified</span>';
    if (status === 'REJECTED') return '<span class="badge badge-danger">Rejected</span>';
    return '<span class="badge badge-warning">Pending Verification</span>';
  }

  async function checkSession() {
    try {
      const { admin } = await apiRequest('/api/admin/session');
      enterDashboard(admin);
    } catch {
      loginView.classList.remove('hidden');
      dashboardView.classList.add('hidden');
      adminUserPill.classList.add('hidden');
      adminLogoutBtn.classList.add('hidden');
      backToVoterLink.classList.remove('hidden');
    }
  }

  function enterDashboard(admin) {
    loginView.classList.add('hidden');
    dashboardView.classList.remove('hidden');
    adminUserPill.textContent =
      admin.role === 'ELECTION_OFFICER'
        ? `Election Officer (${admin.username})`
        : `${admin.fullName} (${admin.username})`;
    adminUserPill.classList.remove('hidden');
    adminLogoutBtn.classList.remove('hidden');
    backToVoterLink.classList.add('hidden');
    loadAllAdminData();
  }

  async function loadAllAdminData() {
    await Promise.all([
      loadStats(),
      loadUsers(),
      loadCandidates(),
      loadCandidateApplications(),
      loadAdminPolls(),
      loadAuditLogs(),
    ]);
  }

  async function loadStats() {
    try {
      const { stats, branches } = await apiRequest('/api/admin/stats');

      document.getElementById('stat-total-users').textContent = stats.totalRegisteredUsers;
      document.getElementById('stat-verified-count').textContent = `${stats.totalVerified} Verified`;
      document.getElementById('stat-total-votes').textContent = stats.totalMockVotes;
      document.getElementById('stat-active-election').textContent = stats.activeElection
        ? stats.activeElection.title
        : 'No Active Poll';
      document.getElementById('stat-pending-users').textContent = stats.totalPendingVerification;
      document.getElementById('stat-rejected-count').textContent = `${stats.totalRejected} Rejected`;

      const f = stats.faceQualityBreakdown;
      document.getElementById('stat-face-passed').textContent = `${f.PASSED} Face Passed`;
      document.getElementById('stat-face-summary').textContent =
        `${f.FAILED} Failed • ${f.NOT_SUBMITTED} Not Submitted`;

      // Populate branch filter options once
      if (branchSelect.options.length <= 1 && Array.isArray(branches)) {
        branches.forEach((b) => {
          const opt = document.createElement('option');
          opt.value = b;
          opt.textContent = b;
          branchSelect.appendChild(opt);
        });
      }

      const branchListEl = document.getElementById('branch-stats-list');
      if (!stats.branchDistribution || stats.branchDistribution.length === 0) {
        branchListEl.innerHTML = '<p class="field-hint">No branch registrations yet.</p>';
      } else {
        const maxCount = Math.max(...stats.branchDistribution.map((x) => x.count), 1);
        branchListEl.innerHTML = stats.branchDistribution
          .map((item) => {
            const pct = Math.round((item.count / maxCount) * 100);
            return `
              <div style="margin-bottom: 0.7rem;">
                <div style="display:flex; justify-content:space-between; font-size:0.84rem; margin-bottom:0.2rem;">
                  <span>${escapeHtml(item.branch)}</span>
                  <strong>${item.count}</strong>
                </div>
                <div style="height: 8px; background: var(--slate-100); border-radius: 999px; overflow: hidden;">
                  <div style="width: ${pct}%; height: 100%; background: var(--navy-800); border-radius: 999px;"></div>
                </div>
              </div>
            `;
          })
          .join('');
      }
    } catch (err) {
      showAlert(adminDashAlert, err.message || 'Failed to load statistics.', 'error');
    }
  }

  function buildQueryParams() {
    const params = new URLSearchParams();
    params.set('page', String(state.page));
    params.set('limit', String(state.limit));
    params.set('sortBy', state.sortBy);
    params.set('sortDir', state.sortDir);
    if (state.search.trim()) params.set('search', state.search.trim());
    if (state.branch !== 'ALL') params.set('branch', state.branch);
    if (state.status !== 'ALL') params.set('status', state.status);
    return params;
  }

  async function loadUsers() {
    try {
      const params = buildQueryParams();
      const data = await apiRequest(`/api/admin/users?${params.toString()}`);

      state.totalCount = data.pagination.totalCount;
      state.totalPages = data.pagination.totalPages;
      state.page = data.pagination.page;

      if (data.users.length === 0) {
        tableBody.innerHTML =
          '<tr><td colspan="13" style="text-align:center; padding:1.75rem; color:var(--slate-500);">No matching accounts found.</td></tr>';
      } else {
        tableBody.innerHTML = data.users
          .map(
            (u) => `
          <tr>
            <td><strong>#${u.id}</strong></td>
            <td>${escapeHtml(u.firstName)}</td>
            <td>${escapeHtml(u.lastName)}</td>
            <td>${escapeHtml(u.email)}</td>
            <td>${escapeHtml(u.phoneNumber)}</td>
            <td><code>${escapeHtml(u.cmfsCodeMasked)}</code></td>
            <td>${escapeHtml(u.officeCode || '—')}</td>
            <td>${escapeHtml(u.designation || '—')}</td>
            <td>${escapeHtml(u.workingBranch)}</td>
            <td>${faceBadge(u.faceQualityStatus)}</td>
            <td>${escapeHtml(formatDateTime(u.createdAt))}</td>
            <td>${statusBadge(u.registrationStatus)}</td>
            <td>
              <div style="display: flex; gap: 0.35rem; align-items: center;">
                <button type="button" class="btn btn-outline btn-sm view-user-btn" data-user-id="${u.id}">View</button>
                <button type="button" class="btn btn-danger-outline btn-sm delete-user-btn" data-user-id="${u.id}" data-user-name="${escapeHtml(u.firstName + ' ' + u.lastName)}">Delete</button>
              </div>
            </td>
          </tr>
        `
          )
          .join('');
      }

      const start = state.totalCount === 0 ? 0 : (state.page - 1) * state.limit + 1;
      const end = Math.min(state.totalCount, state.page * state.limit);
      paginationInfo.textContent = `Showing ${start}–${end} of ${state.totalCount} records`;
      pageIndicator.textContent = `Page ${state.page} of ${state.totalPages}`;
      prevPageBtn.disabled = state.page <= 1;
      nextPageBtn.disabled = state.page >= state.totalPages;

      updateSortIndicators();
    } catch (err) {
      if (err.status === 401 || err.status === 403) {
        checkSession();
        return;
      }
      showAlert(adminDashAlert, err.message || 'Failed to load registered accounts.', 'error');
    }
  }

  function updateSortIndicators() {
    document.querySelectorAll('thead th.sortable').forEach((th) => {
      const col = th.getAttribute('data-sort');
      const ind = th.querySelector('.sort-ind');
      if (!ind) return;
      ind.textContent = col === state.sortBy ? (state.sortDir === 'asc' ? '▲' : '▼') : '';
    });
  }

  async function loadAuditLogs() {
    const container = document.getElementById('audit-logs-list');
    try {
      const { logs } = await apiRequest('/api/admin/audit-logs');
      if (!logs || logs.length === 0) {
        container.innerHTML = '<p class="field-hint">No audit logs recorded yet.</p>';
        return;
      }
      container.innerHTML = logs
        .map(
          (log) => `
        <div style="padding: 0.55rem 0; border-bottom: 1px solid var(--slate-200); font-size: 0.82rem;">
          <div style="display:flex; justify-content:space-between; gap:0.5rem;">
            <strong>${escapeHtml(log.action)}</strong>
            <span style="color:var(--slate-500);">${escapeHtml(formatDateTime(log.createdAt))}</span>
          </div>
          <div style="color:var(--slate-600);">
            By: ${escapeHtml(log.adminUsername)}
            ${log.targetType ? ` &bull; ${escapeHtml(log.targetType)} ${log.targetId ? `#${escapeHtml(log.targetId)}` : ''}` : ''}
          </div>
        </div>
      `
        )
        .join('');
    } catch {
      container.innerHTML = '<p class="field-hint">Unable to load audit logs.</p>';
    }
  }

  let currentDetailUserName = '';

  async function openUserDetail(userId) {
    state.selectedUserId = userId;
    showAlert(detailAlert, '');
    try {
      const { user } = await apiRequest(`/api/admin/users/${userId}`);
      currentDetailUserName = `${user.firstName} ${user.lastName}`;
      detailStatusSelect.value = user.registrationStatus;

      const meta = user.faceQualityMeta || null;
      const metaSummary = meta
        ? `Brightness: ${meta.brightness}, Sharpness: ${meta.sharpness}, Centered: ${meta.centered ? 'Yes' : 'No'}`
        : 'No quality telemetry recorded';

      const photoBlock = user.faceImageUrl
        ? `<dt>Verification Photo</dt>
           <dd>
             <img src="${escapeHtml(user.faceImageUrl)}" alt="Captured registration verification photo" style="max-width:220px; width:100%; border-radius:8px; border:1px solid var(--slate-200); margin-top:4px; display:block;" />
             <div class="field-hint" style="margin-top:4px;">
               Private signed preview (expires in 2 mins) &bull;
               <a href="${escapeHtml(user.faceImageUrl)}" target="_blank" rel="noopener noreferrer">Open full photo</a>
             </div>
           </dd>`
        : `<dt>Verification Photo</dt><dd><span class="field-hint">No photo stored for this record</span></dd>`;

      detailFields.innerHTML = `
        <dt>Account ID</dt><dd>#${user.id}</dd>
        <dt>Full Name</dt><dd>${escapeHtml(user.firstName)} ${escapeHtml(user.lastName)}</dd>
        <dt>Gmail Address</dt><dd>${escapeHtml(user.email)}</dd>
        <dt>Phone Number</dt><dd>${escapeHtml(user.phoneNumber)}</dd>
        <dt>CMFS Code</dt><dd><code>${escapeHtml(user.cmfsCodeMasked)}</code></dd>
        <dt>Office Code</dt><dd>${escapeHtml(user.officeCode || '—')}</dd>
        <dt>Designation</dt><dd>${escapeHtml(user.designation || '—')}</dd>
        <dt>Office Location</dt><dd>${escapeHtml(user.officeLocation || user.workingBranch)}</dd>
        <dt>Face Verification</dt><dd>${faceBadge(user.faceQualityStatus)} <span class="field-hint">(${escapeHtml(metaSummary)})</span></dd>
        ${photoBlock}
        <dt>Registration Date</dt><dd>${escapeHtml(formatDateTime(user.createdAt))}</dd>
        <dt>Last Login</dt><dd>${user.lastLoginAt ? escapeHtml(formatDateTime(user.lastLoginAt)) : 'Never logged in'}</dd>
        <dt>Mock Vote Cast</dt><dd>${user.hasCastMockVote ? 'Yes (Ballot choice hidden)' : 'Not yet'}</dd>
      `;

      detailModal.classList.add('open');
      loadAuditLogs();
    } catch (err) {
      showAlert(adminDashAlert, err.message || 'Could not load account details.', 'error');
    }
  }

  adminLoginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    showAlert(adminLoginAlert, '');

    const username = document.getElementById('adminUsername').value.trim();
    const password = document.getElementById('adminPassword').value;

    if (!username || !password) {
      showAlert(adminLoginAlert, 'Please enter both administrator username and password.', 'error');
      return;
    }

    adminLoginBtn.disabled = true;
    adminLoginBtn.textContent = 'Signing in...';

    try {
      const data = await apiRequest('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });
      adminLoginForm.reset();
      enterDashboard(data.admin);
    } catch (err) {
      showAlert(adminLoginAlert, err.message || 'Administrator sign in failed.', 'error');
    } finally {
      adminLoginBtn.disabled = false;
      adminLoginBtn.textContent = 'Sign In as Administrator';
    }
  });

  adminLogoutBtn.addEventListener('click', async () => {
    try {
      await apiRequest('/api/admin/logout', { method: 'POST' });
    } catch {
      // Ignore network errors on logout
    }
    checkSession();
  });

  let searchTimer = null;
  searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.search = searchInput.value;
      state.page = 1;
      loadUsers();
    }, 250);
  });

  branchSelect.addEventListener('change', () => {
    state.branch = branchSelect.value;
    state.page = 1;
    loadUsers();
  });

  statusSelect.addEventListener('change', () => {
    state.status = statusSelect.value;
    state.page = 1;
    loadUsers();
  });

  limitSelect.addEventListener('change', () => {
    state.limit = Number(limitSelect.value) || 10;
    state.page = 1;
    loadUsers();
  });

  document.querySelectorAll('thead th.sortable').forEach((th) => {
    th.addEventListener('click', () => {
      const col = th.getAttribute('data-sort');
      if (state.sortBy === col) {
        state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
      } else {
        state.sortBy = col;
        state.sortDir = 'asc';
      }
      state.page = 1;
      loadUsers();
    });
  });

  prevPageBtn.addEventListener('click', () => {
    if (state.page > 1) {
      state.page -= 1;
      loadUsers();
    }
  });

  nextPageBtn.addEventListener('click', () => {
    if (state.page < state.totalPages) {
      state.page += 1;
      loadUsers();
    }
  });

  async function deleteUser(userId, userName) {
    if (!userId) return;
    const displayName = userName || `#${userId}`;
    if (
      !window.confirm(
        `Are you sure you want to permanently delete voter "${displayName}" (ID: #${userId})?\n\nThis will remove their account registration, face image, candidate status, and any cast mock votes.`
      )
    ) {
      return;
    }

    try {
      const res = await apiRequest(`/api/admin/users/${userId}`, {
        method: 'DELETE',
      });
      detailModal.classList.remove('open');
      showAlert(adminDashAlert, res.message, 'success');
      await loadAllAdminData();
    } catch (err) {
      showAlert(adminDashAlert, err.message || 'Failed to delete voter account.', 'error');
    }
  }

  tableBody.addEventListener('click', (e) => {
    const viewBtn = e.target.closest('.view-user-btn');
    if (viewBtn) {
      openUserDetail(Number(viewBtn.getAttribute('data-user-id')));
      return;
    }
    const delBtn = e.target.closest('.delete-user-btn');
    if (delBtn) {
      deleteUser(
        Number(delBtn.getAttribute('data-user-id')),
        delBtn.getAttribute('data-user-name')
      );
    }
  });

  deleteUserDetailBtn.addEventListener('click', () => {
    deleteUser(state.selectedUserId, currentDetailUserName);
  });

  closeDetailX.addEventListener('click', () => detailModal.classList.remove('open'));

  saveStatusBtn.addEventListener('click', async () => {
    if (!state.selectedUserId) return;
    saveStatusBtn.disabled = true;
    showAlert(detailAlert, '');
    try {
      const res = await apiRequest(`/api/admin/users/${state.selectedUserId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ registrationStatus: detailStatusSelect.value }),
      });
      showAlert(detailAlert, res.message, 'success');
      await loadAllAdminData();
    } catch (err) {
      showAlert(detailAlert, err.message || 'Failed to update status.', 'error');
    } finally {
      saveStatusBtn.disabled = false;
    }
  });

  // Candidate Nominations (Election Officer Review)
  async function loadCandidateApplications() {
    try {
      const status = filterCandAppsStatus.value;
      const { applications } = await apiRequest(
        `/api/admin/candidate-applications?status=${encodeURIComponent(status)}`
      );
      renderCandidateApplications(applications || []);
    } catch (err) {
      candAppsList.innerHTML = `<p class="field-hint" style="color:var(--red-700);">Failed to load candidate applications: ${escapeHtml(err.message)}</p>`;
    }
  }

  function renderCandidateApplications(apps) {
    if (!apps || apps.length === 0) {
      candAppsList.innerHTML =
        '<p class="field-hint" style="padding:1.25rem 0;">No candidate nominations match the selected filter.</p>';
      return;
    }

    candAppsList.innerHTML = apps
      .map((app) => {
        const u = app.user;
        const appStatusBadge =
          app.status === 'APPROVED'
            ? '<span class="badge badge-success">Approved Candidate</span>'
            : app.status === 'REJECTED'
            ? '<span class="badge badge-danger">Declined Nomination</span>'
            : '<span class="badge badge-warning">Pending EO Review</span>';

        const actionButtons =
          app.status === 'PENDING'
            ? `
              <div style="display:flex; gap:0.5rem; margin-top:0.75rem;">
                <button type="button" class="btn btn-accent btn-sm approve-app-btn" data-id="${app.id}" data-name="${escapeHtml(u.firstName + ' ' + u.lastName)}">
                  Approve (Yes)
                </button>
                <button type="button" class="btn btn-danger-outline btn-sm reject-app-btn" data-id="${app.id}" data-name="${escapeHtml(u.firstName + ' ' + u.lastName)}">
                  Decline (No)
                </button>
              </div>
            `
            : `<div style="font-size:0.8rem; color:var(--slate-500); margin-top:0.5rem;">
                Reviewed: ${app.reviewedAt ? escapeHtml(formatDateTime(app.reviewedAt)) : '—'}
                ${app.reviewNotes ? ` &bull; <em>"${escapeHtml(app.reviewNotes)}"</em>` : ''}
              </div>`;

        return `
          <div class="eo-app-card" data-app-id="${app.id}">
            <div class="eo-app-header">
              <div style="display:flex; gap:0.85rem; align-items:center;">
                <img src="${escapeHtml(app.photoUrl || '/assets/candidate-1.svg')}" alt="${escapeHtml(u.firstName + ' ' + u.lastName)}" class="candidate-avatar" style="width:52px; height:52px;" />
                <div>
                  <div style="font-weight:700; font-size:1.02rem; color:var(--navy-900);">
                    ${escapeHtml(u.firstName)} ${escapeHtml(u.lastName)}
                    <span style="font-size:0.85rem; font-weight:normal; color:var(--slate-600);">&bull; Voter #${u.id}</span>
                  </div>
                  <div style="font-size:0.82rem; color:var(--slate-600);">
                    ${escapeHtml(u.email)} &bull; ${escapeHtml(u.phoneNumber)} &bull; ${escapeHtml(u.workingBranch)}
                    ${u.designation ? ` &bull; ${escapeHtml(u.designation)}` : ''}
                  </div>
                  <div style="font-size:0.82rem; font-weight:600; color:var(--navy-800); margin-top:0.15rem;">
                    Position: <span class="badge badge-info" style="font-size:0.74rem;">${escapeHtml(app.position || 'President')}</span>
                    &bull; Affiliation: ${escapeHtml(app.partyOrAffiliation || 'Independent')}
                  </div>
                </div>
              </div>
              <div>
                ${appStatusBadge}
              </div>
            </div>

            <div class="eo-app-manifesto">
              <strong style="color:var(--navy-900); font-size:0.82rem; display:block; margin-bottom:0.3rem;">CAMPAIGN PROMISES &amp; MANIFESTO:</strong>
              ${escapeHtml(app.manifesto)}
            </div>

            ${actionButtons}
          </div>
        `;
      })
      .join('');
  }

  candAppsList.addEventListener('click', async (e) => {
    const approveBtn = e.target.closest('.approve-app-btn');
    if (approveBtn) {
      const id = approveBtn.getAttribute('data-id');
      const name = approveBtn.getAttribute('data-name');
      if (
        !window.confirm(
          `Approve candidate nomination for "${name}"?\n\nThey will be added to the mock ballot as an official candidate and granted campaign posting privileges.`
        )
      ) {
        return;
      }
      approveBtn.disabled = true;
      showAlert(candAppsAlert, '');
      try {
        const res = await apiRequest(`/api/admin/candidate-applications/${id}/approve`, {
          method: 'POST',
        });
        showAlert(candAppsAlert, res.message, 'success');
        await Promise.all([loadCandidateApplications(), loadCandidates(), loadAuditLogs()]);
      } catch (err) {
        showAlert(candAppsAlert, err.message || 'Failed to approve candidate nomination.', 'error');
        approveBtn.disabled = false;
      }
      return;
    }

    const rejectBtn = e.target.closest('.reject-app-btn');
    if (rejectBtn) {
      const id = rejectBtn.getAttribute('data-id');
      const name = rejectBtn.getAttribute('data-name');
      if (
        !window.confirm(
          `Decline candidate nomination for "${name}"?\n\nThey will remain an active voter only.`
        )
      ) {
        return;
      }
      rejectBtn.disabled = true;
      showAlert(candAppsAlert, '');
      try {
        const res = await apiRequest(`/api/admin/candidate-applications/${id}/reject`, {
          method: 'POST',
        });
        showAlert(candAppsAlert, res.message, 'success');
        await Promise.all([loadCandidateApplications(), loadCandidates(), loadAuditLogs()]);
      } catch (err) {
        showAlert(candAppsAlert, err.message || 'Failed to decline candidate nomination.', 'error');
        rejectBtn.disabled = false;
      }
    }
  });

  filterCandAppsStatus.addEventListener('change', loadCandidateApplications);
  refreshCandAppsBtn.addEventListener('click', loadCandidateApplications);

  document.getElementById('refresh-table-btn').addEventListener('click', loadAllAdminData);
  document.getElementById('refresh-audit-btn').addEventListener('click', loadAuditLogs);

  // Export confirmation workflow (.xlsx & .csv)
  function openExportModal(format) {
    state.exportFormat = format;
    const isCsv = format === 'csv';
    exportModalTitle.textContent = isCsv ? 'Confirm CSV Export (.csv)' : 'Confirm Excel Export (.xlsx)';
    confirmExportBtn.textContent = isCsv ? 'Confirm & Download .csv' : 'Confirm & Download .xlsx';
    exportScopeSummary.textContent = `Records matching current view: ${state.totalCount} account(s) (Office Location: ${state.branch}, Status: ${state.status}).`;
    exportModal.classList.add('open');
  }

  exportExcelBtn.addEventListener('click', () => openExportModal('xlsx'));
  exportCsvBtn.addEventListener('click', () => openExportModal('csv'));

  cancelExportBtn.addEventListener('click', () => exportModal.classList.remove('open'));

  confirmExportBtn.addEventListener('click', async () => {
    const isCsv = state.exportFormat === 'csv';
    confirmExportBtn.disabled = true;
    confirmExportBtn.textContent = isCsv ? 'Generating .csv...' : 'Generating .xlsx...';
    try {
      const params = buildQueryParams();
      params.delete('page');
      params.delete('limit');
      const endpoint = isCsv ? '/api/admin/users/export-csv' : '/api/admin/users/export';
      const res = await fetch(`${endpoint}?${params.toString()}`, {
        method: 'GET',
        credentials: 'same-origin',
      });
      if (!res.ok) {
        throw new Error(isCsv ? 'Failed to export CSV file.' : 'Failed to export Excel workbook.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const ext = isCsv ? 'csv' : 'xlsx';
      a.download = `gvmc-demo-registrations-${new Date().toISOString().slice(0, 10)}.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      exportModal.classList.remove('open');
      loadAuditLogs();
    } catch (err) {
      showAlert(adminDashAlert, err.message || 'Export failed.', 'error');
      exportModal.classList.remove('open');
    } finally {
      confirmExportBtn.disabled = false;
      confirmExportBtn.textContent = isCsv ? 'Confirm & Download .csv' : 'Confirm & Download .xlsx';
    }
  });

  // Mock Ballot Candidates Management
  const candidatesListEl = document.getElementById('candidates-list');
  const candidatesAlertEl = document.getElementById('candidates-alert');
  const addCandidateForm = document.getElementById('add-candidate-form');
  const addCandidateBtn = document.getElementById('add-candidate-btn');
  const refreshCandidatesBtn = document.getElementById('refresh-candidates-btn');

  async function loadCandidates() {
    try {
      const data = await apiRequest('/api/admin/candidates');
      const subtitle = document.getElementById('candidates-election-subtitle');
      if (data.election && subtitle) {
        subtitle.textContent = `Ballot: ${data.election.title}`;
      }
      if (!data.candidates || data.candidates.length === 0) {
        candidatesListEl.innerHTML =
          '<p class="field-hint">No candidates on the mock ballot yet. Add a candidate on the right.</p>';
        return;
      }

      candidatesListEl.innerHTML = data.candidates
        .map(
          (c) => `
        <div class="candidate-admin-item">
          <div style="display:flex; align-items:center; gap:0.85rem; min-width:0;">
            <img src="${escapeHtml(c.photoUrl)}" alt="${escapeHtml(c.name)}" class="candidate-avatar" />
            <div style="min-width:0;">
              <div style="display:flex; align-items:center; gap:0.45rem; flex-wrap:wrap;">
                <span style="font-weight:700; color:var(--navy-900);">${escapeHtml(c.name)}</span>
                <span class="badge badge-info" style="font-size:0.7rem;">${escapeHtml(c.position || 'President')}</span>
              </div>
              <div style="font-size:0.82rem; color:var(--slate-600);">${escapeHtml(c.description)}</div>
              <div style="font-size:0.78rem; color:var(--green-700); font-weight:600; margin-top:0.2rem;">
                Mock Votes: ${c.voteCount}
              </div>
            </div>
          </div>
          <button
            type="button"
            class="btn btn-danger-outline btn-sm remove-candidate-btn"
            data-candidate-id="${c.id}"
            data-candidate-name="${escapeHtml(c.name)}"
          >
            Remove
          </button>
        </div>
      `
        )
        .join('');
    } catch (err) {
      showAlert(candidatesAlertEl, err.message || 'Unable to load candidates.', 'error');
    }
  }

  function compressImageFileToJpeg(file, maxWidth = 320, quality = 0.75) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const scale = img.width > maxWidth ? maxWidth / img.width : 1;
          const w = Math.round(img.width * scale);
          const h = Math.round(img.height * scale);
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          canvas.getContext('2d').drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.onerror = () => reject(new Error('Invalid image file selected.'));
        img.src = reader.result;
      };
      reader.onerror = () => reject(new Error('Failed to read selected image file.'));
      reader.readAsDataURL(file);
    });
  }

  addCandidateForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    showAlert(candidatesAlertEl, '');

    const position = document.getElementById('candidatePosition').value;
    const name = document.getElementById('candidateName').value.trim();
    const description = document.getElementById('candidateRole').value.trim();
    const fileInput = document.getElementById('candidatePhotoFile');
    const file = fileInput.files && fileInput.files[0];

    if (name.length < 2) {
      showAlert(candidatesAlertEl, 'Please enter a candidate name (at least 2 characters).', 'error');
      return;
    }

    addCandidateBtn.disabled = true;
    addCandidateBtn.textContent = 'Adding...';

    try {
      let photoBase64 = '';
      if (file) {
        photoBase64 = await compressImageFileToJpeg(file);
      }

      const res = await apiRequest('/api/admin/candidates', {
        method: 'POST',
        body: JSON.stringify({
          position,
          name,
          description: description || 'Mock Election Candidate',
          photoBase64: photoBase64 || undefined,
        }),
      });

      addCandidateForm.reset();
      showAlert(candidatesAlertEl, res.message, 'success');
      await Promise.all([loadCandidates(), loadAuditLogs()]);
    } catch (err) {
      showAlert(candidatesAlertEl, err.message || 'Failed to add candidate.', 'error');
    } finally {
      addCandidateBtn.disabled = false;
      addCandidateBtn.textContent = 'Add Candidate';
    }
  });

  candidatesListEl.addEventListener('click', async (e) => {
    const btn = e.target.closest('.remove-candidate-btn');
    if (!btn) return;
    const candidateId = btn.getAttribute('data-candidate-id');
    const candidateName = btn.getAttribute('data-candidate-name');
    if (!window.confirm(`Remove "${candidateName}" from the mock ballot?`)) {
      return;
    }

    btn.disabled = true;
    showAlert(candidatesAlertEl, '');
    try {
      const res = await apiRequest(`/api/admin/candidates/${candidateId}`, {
        method: 'DELETE',
      });
      showAlert(candidatesAlertEl, res.message, 'success');
      await Promise.all([loadCandidates(), loadAuditLogs()]);
    } catch (err) {
      showAlert(candidatesAlertEl, err.message || 'Failed to remove candidate.', 'error');
      btn.disabled = false;
    }
  });

  refreshCandidatesBtn.addEventListener('click', loadCandidates);

  // Leader & Official Polls Management
  const adminPollsListEl = document.getElementById('admin-polls-list');
  const adminPollsAlertEl = document.getElementById('admin-polls-alert');
  const adminCreatePollForm = document.getElementById('admin-create-poll-form');
  const adminCreatePollBtn = document.getElementById('admin-create-poll-btn');
  const refreshAdminPollsBtn = document.getElementById('refresh-admin-polls-btn');

  async function loadAdminPolls() {
    try {
      const data = await apiRequest('/api/admin/polls');
      const polls = data.polls || [];
      if (polls.length === 0) {
        adminPollsListEl.innerHTML =
          '<p class="field-hint">No polls have been launched yet. Use the form on the right to conduct a poll.</p>';
        return;
      }

      adminPollsListEl.innerHTML = polls
        .map(
          (poll) => `
        <div class="poll-card" style="margin-bottom: 0.85rem;">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:0.5rem;">
            <div>
              <div style="font-size:0.8rem; color:var(--slate-600);">
                <strong>${escapeHtml(poll.creator.name)}</strong> (${escapeHtml(poll.creator.role)}) &bull; ${poll.totalVotes} vote(s)
                ${poll.isClosed ? '<span class="badge badge-neutral" style="margin-left:0.35rem;">Closed</span>' : '<span class="badge badge-success" style="margin-left:0.35rem;">Open</span>'}
              </div>
              <div class="poll-question" style="margin:0.35rem 0 0.6rem;">${escapeHtml(poll.question)}</div>
            </div>
            <div style="display:flex; gap:0.35rem;">
              <button type="button" class="btn btn-outline btn-sm admin-toggle-poll-btn" data-id="${poll.id}">${poll.isClosed ? 'Reopen' : 'Close'}</button>
              <button type="button" class="btn btn-danger-outline btn-sm admin-delete-poll-btn" data-id="${poll.id}">Delete</button>
            </div>
          </div>
          <div class="poll-options-list">
            ${poll.options
              .map(
                (o) => `
              <div class="poll-option-btn" style="cursor:default;">
                <span class="poll-option-bar" style="width:${o.percentage}%;"></span>
                <span class="poll-option-label">${escapeHtml(o.label)}</span>
                <span class="poll-option-stats">${o.voteCount} (${o.percentage}%)</span>
              </div>
            `
              )
              .join('')}
          </div>
          <div style="margin-top:0.55rem; font-size:0.82rem; color:var(--slate-600);">
            Reactions: ${(poll.reactions || []).map((r) => `${r.emoji} ${r.count}`).join(' &bull; ')}
          </div>
        </div>
      `
        )
        .join('');
    } catch (err) {
      showAlert(adminPollsAlertEl, err.message || 'Unable to load polls.', 'error');
    }
  }

  adminCreatePollForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    showAlert(adminPollsAlertEl, '');

    const question = document.getElementById('adminPollQuestion').value.trim();
    const options = document
      .getElementById('adminPollOptions')
      .value.split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    if (question.length < 5) {
      showAlert(adminPollsAlertEl, 'Poll question must be at least 5 characters.', 'error');
      return;
    }
    if (options.length < 2 || options.length > 6) {
      showAlert(adminPollsAlertEl, 'Please enter between 2 and 6 poll options (one per line).', 'error');
      return;
    }

    adminCreatePollBtn.disabled = true;
    adminCreatePollBtn.textContent = 'Launching...';
    try {
      const res = await apiRequest('/api/admin/polls', {
        method: 'POST',
        body: JSON.stringify({ question, options }),
      });
      adminCreatePollForm.reset();
      showAlert(adminPollsAlertEl, res.message, 'success');
      await Promise.all([loadAdminPolls(), loadAuditLogs()]);
    } catch (err) {
      showAlert(adminPollsAlertEl, err.message || 'Failed to launch poll.', 'error');
    } finally {
      adminCreatePollBtn.disabled = false;
      adminCreatePollBtn.textContent = 'Launch Poll';
    }
  });

  adminPollsListEl.addEventListener('click', async (e) => {
    const toggleBtn = e.target.closest('.admin-toggle-poll-btn');
    if (toggleBtn) {
      const id = toggleBtn.getAttribute('data-id');
      toggleBtn.disabled = true;
      try {
        const res = await apiRequest(`/api/admin/polls/${id}/close`, { method: 'PATCH' });
        showAlert(adminPollsAlertEl, res.message, 'success');
        await Promise.all([loadAdminPolls(), loadAuditLogs()]);
      } catch (err) {
        showAlert(adminPollsAlertEl, err.message || 'Failed to update poll.', 'error');
        toggleBtn.disabled = false;
      }
      return;
    }

    const delBtn = e.target.closest('.admin-delete-poll-btn');
    if (delBtn) {
      const id = delBtn.getAttribute('data-id');
      if (!window.confirm('Delete this poll permanently?')) return;
      delBtn.disabled = true;
      try {
        const res = await apiRequest(`/api/admin/polls/${id}`, { method: 'DELETE' });
        showAlert(adminPollsAlertEl, res.message, 'success');
        await Promise.all([loadAdminPolls(), loadAuditLogs()]);
      } catch (err) {
        showAlert(adminPollsAlertEl, err.message || 'Failed to delete poll.', 'error');
        delBtn.disabled = false;
      }
    }
  });

  refreshAdminPollsBtn.addEventListener('click', loadAdminPolls);

  checkSession();
});
