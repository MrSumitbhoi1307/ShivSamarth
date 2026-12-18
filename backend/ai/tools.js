// ======================================================
// CHATBOT TOOLS  (LLM function calling)
// ------------------------------------------------------
// The model can NOT see the database directly. It can only
// call these functions, and every function reads REAL data.
// That is what prevents invented prices / stock.
//
// SECURITY: user identity always comes from the verified JWT
// (ctx.userId). It is never taken from model arguments, so a
// prompt-injection cannot read another customer's orders.
// ======================================================

const mongoose = require("mongoose");
const Order = require("../models/Order");
const Cart = require("../models/Cart");
const Product = require("../models/Product");

const { searchProducts, getProductById, toView } = require("./catalog");
const { parseQuery } = require("./queryParser");
const { getActiveCoupons, describeCoupon } = require("./coupons");
const { getCartOffers } = require("./offers");
const { FREE_DELIVERY_THRESHOLD, DELIVERY_FEE } = require("./config");

// ------------------------------------------------------
// Function declarations sent to Gemini
// ------------------------------------------------------

const declarations = [
  {
    name: "search_products",
    description:
      "Search the shop catalogue. Use it whenever the customer asks about a product, price, budget, availability or wants suggestions. Returns real products with price and stock.",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description:
            "Product words, translated to simple English if the customer wrote Marathi/Hindi (e.g. 'soap', 'rice', 'sugar'). Leave empty to list generally.",
        },
        max_price: { type: "number", description: "Maximum price in rupees" },
        min_price: { type: "number", description: "Minimum price in rupees" },
        sort: {
          type: "string",
          enum: ["relevance", "low-to-high", "high-to-low"],
        },
      },
    },
  },
  {
    name: "get_product_details",
    description: "Get full details (price, MRP, discount, unit, stock) of ONE product by its id.",
    parameters: {
      type: "object",
      properties: { product_id: { type: "string" } },
      required: ["product_id"],
    },
  },
  {
    name: "get_active_coupons",
    description: "List the coupons / offers that are valid right now.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "get_store_info",
    description:
      "Delivery charges, free-delivery limit, payment methods and the cancellation / return policy.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "get_my_orders",
    description:
      "Recent orders of the logged-in customer with status. Only works when the customer is logged in.",
    parameters: {
      type: "object",
      properties: { limit: { type: "number", description: "1 to 5" } },
    },
  },
  {
    name: "get_order_status",
    description:
      "Status of one order of the logged-in customer by order number (like SS-1700000000000-123456).",
    parameters: {
      type: "object",
      properties: { order_number: { type: "string" } },
      required: ["order_number"],
    },
  },
  {
    name: "get_my_cart",
    description:
      "Current cart of the logged-in customer with total, best coupon and savings tips.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "add_to_cart",
    description:
      "Add a product to the logged-in customer's cart. Use only after the customer clearly asked to add/buy it. product_id must come from a previous search result.",
    parameters: {
      type: "object",
      properties: {
        product_id: { type: "string" },
        quantity: { type: "number", description: "1 to 20, default 1" },
      },
      required: ["product_id"],
    },
  },
];

const LOGIN_REQUIRED = {
  error: "login_required",
  message: "The customer is not logged in. Ask them to login first.",
};

// ------------------------------------------------------
// Executors  (ctx = { userId, collected })
// ------------------------------------------------------

