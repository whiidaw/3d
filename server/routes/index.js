const express = require('express');
const { generateProduct, getCatalog, updateProduct, updateCart, submitCustomRequest } = require('../controllers/productController');

const router = express.Router();
router.post('/generate-product', generateProduct);
router.get('/catalog', getCatalog);
router.patch('/products/:id/parameters', updateProduct);
router.post('/cart', updateCart);
router.post('/custom-requests', submitCustomRequest);

module.exports = router;