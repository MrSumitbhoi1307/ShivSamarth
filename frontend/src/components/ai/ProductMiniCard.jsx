import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ShoppingCart, Check, Loader2, PackageX } from "lucide-react";

import { useAuth } from "../../context/AuthContext";
import { useCart } from "../../context/CartContext";

// Small product card used by the chatbot, recommendations,
// smart search and cart offers.

const ProductMiniCard = ({ product, compact = false, reason }) => {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const { addToCart } = useCart();

  const [state, setState] = useState("idle"); // idle | adding | added

  const handleAdd = async (e) => {
    e.preventDefault();
    e.stopPropagation();

    if (!isAuthenticated) {
      navigate("/login");
      return;
    }

    setState("adding");
    const result = await addToCart(product.id, 1);

    if (result?.success) {
      setState("added");
      setTimeout(() => setState("idle"), 1800);
    } else {
      setState("idle");
      alert(result?.message || "Unable to add to cart");
    }
  };

  return (
    <Link
      to={`/products/${product.id}`}
      className={`group flex shrink-0 flex-col overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm transition hover:shadow-md ${
        compact ? "w-36" : "w-44 sm:w-48"
      }`}
    >
      <div className={`relative bg-gray-50 ${compact ? "h-24" : "h-32"}`}>
        {product.image ? (
          <img
            src={product.image}
            alt={product.name}
            loading="lazy"
            className="h-full w-full object-cover transition group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-gray-300">
            <PackageX size={26} />
          </div>
        )}

        {product.discountPercent > 0 && (
          <span className="absolute left-1.5 top-1.5 rounded-full bg-green-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
            {product.discountPercent}% OFF
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col p-2.5">
        <p className="line-clamp-2 text-xs font-semibold text-gray-800 sm:text-sm">
          {product.name}
        </p>

        <div className="mt-1 flex items-baseline gap-1.5">
          <span className="text-sm font-bold text-gray-900">
            ₹{product.price}
          </span>
          {product.mrp > product.price && (
            <span className="text-[11px] text-gray-400 line-through">
              ₹{product.mrp}
            </span>
          )}
          <span className="text-[10px] text-gray-400">/{product.unit}</span>
        </div>

        {(reason || product.reason) && !compact && (
          <p className="mt-1 line-clamp-1 text-[11px] text-green-700">
            {reason || product.reason}
          </p>
        )}

        <button
          type="button"
          onClick={handleAdd}
          disabled={!product.inStock || state === "adding"}
          className={`mt-2 flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold transition ${
            !product.inStock
              ? "cursor-not-allowed bg-gray-100 text-gray-400"
              : state === "added"
              ? "bg-green-100 text-green-700"
              : "bg-green-600 text-white hover:bg-green-700"
          }`}
        >
          {!product.inStock ? (
            "Out of stock"
          ) : state === "adding" ? (
            <Loader2 size={13} className="animate-spin" />
          ) : state === "added" ? (
            <>
              <Check size={13} /> Added
            </>
          ) : (
            <>
              <ShoppingCart size={13} /> Add
            </>
          )}
        </button>
      </div>
    </Link>
  );
};

export default ProductMiniCard;
