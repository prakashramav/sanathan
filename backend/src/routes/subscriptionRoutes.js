const express = require('express');
const router = express.Router();
const subscriptionController = require('../controllers/subscriptionController');
const { authenticate } = require('../middleware/authMiddleware');

router.get('/plans', authenticate, subscriptionController.listPlans);
router.get('/status', authenticate, subscriptionController.getSubscriptionStatus);
router.post('/checkout', authenticate, subscriptionController.createCheckoutSession);
router.post('/verify/razorpay', authenticate, subscriptionController.verifyRazorpayPayment);

module.exports = router;
