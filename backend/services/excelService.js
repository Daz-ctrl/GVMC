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

async function buildRegistrationsWorkbook(users, adminUsername) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'GVMC Vote Casting Portal (Educational Demo)';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Registered Accounts', {
    views: [{ state: 'frozen', ySplit: 4 }],
  });

  sheet.mergeCells('A1:J1');
  const titleCell = sheet.getCell('A1');
  titleCell.value = 'GVMC Vote Casting Portal — Permitted Registration Export (Educational Demonstration)';
  titleCell.font = { name: 'Segoe UI', size: 13, bold: true, color: { argb: 'FF0F2D52' } };

  sheet.mergeCells('A2:J2');
  const noteCell = sheet.getCell('A2');
  noteCell.value = `Exported by: ${adminUsername} | Generated: ${new Date().toISOString()} | Privacy Notice: No biometric images, passwords, personal codes, or mock vote selections are included.`;
  noteCell.font = { name: 'Segoe UI', size: 9, italic: true, color: { argb: 'FF475569' } };

  sheet.addRow([]);

  const columns = [
    { header: 'ID', key: 'id', width: 10 },
    { header: 'First Name', key: 'firstName', width: 18 },
    { header: 'Last Name', key: 'lastName', width: 18 },
    { header: 'Gmail', key: 'email', width: 28 },
    { header: 'Phone Number', key: 'phoneNumber', width: 16 },
    { header: 'CMFS Code', key: 'cmfsCodeMasked', width: 16 },
    { header: 'Working Branch', key: 'workingBranch', width: 26 },
    { header: 'Face Verification', key: 'faceVerification', width: 18 },
    { header: 'Registration Date', key: 'registrationDate', width: 22 },
    { header: 'Status', key: 'status', width: 22 },
  ];

  // Set column widths & keys without overwriting row 1 header
  columns.forEach((col, idx) => {
    const sheetCol = sheet.getColumn(idx + 1);
    sheetCol.width = col.width;
    sheetCol.key = col.key;
  });

  const headerRow = sheet.getRow(4);
  headerRow.values = columns.map((c) => c.header);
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
    const row = sheet.addRow({
      id: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      phoneNumber: user.phoneNumber,
      cmfsCodeMasked: user.cmfsCodeMasked,
      workingBranch: user.workingBranch,
      faceVerification: formatFaceStatus(user.faceQualityStatus),
      registrationDate: new Date(user.createdAt).toISOString().replace('T', ' ').slice(0, 19) + ' UTC',
      status: formatRegistrationStatus(user.registrationStatus),
    });

    row.font = { name: 'Segoe UI', size: 10, color: { argb: 'FF1E293B' } };
    if (index % 2 === 1) {
      row.eachCell((cell) => {
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFF8FAFC' },
        };
      });
    }
  });

  return workbook.xlsx.writeBuffer();
}

module.exports = {
  buildRegistrationsWorkbook,
  formatFaceStatus,
  formatRegistrationStatus,
};
