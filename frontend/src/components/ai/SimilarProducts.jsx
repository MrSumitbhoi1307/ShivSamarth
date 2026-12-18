import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";

import { aiSimilar } from "../../api/ai";
import RecommendationRow from "./RecommendationRow";

const SimilarProducts = ({ productId }) => {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    aiSimilar(productId)
      .then((res) => !cancelled && setProducts(res.data.products || []))
      .catch(() => !cancelled && setProducts([]))
      .finally(() => !cancelled && setLoading(false));

    return () => {
      cancelled = true;
    };
  }, [productId]);

  return (
    <RecommendationRow
      title="Similar products"
      subtitle="AI picked these by name, category and price"
      icon={Sparkles}
      products={products}
      loading={loading}
    />
  );
};

export default SimilarProducts;
