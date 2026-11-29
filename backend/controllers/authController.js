const prisma = require('../config/prisma');
const {
  hashSecret,
  verifySecret,
  generatePersonalCode,
  hashCmfsCode,
  maskCmfsCode,
  createEmailDeliveryToken,
  verifyEmailDeliveryToken,
} = require('../services/cryptoService');
const { sendPersonalCodeEmail } = require('../services/emailService');
const { isStorageConfigured, uploadFaceImage, deleteFaceImage } = require('../services/storageService');
const { signSessionToken, setSessionCookie, clearSessionCookie } = require('../middleware/authMiddleware');
const { getOrIssueCsrfToken } = require('../middleware/csrfMiddleware');
const {
  validateRegistrationInput,
  validateLoginInput,
} = require('../middleware/validationMiddleware');

function getCsrf(req, res) {
  const csrfToken = getOrIssueCsrfToken(req, res);
  return res.json({ csrfToken });
}

function getMetadata(req, res) {
  return res.json({
    educationalNotice:
      'Educational demonstration using fictional voter information and mock elections. Not an official GVMC election service.',
  });
}

async function register(req, res) {
  let uploadedFacePath = null;
  try {
    const { isValid, fieldErrors, sanitized } = validateRegistrationInput(req.body || {});
    if (!isValid) {
      return res.status(400).json({
        error: 'Please correct the highlighted registration fields.',
        fieldErrors,
      });
    }

    if (isStorageConfigured() && !sanitized.faceVerification?.imageBase64) {
      return res.status(400).json({
        error: 'Captured face verification image is required.',
        fieldErrors: {
          faceVerification: 'Please capture a photo that passes all 3 quality criteria before submitting.',
        },
      });
    }

    const cmfsCodeHash = hashCmfsCode(sanitized.cmfsCode);
    const cmfsCodeMasked = maskCmfsCode(sanitized.cmfsCode);

    const existing = await prisma.user.findMany({
      where: {
        OR: [
          { email: sanitized.email },
          { phoneNumber: sanitized.phoneNumber },
          { cmfsCodeHash },
        ],
      },
      select: { email: true, phoneNumber: true, cmfsCodeHash: true },
    });

    if (existing.length > 0) {
      const conflictErrors = {};
      for (const row of existing) {
        if (row.email === sanitized.email) {
          conflictErrors.email = 'An account with this email address is already registered.';
        }
        if (row.phoneNumber === sanitized.phoneNumber) {
          conflictErrors.phoneNumber = 'An account with this phone number is already registered.';
        }
        if (row.cmfsCodeHash === cmfsCodeHash) {
          conflictErrors.cmfsCode = 'This CMFS demo code is already registered.';
        }
      }
      return res.status(409).json({
        error: 'Duplicate registration details detected.',
        fieldErrors: conflictErrors,
      });
    }

    if (sanitized.faceVerification?.imageBase64) {
      uploadedFacePath = await uploadFaceImage(sanitized.faceVerification.imageBase64);
    }

    const personalCode = generatePersonalCode();
    const [passwordHash, personalCodeHash] = await Promise.all([
      hashSecret(sanitized.password),
      hashSecret(personalCode),
    ]);

    const user = await prisma.user.create({
      data: {
        firstName: sanitized.firstName,
        lastName: sanitized.lastName,
        email: sanitized.email,
        phoneNumber: sanitized.phoneNumber,
        cmfsCodeHash,
        cmfsCodeMasked,
        officeCode: sanitized.officeCode,
        designation: sanitized.designation,
        workingBranch: sanitized.officeLocation,
        passwordHash,
        faceQualityStatus: 'PASSED',
        faceQualityMeta: sanitized.faceVerification.metrics,
        faceImagePath: uploadedFacePath,
        personalCodeHash,
        registrationStatus: 'PENDING_VERIFICATION',
        role: 'VOTER',
      },
      select: {
        id: true,
        firstName: true,
        email: true,
      },
    });

    const emailDeliveryToken = createEmailDeliveryToken({
      userId: user.id,
      personalCode,
    });

    return res.status(201).json({
      title: 'Account Successfully Created!',
      message: 'Your account has been successfully registered.',
      personalCode,
      emailDeliveryToken,
      user: {
        id: user.id,
        firstName: user.firstName,
        email: user.email,
      },
    });
  } catch (err) {
    if (uploadedFacePath) {
      await deleteFaceImage(uploadedFacePath);
    }
    if (err.statusCode === 400) {
      return res.status(400).json({ error: err.message });
    }
    if (err.code === 'P2002') {
      return res.status(409).json({
        error: 'An account with the provided email, phone number, or CMFS code already exists.',
      });
    }
    console.error('Registration error:', err);
    return res.status(500).json({ error: 'Unable to complete registration. Please try again.' });
  }
}

