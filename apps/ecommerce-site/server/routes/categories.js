const rateLimit = require('express-rate-limit');
const express = require('express');
const Category = require('../models/Category');
const router = express.Router();
router.use(rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false }));

// GET /api/categories - Get all categories
router.get('/', async (req, res) => {
  try {
    const { gender } = req.query;
    const filter = { isActive: true };
    
    if (gender !== undefined && (typeof gender !== 'string' || !['men', 'women', 'kids', 'unisex'].includes(gender))) {
      return res.status(400).json({ message: 'Invalid gender' });
    }
    if (gender === 'men') filter.gender = 'men';
    else if (gender === 'women') filter.gender = 'women';
    else if (gender === 'kids') filter.gender = 'kids';
    else if (gender === 'unisex') filter.gender = 'unisex';

    const categories = await Category.find(filter)
      .sort({ sortOrder: 1, name: 1 });

    res.json(categories);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching categories', error: error.message });
  }
});

// GET /api/categories/:slug - Get single category
router.get('/:slug', async (req, res) => {
  try {
    if (typeof req.params.slug !== 'string' || !req.params.slug || req.params.slug.length > 256) {
      return res.status(400).json({ message: 'Invalid category slug' });
    }
    const category = await Category.findOne({
      slug: { $eq: req.params.slug }, 
      isActive: true 
    });

    if (!category) {
      return res.status(404).json({ message: 'Category not found' });
    }

    res.json(category);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching category', error: error.message });
  }
});

module.exports = router;