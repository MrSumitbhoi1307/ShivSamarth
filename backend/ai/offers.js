// ======================================================
// AI SMART OFFERS  (cart based)
//  - best coupon for the current cart
//  - "add Rs X more to unlock coupon / free delivery"
//  - products that fill the gap cheaply
// Deterministic on purpose: money logic must be exact.
// ======================================================

const Cart = require("../models/Cart");
const { FREE_DELIVERY_THRESHOLD, DELIVERY_FEE } = require("./config");
const {
  getActiveCoupons,
  calculateDiscount,
  describeCoupon,
} = require("./coupons");
const { getCatalog, toView } = require("./catalog");

const round = (n) => Math.round(n * 100) / 100;

/**
 * Pure function (easy to unit test).
 * @param {Array}  items    [{ productId, categoryId, price, quantity }]
 * @param {Array}  coupons  active coupons
 * @param {Array}  catalog  catalogue products (lean)
 */
const buildOffers = ({ items, coupons, catalog }) => {
  const subtotal = round(
    items.reduce((sum, i) => sum + i.price * i.quantity, 0)
  );

  const result = {
    subtotal,
    deliveryFee: 0,
    bestCoupon: null,
    nudges: [],
    suggestedProducts: [],
  };

  if (items.length === 0) return result;

  result.deliveryFee = subtotal < FREE_DELIVERY_THRESHOLD ? DELIVERY_FEE : 0;

  // ---------- 1. best applicable coupon ----------
  let best = null;

  for (const coupon of coupons) {
    const discount = calculateDiscount(coupon, subtotal);
    if (discount > 0 && (!best || discount > best.discount)) {
      best = { coupon, discount };
    }
  }

  if (best) {
    result.bestCoupon = {
      ...describeCoupon(best.coupon),
      discount: best.discount,
      finalAmount: round(subtotal - best.discount),
    };
  }

  // ---------- 2. coupons that are almost unlocked ----------
  let biggestGap = 0;

  for (const coupon of coupons) {
    const min = Number(coupon.minOrderAmount || 0);
    const gap = round(min - subtotal);

    if (gap > 0 && (gap <= 300 || gap <= min * 0.4)) {
      const discountThen = calculateDiscount(coupon, min);
      const currentSaving = best ? best.discount : 0;

      if (discountThen > currentSaving) {
        result.nudges.push({
          type: "coupon",
          code: coupon.code,
          amountNeeded: gap,
          extraSaving: round(discountThen - currentSaving),
          message: `Add ₹${Math.ceil(gap)} more to unlock ${coupon.code} and save ₹${Math.round(discountThen)}`,
        });
        biggestGap = Math.max(biggestGap, gap);
      }
    }
  }

  // ---------- 3. free delivery ----------
  if (subtotal < FREE_DELIVERY_THRESHOLD) {
    const gap = round(FREE_DELIVERY_THRESHOLD - subtotal);

    result.nudges.push({
      type: "free_delivery",
      amountNeeded: gap,
      extraSaving: DELIVERY_FEE,
      message: `Add ₹${Math.ceil(gap)} more for FREE delivery (save ₹${DELIVERY_FEE})`,
    });

    biggestGap = Math.max(biggestGap, gap);
  }

  result.nudges.sort((a, b) => a.amountNeeded - b.amountNeeded);

  // ---------- 4. products that close the gap ----------
  if (result.nudges.length > 0) {
    const nearestGap = result.nudges[0].amountNeeded;
    const inCart = new Set(items.map((i) => i.productId));
    const cartCategories = new Set(items.map((i) => i.categoryId));

    result.suggestedProducts = catalog
      .filter((p) => p.stockQuantity > 0 && !inCart.has(String(p._id)))
      .map((p) => {
        const price = Number(p.offerPrice);
        // price close to (but not below) the gap is best
        const overshoot = Math.max(price - nearestGap, 0);
        const closes = price >= nearestGap ? 1 : price / nearestGap;
        const sameCategory = cartCategories.has(String(p.category?._id || p.category))
          ? 0.3
          : 0;
        const discountBonus =
          p.actualPrice > p.offerPrice
            ? Math.min((p.actualPrice - p.offerPrice) / p.actualPrice, 0.5)
            : 0;

        return {
          p,
          score: closes + sameCategory + discountBonus - overshoot / 1000,
        };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 4)
      .map((x) => toView(x.p));
  }

  return result;
};

const getCartOffers = async (userId) => {
  const cart = await Cart.findOne({ user: userId })
    .populate("items.product")
    .lean();

  const items = (cart?.items || [])
    .filter((i) => i.product && i.product.isActive !== false)
    .map((i) => ({
      productId: String(i.product._id),
      categoryId: String(i.product.category),
      price: Number(i.product.offerPrice),
      quantity: i.quantity,
    }));

  const [coupons, catalog] = await Promise.all([
    getActiveCoupons(),
    getCatalog(),
  ]);

  return buildOffers({ items, coupons, catalog });
};

module.exports = { buildOffers, getCartOffers };
