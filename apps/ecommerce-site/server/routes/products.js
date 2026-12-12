const rateLimit = require('express-rate-limit');
const express = require('express');
const Product = require('../models/Product');
const { Types } = require('mongoose');
const router = express.Router();
router.use(rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false }));

// GET /api/products - Get all products with filtering and pagination
router.get('/', async (req, res) => {
  try {
    const {
      page = 1,
      limit = 12,
      category,
      gender,
      minPrice,
      maxPrice,
      sortBy = 'createdAt',
      sortOrder = 'desc',
      search,
      isFeatured,
      isOnSale
    } = req.query;

    if ((typeof page !== 'string' && typeof page !== 'number') ||
        (typeof limit !== 'string' && typeof limit !== 'number') ||
        [category, gender, minPrice, maxPrice, search, isFeatured, isOnSale].some(value => value !== undefined && typeof value !== 'string') ||
        typeof sortBy !== 'string' || typeof sortOrder !== 'string' ||
        Object.values(req.query).some(value => typeof value !== 'string') ||
        (category && !/^[a-fA-F0-9]{24}$/.test(category)) ||
        (gender && !['men', 'women', 'kids', 'unisex'].includes(gender)) ||
        !['createdAt', 'updatedAt', 'name', 'price', 'rating', 'reviewCount', 'discountPercentage'].includes(sortBy) ||
        !['asc', 'desc'].includes(sortOrder) ||
        !Number.isSafeInteger(Number(page)) || Number(page) < 1 || Number(page) > 100000 ||
        !Number.isSafeInteger(Number(limit)) || Number(limit) < 1 || Number(limit) > 100 ||
        [minPrice, maxPrice].some(value => value !== undefined && (!Number.isFinite(Number(value)) || Number(value) < 0)) ||
        (search && search.length > 256)) {
      return res.status(400).json({ message: 'Invalid product query' });
    }

    // Build filter object
    const filter = { isActive: true };

    if (category) filter.category = new Types.ObjectId(category);
    if (gender === 'men') filter.gender = 'men';
    else if (gender === 'women') filter.gender = 'women';
    else if (gender === 'kids') filter.gender = 'kids';
    else if (gender === 'unisex') filter.gender = 'unisex';
    if (isFeatured) filter.isFeatured = isFeatured === 'true';
    if (isOnSale) filter.isOnSale = isOnSale === 'true';
    if (minPrice || maxPrice) {
      filter.price = {};
      if (minPrice) filter.price.$gte = Number(minPrice);
      if (maxPrice) filter.price.$lte = Number(maxPrice);
    }
    if (search) {
      filter.$text = { $search: search };
    }

    // Build sort object
    const direction = sortOrder === 'desc' ? -1 : 1;
    const sort = {
      createdAt: { createdAt: direction },
      updatedAt: { updatedAt: direction },
      name: { name: direction },
      price: { price: direction },
      rating: { rating: direction },
      reviewCount: { reviewCount: direction },
      discountPercentage: { discountPercentage: direction },
    }[sortBy];

    const skip = (Number(page) - 1) * Number(limit);

    const products = await Product.find(filter)
      .populate('category', 'name slug')
      .sort(sort)
      .skip(skip)
      .limit(Number(limit));

    const total = await Product.countDocuments(filter);

    res.json({
      products,
      pagination: {
        currentPage: Number(page),
        totalPages: Math.ceil(total / Number(limit)),
        totalProducts: total,
        hasNext: skip + products.length < total,
        hasPrev: Number(page) > 1
      }
    });
  } catch (error) {
    res.status(500).json({ message: 'Error fetching products', error: error.message });
  }
});

// GET /api/products/:id - Get single product
router.get('/:id', async (req, res) => {
  try {
    if (typeof req.params.id !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.id)) {
      return res.status(400).json({ message: 'Invalid product ID' });
    }
    const product = await Product.findById(new Types.ObjectId(req.params.id))
      .populate('category', 'name slug');

    if (!product || !product.isActive) {
      return res.status(404).json({ message: 'Product not found' });
    }

    res.json(product);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching product', error: error.message });
  }
});

// GET /api/products/featured - Get featured products
router.get('/featured/list', async (req, res) => {
  try {
    const products = await Product.find({ isFeatured: true, isActive: true })
      .populate('category', 'name slug')
      .sort({ createdAt: -1 })
      .limit(8);

    res.json(products);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching featured products', error: error.message });
  }
});

// GET /api/products/new/list - Get new products
router.get('/new/list', async (req, res) => {
  try {
    const products = await Product.find({ isNew: true, isActive: true })
      .populate('category', 'name slug')
      .sort({ createdAt: -1 })
      .limit(8);

    res.json(products);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching new products', error: error.message });
  }
});

// GET /api/products/sale/list - Get products on sale
router.get('/sale/list', async (req, res) => {
  try {
    const products = await Product.find({ isOnSale: true, isActive: true })
      .populate('category', 'name slug')
      .sort({ discountPercentage: -1 })
      .limit(8);

    res.json(products);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching sale products', error: error.message });
  }
});

module.exports = router;