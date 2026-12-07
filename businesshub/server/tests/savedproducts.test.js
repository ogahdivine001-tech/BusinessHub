const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { inject, callHandler } = require('./helpers/fakes');

const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');
const oid = (n) => n.toString(16).padStart(24, '0'); // a valid ObjectId string
const U1 = oid(101), U2 = oid(102), OWNER = oid(900);

// A tiny stand-in for a Mongoose query: chainable, and "await"-able.
function chain(compute) {
  const q = { _skip: 0, _limit: Infinity, _pop: [] };
  const self = {
    select: () => self, sort: () => self,
    skip: (n) => { q._skip = n; return self; }, limit: (n) => { q._limit = n; return self; },
    populate: (o) => { q._pop.push(o.path); return self; },
    then: (res, rej) => new Promise((resolve) => resolve(compute(q))).then(res, rej), // errors become rejections, like Mongoose
    catch: (rej) => self.then(undefined, rej),
  };
  return self;
}

function world({ products = [], businesses = [], saved = [], failCleanup = false } = {}) {
  const rows = saved.map((r, i) => ({ _id: `s${i + 1}`, createdAt: new Date(2026, 10, 30 - i), ...r }));
  const cleaned = [];
  const eq = (a, b) => String(a) === String(b);
  const SavedProduct = {
    rows,
    exists: (q) => chain(() => (rows.find((r) => eq(r.user, q.user) && eq(r.product, q.product)) ? { _id: 1 } : null)),
    countDocuments: async (q) => rows.filter((r) => eq(r.user, q.user)).length,
    create: async (d) => {
      if (rows.some((r) => eq(r.user, d.user) && eq(r.product, d.product))) { const e = new Error('E11000 duplicate key'); e.code = 11000; throw e; }
      const row = { _id: `s${rows.length + 100}`, createdAt: new Date(), ...d }; rows.push(row); return row;
    },
    deleteOne: async (q) => { const i = rows.findIndex((r) => eq(r.user, q.user) && eq(r.product, q.product)); if (i > -1) rows.splice(i, 1); },
    deleteMany: (q) => chain(() => {
      if (failCleanup) throw new Error('db hiccup');
      if (q.product) { for (let i = rows.length - 1; i >= 0; i--) if (eq(rows[i].product, q.product)) rows.splice(i, 1); }
      if (q._id) { cleaned.push(...q._id.$in); for (let i = rows.length - 1; i >= 0; i--) if (q._id.$in.includes(rows[i]._id)) rows.splice(i, 1); }
    }),
    find: (q) => chain((c) => {
      let out = rows.filter((r) => eq(r.user, q.user) && (!q.product || q.product.$in.map(String).includes(String(r.product))));
      out = out.slice(c._skip, c._skip + c._limit);
      return out.map((r) => ({
        ...r,
        product: c._pop.includes('product') ? products.find((p) => eq(p._id, r.product)) || null : r.product,
        business: c._pop.includes('business') ? businesses.find((b) => eq(b._id, r.business)) || null : r.business,
      }));
    }),
  };
  inject('models/SavedProduct.js', SavedProduct);
  inject('models/Product.js', {
    findOne: (q) => chain(() => products.find((p) => eq(p._id, q._id) && (q.isAvailable === undefined || p.isAvailable === q.isAvailable)) || null),
    findOneAndDelete: async (q) => products.find((p) => eq(p._id, q._id) && eq(p.business, q.business)) || null,
  });
  inject('models/Business.js', { findOne: (q) => chain(() => businesses.find((b) => eq(b._id, q._id) && (q.isPublished === undefined || b.isPublished === q.isPublished)) || null) });
  inject('services/uploadService.js', { uploadImage: async () => ({}), deleteImage: async () => {} });
  for (const f of ['../controllers/savedProductController', '../controllers/productController']) { try { delete require.cache[require.resolve(f)]; } catch (e) { /* not loaded yet */ } }
  return { ctrl: require('../controllers/savedProductController'), SavedProduct, cleaned, rows };
}

