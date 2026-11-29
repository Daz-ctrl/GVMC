const { parseImageDataUrl } = require('../services/storageService');

const NAME_REGEX = /^[A-Za-z][A-Za-z\s'.-]{1,59}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,72}$/;
const PERSONAL_CODE_REGEX = /^\d{6}$/;

function normalizePhoneNumber(input) {
  if (typeof input !== 'string') return '';
  let digits = input.replace(/[\s()-]/g, '');
  if (digits.startsWith('+91') && digits.length === 13) {
    digits = digits.slice(3);
  } else if (digits.startsWith('91') && digits.length === 12) {
    digits = digits.slice(2);
  } else if (digits.startsWith('0') && digits.length === 11) {
    digits = digits.slice(1);
  }
  return digits;
}

function validateRegistrationInput(body) {
  const fieldErrors = {};

  const firstName = typeof body.firstName === 'string' ? body.firstName.trim() : '';
  const lastName = typeof body.lastName === 'string' ? body.lastName.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const phoneNumber = normalizePhoneNumber(body.phoneNumber);
  const cmfsCode = typeof body.cmfsCode === 'string' ? body.cmfsCode.trim().toUpperCase() : '';
  const officeCode = typeof body.officeCode === 'string' ? body.officeCode.trim().toUpperCase() : '';
  const designation = typeof body.designation === 'string' ? body.designation.trim() : '';
  const rawLocation = body.officeLocation ?? body.workingBranch;
  const officeLocation = typeof rawLocation === 'string' ? rawLocation.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const confirmPassword = typeof body.confirmPassword === 'string' ? body.confirmPassword : '';
  const faceVerification = body.faceVerification;

  if (!firstName) {
    fieldErrors.firstName = 'First name is required.';
  } else if (!NAME_REGEX.test(firstName)) {
    fieldErrors.firstName = 'First name must be 2–60 characters and contain valid letters.';
  }

  if (!lastName) {
    fieldErrors.lastName = 'Last name is required.';
  } else if (!NAME_REGEX.test(lastName)) {
    fieldErrors.lastName = 'Last name must be 2–60 characters and contain valid letters.';
  }

  if (!email) {
    fieldErrors.email = 'Gmail address is required.';
  } else if (!EMAIL_REGEX.test(email) || email.length > 180) {
    fieldErrors.email = 'Enter a valid email address (e.g., name@gmail.com).';
  }

  if (!phoneNumber) {
    fieldErrors.phoneNumber = 'Phone number is required.';
  } else if (!/^\d{10}$/.test(phoneNumber)) {
    fieldErrors.phoneNumber = 'Phone number must be a valid 10-digit number.';
  }

  if (!cmfsCode) {
    fieldErrors.cmfsCode = 'CMFS Code (Demo Identifier) is required.';
  } else if (cmfsCode.length > 64) {
    fieldErrors.cmfsCode = 'CMFS Code (Demo Identifier) must be 64 characters or fewer.';
  }

  if (!officeCode) {
    fieldErrors.officeCode = 'Office Code is required.';
  } else if (officeCode.length > 64) {
    fieldErrors.officeCode = 'Office Code must be 64 characters or fewer.';
  }

  if (!designation) {
    fieldErrors.designation = 'Designation is required.';
  } else if (designation.length < 2 || designation.length > 100) {
    fieldErrors.designation = 'Designation must be between 2 and 100 characters.';
  }

  if (!officeLocation) {
    fieldErrors.officeLocation = 'Office location is required.';
  } else if (officeLocation.length < 2 || officeLocation.length > 120) {
    fieldErrors.officeLocation = 'Office location must be between 2 and 120 characters.';
  }

  if (!password) {
    fieldErrors.password = 'Password is required.';
  } else if (!PASSWORD_REGEX.test(password)) {
    fieldErrors.password =
      'Password must be at least 8 characters and include uppercase, lowercase, a number, and a special character.';
  }

  if (!confirmPassword) {
    fieldErrors.confirmPassword = 'Please confirm your password.';
  } else if (password !== confirmPassword) {
    fieldErrors.confirmPassword = 'Password and confirmation do not match.';
  }

  if (!faceVerification || typeof faceVerification !== 'object') {
    fieldErrors.faceVerification = 'Camera image-quality verification is required before registration.';
  } else if (faceVerification.consent !== true) {
    fieldErrors.faceVerification = 'Please confirm consent for local camera image-quality verification.';
  } else if (faceVerification.status !== 'PASSED') {
    fieldErrors.faceVerification = 'Captured photo did not pass image-quality checks. Please retake the photo.';
  } else {
    const m = faceVerification.metrics || {};
    const brightness = Number(m.brightness);
    const sharpness = Number(m.sharpness);
    const centered = Boolean(m.centered);
    if (
      !Number.isFinite(brightness) ||
      brightness < 45 ||
      brightness > 235 ||
      !Number.isFinite(sharpness) ||
      sharpness < 18 ||
      !centered
    ) {
      fieldErrors.faceVerification =
        'Image quality metrics (lighting, sharpness, centering) did not meet minimum thresholds.';
    } else if (faceVerification.imageBase64 !== undefined && !parseImageDataUrl(faceVerification.imageBase64)) {
      fieldErrors.faceVerification =
        'Captured verification image is invalid or exceeds the 450 KB compressed limit.';
    }
  }

  return {
    isValid: Object.keys(fieldErrors).length === 0,
    fieldErrors,
    sanitized: {
      firstName,
      lastName,
      email,
      phoneNumber,
      cmfsCode,
      officeCode,
      designation,
      officeLocation,
      workingBranch: officeLocation,
      password,
      faceVerification: faceVerification
        ? {
            status: 'PASSED',
            imageBase64: typeof faceVerification.imageBase64 === 'string' ? faceVerification.imageBase64 : null,
            metrics: {
              brightness: Number(faceVerification.metrics?.brightness || 0),
              sharpness: Number(faceVerification.metrics?.sharpness || 0),
              centered: Boolean(faceVerification.metrics?.centered),
              faceCoverage: Number(faceVerification.metrics?.faceCoverage || 0),
              checkedAt: new Date().toISOString(),
            },
          }
        : null,
    },
  };
}

function validateLoginInput(body) {
  const fieldErrors = {};
  const phoneNumber = normalizePhoneNumber(body.phoneNumber);
  const password = typeof body.password === 'string' ? body.password : '';

  if (!phoneNumber) {
    fieldErrors.phoneNumber = 'Phone number is required.';
  } else if (!/^\d{10}$/.test(phoneNumber)) {
    fieldErrors.phoneNumber = 'Enter a valid 10-digit registered phone number.';
  }

  if (!password) {
    fieldErrors.password = 'Password is required.';
  }

  return {
    isValid: Object.keys(fieldErrors).length === 0,
    fieldErrors,
    sanitized: { phoneNumber, password },
  };
}

module.exports = {
  PERSONAL_CODE_REGEX,
  PASSWORD_REGEX,
  normalizePhoneNumber,
  validateRegistrationInput,
  validateLoginInput,
};
