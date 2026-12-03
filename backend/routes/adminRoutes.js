const express = require('express');
const adminController = require('../controllers/adminController');
const pollController = require('../controllers/pollController');
const { requireRole } = require('../middleware/authMiddleware');
const { loginLimiter } = require('../middleware/rateLimitMiddleware');

const router = express.Router();

router.post('/login', loginLimiter, adminController.adminLogin);

router.use(requireRole('ADMIN'));

router.get('/session', adminController.getAdminSession);
router.post('/logout', adminController.adminLogout);
router.get('/stats', adminController.getDashboardStats);
router.get('/users', adminController.listUsers);
router.get('/users/export', adminController.exportUsersExcel);
router.get('/users/export-csv', adminController.exportUsersCsv);
router.get('/users/:id', adminController.getUserDetails);
router.patch('/users/:id/status', adminController.updateUserStatus);
router.delete('/users/:id', adminController.deleteUser);
router.get('/candidates', adminController.listCandidates);
router.post('/candidates', adminController.addCandidate);
router.delete('/candidates/:id', adminController.removeCandidate);
router.get('/candidate-applications', adminController.listCandidateApplications);
router.post('/candidate-applications/:id/approve', adminController.approveCandidateApplication);
router.post('/candidate-applications/:id/reject', adminController.rejectCandidateApplication);
router.get('/polls', pollController.listPolls);
router.post('/polls', pollController.createAdminPoll);
router.patch('/polls/:id/close', pollController.adminToggleClosePoll);
router.delete('/polls/:id', pollController.adminDeletePoll);
router.get('/audit-logs', adminController.getAuditLogs);

module.exports = router;