const biz = (o = {}) => ({ _id: oid(500), owner: OWNER, name: 'Ada Bakes', slug: 'ada-bakes', isPublished: true, ...o });
const prod = (n, o = {}) => ({ _id: oid(n), business: oid(500), name: `Cake ${n}`, price: 1000, discount: 0, isAvailable: true, images: [{ url: `c${n}.png`, publicId: 'secret-pid' }], stockQuantity: 7, sku: 'SKU-SECRET', ...o });
const asU1 = (extra = {}) => ({ user: { _id: U1 }, ...extra });

// ============================================================ saving
test('saving a product stores one bookmark for the caller', async () => {
  const w = world({ products: [prod(1)], businesses: [biz()] });
  const out = await callHandler(w.ctrl.save, asU1({ params: { productId: oid(1) } }));
  assert.equal(out.body.data.saved, true);
  assert.equal(w.rows.length, 1);
  assert.deepEqual([String(w.rows[0].user), String(w.rows[0].product), String(w.rows[0].business)], [U1, oid(1), oid(500)]);
});

test('saving twice never duplicates, even if two requests race', async () => {
  const w = world({ products: [prod(1)], businesses: [biz()] });
  await callHandler(w.ctrl.save, asU1({ params: { productId: oid(1) } }));
  const again = await callHandler(w.ctrl.save, asU1({ params: { productId: oid(1) } }));
  assert.equal(again.body.data.saved, true); assert.equal(w.rows.length, 1);
  // Simulate losing a race: the existence check says "not saved yet" but the unique index rejects the insert.
  const w2 = world({ products: [prod(1)], businesses: [biz()], saved: [{ user: U1, product: oid(1), business: oid(500) }] });
  w2.SavedProduct.exists = () => chain(() => null);
  const raced = await callHandler(w2.ctrl.save, asU1({ params: { productId: oid(1) } }));
  assert.equal(raced.error, undefined, 'the duplicate-key error is swallowed');
  assert.equal(raced.body.data.saved, true); assert.equal(w2.rows.length, 1);
});

test('things that cannot be saved are refused, and nothing is stored', async () => {
  const w = world({
    products: [prod(1), prod(2, { isAvailable: false }), prod(3, { business: oid(501) })],
    businesses: [biz(), biz({ _id: oid(501), isPublished: false, slug: 'hidden' })],
  });
  const code = async (params, user = { _id: U1 }) => (await callHandler(w.ctrl.save, { user, params })).error?.statusCode;
  assert.equal(await code({ productId: 'not-an-id' }), 404, 'malformed id');
  assert.equal(await code({ productId: oid(77) }), 404, 'no such product');
  assert.equal(await code({ productId: oid(2) }), 404, 'seller hid it');
  assert.equal(await code({ productId: oid(3) }), 404, 'business page is not public');
  assert.equal(await code({ productId: oid(1) }, { _id: OWNER }), 400, "your own business's product");
  assert.equal(w.rows.length, 0);
});

test('there is a per-person cap, but re-saving something already saved still works at the cap', async () => {
  const { MAX_SAVED } = require('../controllers/savedProductController');
  const saved = Array.from({ length: MAX_SAVED }, (_, i) => ({ user: U1, product: oid(1000 + i), business: oid(500) }));
  const w = world({ products: [prod(1), prod(1000)], businesses: [biz()], saved });
  const over = await callHandler(w.ctrl.save, asU1({ params: { productId: oid(1) } }));
  assert.equal(over.error.statusCode, 400); assert.match(over.error.message, new RegExp(String(MAX_SAVED)));
  assert.equal(w.rows.length, MAX_SAVED, 'nothing added');
  const again = await callHandler(w.ctrl.save, asU1({ params: { productId: oid(1000) } }));
  assert.equal(again.error, undefined, 'an existing bookmark is not "new", so the cap does not block it');
  const other = await callHandler(w.ctrl.save, { user: { _id: U2 }, params: { productId: oid(1) } });
  assert.equal(other.error, undefined, 'the cap is per person');
});

