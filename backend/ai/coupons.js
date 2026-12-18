// ======================================================
// COUPON HELPERS (same maths as couponController.applyCoupon)
// ======================================================

const Coupon = require("../models/Coupon");

const getActiveCoupons = async () => {
  const now = new Date();

  const coupons = await Coupon.find({
    isActive: true,
    startDate: { $lte: now },
    expiryDate: { $gte: now },
  }).lean();

  return coupons.filter(
    (c) =>
      c.usageLimit === null ||
      c.usageLimit === undefined ||
      c.usedCount < c.usageLimit
  );
};

const calculateDiscount = (coupon, amount) => {
  if (amount < Number(coupon.minOrderAmount || 0)) return 0;

  let discount = 0;

  if (coupon.discountType === "percentage") {
    discount = (amount * Number(coupon.discountValue)) / 100;
  } else if (coupon.discountType === "fixed") {
    discount = Number(coupon.discountValue);
  }

  if (
    coupon.maxDiscount !== null &&
    coupon.maxDiscount !== undefined &&
    discount > Number(coupon.maxDiscount)
  ) {
    discount = Number(coupon.maxDiscount);
  }

  if (discount > amount) discount = amount;

  return Math.round(discount * 100) / 100;
};

const describeCoupon = (coupon) => ({
  code: coupon.code,
  description: coupon.description || "",
  discountType: coupon.discountType,
  discountValue: coupon.discountValue,
  minOrderAmount: coupon.minOrderAmount || 0,
  maxDiscount: coupon.maxDiscount ?? null,
  expiryDate: coupon.expiryDate,
});

module.exports = { getActiveCoupons, calculateDiscount, describeCoupon };