async function sendRegistrationPersonalCodeEmail(req, res) {
  try {
    const { emailDeliveryToken } = req.body || {};
    if (!emailDeliveryToken || typeof emailDeliveryToken !== 'string') {
      return res.status(400).json({ error: 'Invalid or missing email delivery token.' });
    }

    const tokenData = verifyEmailDeliveryToken(emailDeliveryToken);
    if (!tokenData) {
      return res.status(400).json({
        error: 'The one-time email delivery window has expired. You can regenerate your code from the Voter Dashboard after logging in.',
      });
    }

    const user = await prisma.user.findUnique({
      where: { id: tokenData.userId },
      select: {
        id: true,
        firstName: true,
        email: true,
        personalCodeHash: true,
        personalCodeEmailSentAt: true,
      },
    });

    if (!user) {
      return res.status(404).json({ error: 'Registered account not found.' });
    }

    if (user.personalCodeEmailSentAt) {
      return res.status(409).json({
        error: 'Your Personal Code has already been emailed for this registration.',
      });
    }

    const isMatch = await verifySecret(tokenData.personalCode, user.personalCodeHash);
    if (!isMatch) {
      return res.status(400).json({ error: 'Personal code verification failed.' });
    }

    const delivery = await sendPersonalCodeEmail({
      to: user.email,
      firstName: user.firstName,
      personalCode: tokenData.personalCode,
    });

    await prisma.user.update({
      where: { id: user.id },
      data: { personalCodeEmailSentAt: new Date() },
    });

    return res.json({
      message: `Personal code sent to ${user.email}.`,
      deliveredVia: delivery.deliveredVia,
    });
  } catch (err) {
    console.error('Email delivery error:', err);
    if (err.statusCode === 503) {
      return res.status(503).json({ error: err.message });
    }
    return res.status(500).json({ error: 'Failed to send personal code email. Please try again.' });
  }
}

async function login(req, res) {
  try {
    const { isValid, fieldErrors, sanitized } = validateLoginInput(req.body || {});
    if (!isValid) {
      return res.status(400).json({
        error: 'Please enter a valid phone number and password.',
        fieldErrors,
      });
    }

    const user = await prisma.user.findUnique({
      where: { phoneNumber: sanitized.phoneNumber },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        passwordHash: true,
        registrationStatus: true,
        role: true,
      },
    });

    const validPassword = user ? await verifySecret(sanitized.password, user.passwordHash) : false;
    if (!user || !validPassword) {
      return res.status(401).json({
        error: 'Invalid phone number or password.',
      });
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const token = signSessionToken({
      sub: user.id,
      role: 'VOTER',
    });

    setSessionCookie(res, token);
    getOrIssueCsrfToken(req, res);

    return res.json({
      message: 'Login successful.',
      user: {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        registrationStatus: user.registrationStatus,
        role: user.role,
      },
    });
  } catch (err) {
    console.error('Voter login error:', err);
    return res.status(500).json({ error: 'Authentication service error. Please try again.' });
  }
}

function logout(req, res) {
  clearSessionCookie(res);
  return res.json({ message: 'You have been logged out securely.' });
}

module.exports = {
  getCsrf,
  getMetadata,
  register,
  sendRegistrationPersonalCodeEmail,
  login,
  logout,
};
