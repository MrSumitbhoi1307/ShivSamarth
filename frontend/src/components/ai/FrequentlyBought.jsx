import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Users, Loader2, ShoppingCart } from "lucide-react";

import { aiFrequentlyBought } from "../../api/ai";
import { useAuth } from "../../context/AuthContext";
import { useCart } from "../../context/CartContext";
import RecommendationRow from "./RecommendationRow";

// "Customers also bought" (association rules on real orders)
// + one click "add this item and the suggestions" bundle.

const FrequentlyBought = ({ product }) => {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const { addToCart } = useCart();

  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    aiFrequentlyBought(product._id)
      .then((res) => !cancelled && setProducts(res.data.products || []))
      .catch(() => !cancelled && setProducts([]))
      .finally(() => !cancelled && setLoading(false));

    return () => {
      cancelled = true;
    };
  }, [product._id]);

  const bundle = products.filter((p) => p.inStock).slice(0, 3);
  const bundleTotal =
    bundle.reduce((sum, p) => sum + p.price, 0) +
    (product.stockQuantity > 0 ? product.offerPrice : 0);

  const handleAddBundle = async () => {
    if (!isAuthenticated) {
      navigate("/login");
      return;
    }

    setAdding(true);

    if (product.stockQuantity > 0) await addToCart(product._id, 1);
    for (const p of bundle) await addToCart(p.id, 1);

    setAdding(false);
    navigate("/cart");
  };

  return (
    <RecommendationRow
      title="Frequently bought together"
      subtitle="Customers who bought this also bought"
      icon={Users}
      products={products}
      loading={loading}
      action={
        bundle.length > 0 ? (
          <button
            type="button"
            onClick={handleAddBundle}
            disabled={adding}
            className="flex shrink-0 items-center gap-1.5 rounded-full bg-green-600 px-4 py-2 text-xs font-semibold text-white hover:bg-green-700 disabled:opacity-70 sm:text-sm"
          >
            {adding ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <ShoppingCart size={14} />
            )}
            Add all ({bundle.length + 1}) · ₹{bundleTotal}
          </button>
        ) : null
      }
    />
  );
};

export default FrequentlyBought;
