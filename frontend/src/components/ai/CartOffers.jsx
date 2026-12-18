import { useEffect, useState } from "react";
import { Sparkles, TicketPercent, Truck, Copy, Check } from "lucide-react";

import { aiCartOffers } from "../../api/ai";
import { useCart } from "../../context/CartContext";
import ProductMiniCard from "./ProductMiniCard";

// Smart offers for the current cart: best coupon, "add Rs X more"
// tips and products that close the gap.

const CartOffers = () => {
  const { cart } = useCart();
  const [offers, setOffers] = useState(null);
  const [copied, setCopied] = useState(false);

  // re-run whenever the cart content changes
  const signature = (cart?.items || [])
    .map((i) => `${i.product?._id}:${i.quantity}`)
    .join("|");

  useEffect(() => {
    if (!signature) {
      setOffers(null);
      return;
    }

    let cancelled = false;

    aiCartOffers()
      .then((res) => !cancelled && setOffers(res.data))
      .catch(() => !cancelled && setOffers(null));

    return () => {
      cancelled = true;
    };
  }, [signature]);

  if (!offers || (!offers.bestCoupon && offers.nudges.length === 0)) {
    return null;
  }

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(offers.bestCoupon.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard not available */
    }
  };

  return (
    <div className="rounded-2xl border border-green-200 bg-gradient-to-br from-green-50 to-white p-4 sm:p-5">
      <h3 className="flex items-center gap-2 text-sm font-bold text-green-800 sm:text-base">
        <Sparkles size={17} />
        Smart savings for your cart
      </h3>

      {offers.bestCoupon && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white p-3 shadow-sm">
          <div className="flex items-center gap-3">
            <TicketPercent className="text-green-600" size={22} />
            <div>
              <p className="text-sm font-semibold text-gray-900">
                Use <span className="font-mono">{offers.bestCoupon.code}</span> and save ₹
                {Math.round(offers.bestCoupon.discount)}
              </p>
              <p className="text-xs text-gray-500">
                Best coupon for this cart · pay ₹{Math.round(offers.bestCoupon.finalAmount)}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={copyCode}
            className="flex items-center gap-1.5 rounded-lg border border-green-300 px-3 py-1.5 text-xs font-semibold text-green-700 hover:bg-green-50"
          >
            {copied ? <Check size={13} /> : <Copy size={13} />}
            {copied ? "Copied" : "Copy code"}
          </button>
        </div>
      )}

      {offers.nudges.slice(0, 2).map((nudge, i) => (
        <p
          key={i}
          className="mt-2.5 flex items-start gap-2 text-sm text-gray-700"
        >
          {nudge.type === "free_delivery" ? (
            <Truck size={16} className="mt-0.5 shrink-0 text-green-600" />
          ) : (
            <TicketPercent size={16} className="mt-0.5 shrink-0 text-green-600" />
          )}
          {nudge.message}
        </p>
      ))}

      {offers.suggestedProducts.length > 0 && (
        <div className="mt-3">
          <p className="mb-2 text-xs font-semibold text-gray-500">
            Quick add to reach it
          </p>
          <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-1">
            {offers.suggestedProducts.map((p) => (
              <ProductMiniCard key={p.id} product={p} compact />
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default CartOffers;
