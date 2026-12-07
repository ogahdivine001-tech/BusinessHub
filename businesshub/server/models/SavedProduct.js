const mongoose = require('mongoose');

// One row per (account, product) bookmark. The unique index is what makes a
// duplicate impossible however many times the request is repeated.
// `business` is stored so the list can show where a product comes from without
// a second lookup, and so a business's products can be cleaned up together.
const savedProductSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    business: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true },
  },
  { timestamps: true }
);

savedProductSchema.index({ user: 1, product: 1 }, { unique: true });
savedProductSchema.index({ user: 1, createdAt: -1 }); // "my saved products", newest first
savedProductSchema.index({ product: 1 });             // cleanup when a product is deleted

module.exports = mongoose.model('SavedProduct', savedProductSchema);
