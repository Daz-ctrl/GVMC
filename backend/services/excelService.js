const ExcelJS = require('exceljs');

const FACE_STATUS_LABELS = {
  PASSED: 'Passed',
  FAILED: 'Failed',
  NOT_SUBMITTED: 'Not Submitted',
};

const REG_STATUS_LABELS = {
  PENDING_VERIFICATION: 'Pending Verification',
  VERIFIED: 'Verified',
  REJECTED: 'Rejected',
};

function formatFaceStatus(status) {
  return FACE_STATUS_LABELS[status] || 'Not Submitted';
}

function formatRegistrationStatus(status) {
  return REG_STATUS_LABELS[status] || status;
}

function formatUtcTimestamp(dateVal) {
  if (!dateVal) return 'Never';
  return new Date(dateVal).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
}

const BASE_COLUMNS = [
  { header: 'ID', key: 'id', width: 10 },
  { header: 'First Name', key: 'firstName', width: 18 },
  { header: 'Last Name', key: 'lastName', width: 18 },
  { header: 'Gmail', key: 'email', width: 28 },
  { header: 'Phone Number', key: 'phoneNumber', width: 16 },
  { header: 'CMFS Code', key: 'cmfsCodeMasked', width: 16 },
  { header: 'Office Code', key: 'officeCode', width: 16 },
  { header: 'Designation', key: 'designation', width: 22 },
  { header: 'Office Location', key: 'officeLocation', width: 26 },
  { header: 'Face Verification', key: 'faceVerification', width: 18 },
  { header: 'Registration Date', key: 'registrationDate', width: 22 },
  { header: 'Last Login', key: 'lastLogin', width: 22 },
  { header: 'Status', key: 'status', width: 22 },
];

const EXCEL_COLUMNS = [
  ...BASE_COLUMNS,
  { header: 'Verification Photo', key: 'verificationPhoto', width: 16 },
];

function mapUserToExportRow(user) {
  return {
    id: user.id,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    phoneNumber: user.phoneNumber,
    cmfsCodeMasked: user.cmfsCodeMasked,
    officeCode: user.officeCode || '—',
    designation: user.designation || '—',
    officeLocation: user.workingBranch,
    faceVerification: formatFaceStatus(user.faceQualityStatus),
    registrationDate: formatUtcTimestamp(user.createdAt),
    lastLogin: formatUtcTimestamp(user.lastLoginAt),
    status: formatRegistrationStatus(user.registrationStatus),
  };
}

function escapeCsvCell(value) {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildRegistrationsCsv(users) {
  const headerLine = BASE_COLUMNS.map((c) => escapeCsvCell(c.header)).join(',');
  const dataLines = users.map((user) => {
    const mapped = mapUserToExportRow(user);
    return BASE_COLUMNS.map((col) => escapeCsvCell(mapped[col.key])).join(',');
  });
  return [headerLine, ...dataLines].join('\r\n');
}

async function buildRegistrationsWorkbook(users, adminUsername, imageBuffersByUserId = {}) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'GVMC Vote Casting Portal (Educational Demo)';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Registered Accounts', {
    views: [{ state: 'frozen', ySplit: 4 }],
  });

  sheet.mergeCells('A1:N1');
  const titleCell = sheet.getCell('A1');
  titleCell.value = 'GVMC Vote Casting Portal — Registration Export (Educational Demonstration)';
  titleCell.font = { name: 'Segoe UI', size: 13, bold: true, color: { argb: 'FF0F2D52' } };

  sheet.mergeCells('A2:N2');
  const noteCell = sheet.getCell('A2');
  noteCell.value = `Exported by: ${adminUsername} | Generated: ${new Date().toISOString()} | Notice: Passwords, personal codes, and mock vote selections are never included.`;
  noteCell.font = { name: 'Segoe UI', size: 9, italic: true, color: { argb: 'FF475569' } };

  sheet.addRow([]);

  EXCEL_COLUMNS.forEach((col, idx) => {
    const sheetCol = sheet.getColumn(idx + 1);
    sheetCol.width = col.width;
    sheetCol.key = col.key;
  });

  const headerRow = sheet.getRow(4);
  headerRow.values = EXCEL_COLUMNS.map((c) => c.header);
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.font = { name: 'Segoe UI', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF0F2D52' },
    };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
    cell.border = {
      bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  });

  users.forEach((user, index) => {
    const mediaItem = imageBuffersByUserId[user.id] || null;
    const rowData = {
      ...mapUserToExportRow(user),
      verificationPhoto: mediaItem ? '' : 'Not Available',
    };
    const row = sheet.addRow(rowData);

    row.font = { name: 'Segoe UI', size: 10, color: { argb: 'FF1E293B' } };
    row.alignment = { vertical: 'middle' };

    if (index % 2 === 1) {
      row.eachCell((cell) => {
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFF8FAFC' },
        };
      });
    }

    if (mediaItem && mediaItem.buffer) {
      row.height = 50;
      const imageId = workbook.addImage({
        buffer: mediaItem.buffer,
        extension: mediaItem.extension || 'jpeg',
      });
      // Row 4 is header (0-indexed row 3); data rows start at 0-indexed row 4; col 13 is column N
      sheet.addImage(imageId, {
        tl: { col: 13.1, row: 4 + index + 0.08 },
        ext: { width: 72, height: 54 },
        editAs: 'oneCell',
      });
    }
  });

  return workbook.xlsx.writeBuffer();
}

module.exports = {
  buildRegistrationsWorkbook,
  buildRegistrationsCsv,
  formatFaceStatus,
  formatRegistrationStatus,
};