const executors = {
  async search_products(args, ctx) {
    const parsed = parseQuery(args.query || "");

    const filters = {
      keywords: parsed.keywords,
      maxPrice: Number(args.max_price) > 0 ? Number(args.max_price) : parsed.maxPrice,
      minPrice: Number(args.min_price) > 0 ? Number(args.min_price) : parsed.minPrice,
      sort:
        args.sort === "low-to-high" || args.sort === "high-to-low"
          ? args.sort
          : parsed.sort,
    };

    const products = await searchProducts(filters, { limit: 6 });

    for (const p of products) ctx.collected.set(p.id, p);

    return {
      count: products.length,
      products,
      note:
        products.length === 0
          ? "No matching product in the shop. Say so honestly; do not invent products."
          : undefined,
    };
  },

  async get_product_details(args, ctx) {
    if (!mongoose.isValidObjectId(args.product_id)) {
      return { error: "invalid_product_id" };
    }

    const product = await getProductById(args.product_id);
    if (!product) return { error: "product_not_found" };

    const view = toView(product);
    ctx.collected.set(view.id, view);

    return { ...view, description: (product.description || "").slice(0, 400) };
  },

  async get_active_coupons() {
    const coupons = await getActiveCoupons();
    return { count: coupons.length, coupons: coupons.map(describeCoupon) };
  },

  async get_store_info() {
    return {
      deliveryFee: DELIVERY_FEE,
      freeDeliveryAbove: FREE_DELIVERY_THRESHOLD,
      paymentMethods: ["Cash on Delivery (COD)", "Online payment"],
      cancellationPolicy:
        "An order can be cancelled by the customer only while its status is Pending (from the My Orders page). After it is Confirmed or Shipped it cannot be cancelled online; contact customer care.",
      returnPolicy:
        "For damaged, wrong or expired items contact customer care from the Support page as soon as the order is delivered.",
    };
  },

  async get_my_orders(args, ctx) {
    if (!ctx.userId) return LOGIN_REQUIRED;

    const limit = Math.min(Math.max(Number(args.limit) || 3, 1), 5);

    const orders = await Order.find({ user: ctx.userId })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();

    return {
      count: orders.length,
      orders: orders.map(summariseOrder),
    };
  },

  async get_order_status(args, ctx) {
    if (!ctx.userId) return LOGIN_REQUIRED;

    const orderNumber = String(args.order_number || "").trim().slice(0, 60);

    // filter by BOTH order number and the logged-in user
    const order = await Order.findOne({
      orderNumber,
      user: ctx.userId,
    }).lean();

    if (!order) {
      return { error: "order_not_found", message: "No order with that number for this customer." };
    }

    return summariseOrder(order);
  },

  async get_my_cart(args, ctx) {
    if (!ctx.userId) return LOGIN_REQUIRED;

    const cart = await Cart.findOne({ user: ctx.userId })
      .populate("items.product", "name offerPrice unit stockQuantity")
      .lean();

    const items = (cart?.items || [])
      .filter((i) => i.product)
      .map((i) => ({
        name: i.product.name,
        quantity: i.quantity,
        unitPrice: i.product.offerPrice,
        lineTotal: i.product.offerPrice * i.quantity,
      }));

    if (items.length === 0) return { empty: true };

    const offers = await getCartOffers(ctx.userId);

    return {
      items,
      subtotal: offers.subtotal,
      deliveryFee: offers.deliveryFee,
      bestCoupon: offers.bestCoupon,
      tips: offers.nudges.map((n) => n.message),
    };
  },

  async add_to_cart(args, ctx) {
    if (!ctx.userId) return LOGIN_REQUIRED;

    if (!mongoose.isValidObjectId(args.product_id)) {
      return { error: "invalid_product_id" };
    }

    const quantity = Math.min(Math.max(Math.floor(Number(args.quantity) || 1), 1), 20);

    const product = await Product.findOne({
      _id: args.product_id,
      isActive: true,
    });

    if (!product) return { error: "product_not_found" };

    let cart = await Cart.findOne({ user: ctx.userId });
    if (!cart) cart = new Cart({ user: ctx.userId, items: [] });

    const existing = cart.items.find(
      (i) => String(i.product) === String(product._id)
    );

    const newQuantity = (existing?.quantity || 0) + quantity;

    if (newQuantity > product.stockQuantity) {
      return {
        error: "not_enough_stock",
        message: `Only ${product.stockQuantity} available in stock.`,
      };
    }

    if (existing) existing.quantity = newQuantity;
    else cart.items.push({ product: product._id, quantity });

    await cart.save();

    ctx.actions.add("cart_updated");

    return {
      success: true,
      added: product.name,
      quantityInCart: newQuantity,
      lineTotal: product.offerPrice * newQuantity,
    };
  },
};

function summariseOrder(order) {
  return {
    orderNumber: order.orderNumber,
    status: order.status,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    totalAmount: order.totalAmount,
    placedOn: order.createdAt,
    deliveredAt: order.deliveredAt || null,
    cancellationReason: order.cancellationReason || undefined,
    items: order.items.map((i) => `${i.name} x ${i.quantity}`),
    canBeCancelled: order.status === "Pending",
  };
}

/**
 * Runs one tool call safely. Errors are returned to the model
 * as data so the conversation never crashes.
 */
const runTool = async (name, args, ctx) => {
  const executor = executors[name];

  if (!executor) return { error: `unknown_tool: ${name}` };

  try {
    return await executor(args || {}, ctx);
  } catch (error) {
    console.error(`AI tool "${name}" failed:`, error.message);
    return { error: "tool_failed", message: "Could not fetch this information right now." };
  }
};

module.exports = { declarations, runTool, executors };
