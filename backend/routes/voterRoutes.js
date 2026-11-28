const express = require('express');
const voterController = require('../controllers/voterController');
const { requireRole } = require('../middleware/authMiddleware');
const { sensitiveActionLimiter } = require('../middleware/rateLimitMiddleware');

const router = express.Router();

router.use(requireRole('VOTER'));

router.get('/dashboard', voterController.getDashboard);
router.post('/vote', sensitiveActionLimiter, voterController.castMockVote);
router.post('/regenerate-personal-code', sensitiveActionLimiter, voterController.regeneratePersonalCode);

module.exports = router;
