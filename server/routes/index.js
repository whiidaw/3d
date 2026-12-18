const express = require('express');
const { generateProduct, getCatalog, updateCart } = require('../controllers/productController');

const router = express.Router();
router.post('/generate-product', generateProduct);
router.get('/catalog', getCatalog);
router.post('/cart', updateCart);

module.exports = router;