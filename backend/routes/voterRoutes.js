const express = require('express');
const voterController = require('../controllers/voterController');
const pollController = require('../controllers/pollController');
const { requireRole } = require('../middleware/authMiddleware');
const { sensitiveActionLimiter } = require('../middleware/rateLimitMiddleware');

const router = express.Router();

router.use(requireRole('VOTER'));

router.get('/dashboard', voterController.getDashboard);
router.post('/vote', sensitiveActionLimiter, voterController.castMockVote);
router.post('/regenerate-personal-code', sensitiveActionLimiter, voterController.regeneratePersonalCode);
router.post('/candidate-application', voterController.applyCandidate);
router.post('/candidate-posts', sensitiveActionLimiter, voterController.createCandidatePost);
router.get('/candidate-posts', voterController.listCandidatePosts);
router.delete('/candidate-posts/:id', voterController.deleteCandidatePost);
router.post('/candidate-posts/:id/comments', sensitiveActionLimiter, voterController.addCandidatePostComment);
router.delete('/candidate-posts/:postId/comments/:commentId', voterController.deleteCandidatePostComment);
router.get('/polls', pollController.listPolls);
router.post('/polls', sensitiveActionLimiter, pollController.createLeaderPoll);
router.post('/polls/:id/vote', sensitiveActionLimiter, pollController.voteOnPoll);
router.post('/polls/:id/react', pollController.reactToPoll);
router.patch('/polls/:id/close', pollController.toggleCloseLeaderPoll);
router.delete('/polls/:id', pollController.deleteLeaderPoll);

module.exports = router;