// ============================================================ removing
test('removing only removes the caller\'s own bookmark', async () => {
  const w = world({ products: [prod(1)], businesses: [biz()], saved: [{ user: U1, product: oid(1), business: oid(500) }, { user: U2, product: oid(1), business: oid(500) }] });
  const out = await callHandler(w.ctrl.unsave, asU1({ params: { productId: oid(1) } }));
  assert.equal(out.body.data.saved, false);
  assert.deepEqual(w.rows.map((r) => String(r.user)), [U2], 'the other person keeps theirs');
  assert.equal((await callHandler(w.ctrl.unsave, asU1({ params: { productId: oid(1) } }))).error, undefined, 'removing twice is fine');
  assert.equal((await callHandler(w.ctrl.unsave, asU1({ params: { productId: 'nope' } }))).error.statusCode, 404);
});

// ============================================================ "which of these are saved?"
test('check returns only my saved ids among those asked about', async () => {
  const w = world({ saved: [{ user: U1, product: oid(1), business: oid(500) }, { user: U1, product: oid(3), business: oid(500) }, { user: U2, product: oid(2), business: oid(500) }] });
  const out = await callHandler(w.ctrl.check, asU1({ query: { ids: `${oid(1)},${oid(2)},${oid(3)},${oid(4)}` } }));
  assert.deepEqual(out.body.data.saved.sort(), [oid(1), oid(3)].sort(), "never includes another person's bookmark (oid 2)");
});

test('check ignores junk and is bounded', async () => {
  const many = Array.from({ length: 60 }, (_, i) => oid(2000 + i));
  const w = world({ saved: many.map((p) => ({ user: U1, product: p, business: oid(500) })) });
  const bad = async (ids) => (await callHandler(w.ctrl.check, asU1({ query: { ids } }))).body.data.saved;
  assert.deepEqual(await bad(undefined), []); assert.deepEqual(await bad(''), []);
  assert.deepEqual(await bad(['a', 'b']), [], 'array value'); assert.deepEqual(await bad({ $ne: '' }), [], 'operator object');
  assert.deepEqual(await bad('abc,def,<script>'), [], 'not ids');
  assert.equal((await bad(many.join(','))).length, 50, 'at most 50 ids per call');
  assert.equal((await bad(`${many[0]},${many[0]},${many[0]}`)).length, 1, 'repeats are collapsed');
});

// ============================================================ the "Saved products" list
test('the list shows only my saved products, newest first, with a safe whitelist of fields', async () => {
  const w = world({
    products: [prod(1, { discount: 10 }), prod(2)],
    businesses: [biz({ bankDetails: { accountNumber: '0123456789' }, email: 'private@x.com' })],
    saved: [{ user: U1, product: oid(1), business: oid(500) }, { user: U2, product: oid(2), business: oid(500) }],
  });
  const out = await callHandler(w.ctrl.mine, asU1());
  const [p] = out.body.data.products;
  assert.equal(out.body.data.products.length, 1); assert.equal(out.body.data.total, 1);
  assert.deepEqual(Object.keys(p).sort(), ['available', 'business', 'discount', 'finalPrice', 'id', 'imageUrl', 'name', 'price', 'savedAt']);
  assert.equal(p.id, oid(1)); assert.equal(p.finalPrice, 900, '10% off 1000'); assert.equal(p.imageUrl, 'c1.png');
  assert.deepEqual(p.business, { name: 'Ada Bakes', slug: 'ada-bakes' });
  const json = JSON.stringify(out.body);
  for (const secret of ['secret-pid', 'SKU-SECRET', 'stockQuantity', '0123456789', 'private@x.com', OWNER, 'bankDetails', '"owner"']) assert.ok(!json.includes(secret), `leaked: ${secret}`);
});

test('a product the seller hid, or whose business went private, is shown as unavailable with no dead link', async () => {
  const w = world({
    products: [prod(1, { isAvailable: false }), prod(2, { business: oid(501) })],
    businesses: [biz(), biz({ _id: oid(501), name: 'Hidden Shop', slug: 'hidden', isPublished: false })],
    saved: [{ user: U1, product: oid(1), business: oid(500) }, { user: U1, product: oid(2), business: oid(501) }],
  });
  const [hiddenProduct, privateBiz] = (await callHandler(w.ctrl.mine, asU1())).body.data.products;
  assert.equal(hiddenProduct.available, false); assert.equal(hiddenProduct.business.slug, 'ada-bakes', 'storefront is still public');
  assert.equal(privateBiz.available, false); assert.equal(privateBiz.business.slug, null, 'no link to a page that is not public');
  assert.equal(privateBiz.business.name, 'Hidden Shop');
});

