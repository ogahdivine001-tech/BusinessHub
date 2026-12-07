const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const SavedProduct = require('../models/SavedProduct');
const Product = require('../models/Product');
const Business = require('../models/Business');
const ApiError = require('../utils/apiError');

const PAGE_SIZE = 12;
const MAX_SAVED = 200;     // per person: stops a script filling the collection
const MAX_CHECK_IDS = 50;  // how many ids one "which of these are saved?" call may ask about

const finalPrice = (p) => p.finalPrice ?? Math.round(p.price * (1 - (p.discount || 0) / 100));

// What a customer may see about a saved product. A whitelist: stock levels, SKUs,
// image ids, the owner id and anything else internal never leave the server here.
function toCustomerView(row) {
  const p = row.product;
  const b = row.business && typeof row.business === 'object' ? row.business : null;
  const businessPublic = Boolean(b && b.isPublished);
  return {
    id: String(p._id),
    savedAt: row.createdAt,
    name: p.name,
    price: p.price,
    discount: p.discount || 0,
    finalPrice: finalPrice(p),
    imageUrl: p.images?.[0]?.url || null,
    // Orderable only while the seller still lists it AND the business page is public.
    available: Boolean(p.isAvailable && businessPublic),
    business: b ? { name: b.name, slug: businessPublic ? b.slug : null } : null,
  };
}

// @route POST /api/saved-products/:productId   (idempotent: saving twice is fine)
const save = asyncHandler(async (req, res) => {
  const { productId } = req.params;
  if (!mongoose.isValidObjectId(productId)) throw new ApiError(404, 'This product could not be found.');

  const product = await Product.findOne({ _id: productId, isAvailable: true }).select('business');
  if (!product) throw new ApiError(404, 'This product could not be found.');
  const business = await Business.findOne({ _id: product.business, isPublished: true }).select('owner');
  if (!business) throw new ApiError(404, 'This product could not be found.');
  if (String(business.owner) === String(req.user._id)) throw new ApiError(400, "You can't save your own product.");

  const already = await SavedProduct.exists({ user: req.user._id, product: product._id });
  if (!already) {
    if ((await SavedProduct.countDocuments({ user: req.user._id })) >= MAX_SAVED) {
      throw new ApiError(400, `You can save up to ${MAX_SAVED} products. Remove one to save another.`);
    }
    try {
      await SavedProduct.create({ user: req.user._id, product: product._id, business: business._id });
    } catch (err) {
      if (err.code !== 11000) throw err; // a parallel request saved it first: still fine
    }
  }
  res.json({ success: true, data: { saved: true } });
});

// @route DELETE /api/saved-products/:productId
const unsave = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.productId)) throw new ApiError(404, 'This product could not be found.');
  await SavedProduct.deleteOne({ user: req.user._id, product: req.params.productId });
  res.json({ success: true, data: { saved: false } });
});

// @route GET /api/saved-products/check?ids=a,b,c  -> which of these are saved by me
const check = asyncHandler(async (req, res) => {
  const raw = typeof req.query.ids === 'string' ? req.query.ids : '';
  const ids = [...new Set(raw.split(',').map((s) => s.trim()).filter((s) => mongoose.isValidObjectId(s)))].slice(0, MAX_CHECK_IDS);
  if (ids.length === 0) return res.json({ success: true, data: { saved: [] } });
  const rows = await SavedProduct.find({ user: req.user._id, product: { $in: ids } }).select('product');
  res.json({ success: true, data: { saved: rows.map((r) => String(r.product)) } });
});

// @route GET /api/saved-products/mine?page=
const mine = asyncHandler(async (req, res) => {
  // Only a plain number counts: arrays/objects from odd query strings mean page 1.
  const rawPage = typeof req.query.page === 'string' ? req.query.page : '';
  const page = /^\d{1,6}$/.test(rawPage) ? Math.max(1, Number(rawPage)) : 1;
  const filter = { user: req.user._id };
  const [rows, total] = await Promise.all([
    SavedProduct.find(filter)
      .sort('-createdAt')
      .skip((page - 1) * PAGE_SIZE)
      .limit(PAGE_SIZE)
      .populate({ path: 'product', select: 'name price discount images isAvailable' })
      .populate({ path: 'business', select: 'name slug isPublished' }),
    SavedProduct.countDocuments(filter),
  ]);

  // A product deleted behind our back leaves a dead bookmark: skip it, and tidy it away.
  const dead = rows.filter((r) => !r.product);
  if (dead.length) {
    SavedProduct.deleteMany({ _id: { $in: dead.map((r) => r._id) } }).catch(() => {});
  }
  res.json({
    success: true,
    data: {
      products: rows.filter((r) => r.product).map(toCustomerView),
      total: total - dead.length,
      page,
      pages: Math.max(1, Math.ceil((total - dead.length) / PAGE_SIZE)),
    },
  });
});

module.exports = { save, unsave, check, mine, toCustomerView, MAX_SAVED, MAX_CHECK_IDS, PAGE_SIZE };
