const express = require('express');
const authController = require('../controllers/authController');
const { loginLimiter, registerLimiter, sensitiveActionLimiter } = require('../middleware/rateLimitMiddleware');

const router = express.Router();

router.get('/csrf-token', authController.getCsrf);
router.get('/metadata', authController.getMetadata);
router.post('/register', registerLimiter, authController.register);
router.post('/send-personal-code-email', sensitiveActionLimiter, authController.sendRegistrationPersonalCodeEmail);
router.post('/login', loginLimiter, authController.login);
router.post('/logout', authController.logout);

module.exports = router;