test('a deleted product is skipped, tidied away, and not counted', async () => {
  const w = world({
    products: [prod(1)], businesses: [biz()],
    saved: [{ user: U1, product: oid(1), business: oid(500) }, { user: U1, product: oid(404), business: oid(500) }],
  });
  const out = await callHandler(w.ctrl.mine, asU1());
  assert.deepEqual(out.body.data.products.map((p) => p.id), [oid(1)]);
  assert.equal(out.body.data.total, 1);
  assert.equal(w.cleaned.length, 1, 'the dead bookmark was removed');
  assert.equal((await callHandler(w.ctrl.mine, asU1())).body.data.products.length, 1, 'and stays gone');
});

test('paging: 12 per page; odd page values mean page 1; empty list still has one page', async () => {
  const products = Array.from({ length: 30 }, (_, i) => prod(3000 + i));
  const w = world({ products, businesses: [biz()], saved: products.map((p) => ({ user: U1, product: p._id, business: oid(500) })) });
  const get = async (page) => (await callHandler(w.ctrl.mine, asU1({ query: { page } }))).body.data;
  assert.equal((await get(undefined)).products.length, 12); assert.equal((await get(undefined)).pages, 3);
  assert.equal((await get('3')).products.length, 6);
  for (const bad of ['abc', '-2', '0', { $gt: '' }, ['2']]) assert.equal((await get(bad)).page, 1, JSON.stringify(bad));
  const empty = (await callHandler(world().ctrl.mine, asU1())).body.data;
  assert.equal(empty.pages, 1); assert.deepEqual(empty.products, []);
});

// ============================================================ cleanup + wiring
test('deleting a product removes it from everyone\'s saved list, and a cleanup failure never blocks the delete', async () => {
  const w = world({
    products: [prod(1)], businesses: [biz()],
    saved: [{ user: U1, product: oid(1), business: oid(500) }, { user: U2, product: oid(1), business: oid(500) }, { user: U2, product: oid(2), business: oid(500) }],
  });
  const products = require('../controllers/productController');
  const out = await callHandler(products.deleteProduct, { businessId: oid(500), params: { id: oid(1) } });
  assert.equal(out.body.success, true);
  assert.deepEqual(w.rows.map((r) => String(r.product)), [oid(2)], 'only the deleted product\'s bookmarks went');
  const w2 = world({ products: [prod(1)], businesses: [biz()], saved: [{ user: U1, product: oid(1), business: oid(500) }], failCleanup: true });
  const out2 = await callHandler(require('../controllers/productController').deleteProduct, { businessId: oid(500), params: { id: oid(1) } });
  assert.equal(out2.body.success, true, 'the product is deleted even though cleanup failed');
});

test('the routes are open to any logged-in person, rate-limited, and ordered so "mine" is not an id', () => {
  const r = read('routes', 'savedProductRoutes.js');
  assert.ok(/router\.use\(protect\)/.test(r) && !/requireBusiness/.test(r));
  assert.ok(/router\.post\('\/:productId', engageLimiter/.test(r) && /router\.delete\('\/:productId', engageLimiter/.test(r));
  const at = (re) => r.search(re);
  assert.ok(at(/router\.get\('\/mine'/) > -1 && at(/router\.get\('\/mine'/) < at(/router\.post\('\/:productId'/) && at(/router\.get\('\/check'/) < at(/router\.post\('\/:productId'/), '"mine" and "check" are registered before the :productId routes');
  assert.ok(/app\.use\("\/api\/saved-products", savedProductRoutes\)/.test(read('app.js')));
  assert.ok(/index\(\{ user: 1, product: 1 \}, \{ unique: true \}\)/.test(read('models', 'SavedProduct.js')), 'duplicates are impossible at the database level');
  const c = read('controllers', 'savedProductController.js');
  assert.ok(!/req\.body/.test(c) && !/req\.query\.(user|buyer)/.test(c), 'identity comes only from the login');
});
