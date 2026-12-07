const express = require('express');
const { protect } = require('../middleware/auth');
const { engageLimiter } = require('../middleware/rateLimiter');
const ctrl = require('../controllers/savedProductController');

// Open to ANY logged-in person (customers and sellers alike). Every query is
// filtered by the caller's own account id.
const router = express.Router();
router.use(protect);

router.get('/mine', ctrl.mine);   // before '/:productId' so "mine" is not read as an id
router.get('/check', ctrl.check);
router.post('/:productId', engageLimiter, ctrl.save);
router.delete('/:productId', engageLimiter, ctrl.unsave);

module.exports = router;
