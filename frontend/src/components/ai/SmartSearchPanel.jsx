import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Sparkles, Loader2 } from "lucide-react";

import { aiSearch } from "../../api/ai";
import ProductMiniCard from "./ProductMiniCard";

// Shown above the normal results on /products?search=...
// Understands Marathi / Hindi / English sentences, budgets
// ("under 500") and spelling mistakes.

const SmartSearchPanel = ({ query }) => {
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!query || query.trim().length < 2) {
      setResult(null);
      return;
    }

    let cancelled = false;
    setLoading(true);

    aiSearch(query.trim())
      .then((res) => !cancelled && setResult(res.data))
      .catch(() => !cancelled && setResult(null))
      .finally(() => !cancelled && setLoading(false));

    return () => {
      cancelled = true;
    };
  }, [query]);

  if (!query) return null;

  if (loading) {
    return (
      <div className="mb-6 flex items-center gap-2 rounded-2xl border border-green-100 bg-green-50/60 px-4 py-3 text-sm text-green-700">
        <Loader2 size={15} className="animate-spin" />
        AI is understanding your search...
      </div>
    );
  }

  if (!result) return null;

  const { interpretation, products, didYouMean } = result;

  if (products.length === 0 && !didYouMean) return null;

  const chips = [];
  (interpretation.keywords || []).forEach((k) => chips.push(`🔎 ${k}`));
  if (interpretation.minPrice) chips.push(`From ₹${interpretation.minPrice}`);
  if (interpretation.maxPrice) chips.push(`Up to ₹${interpretation.maxPrice}`);
  if (interpretation.sort === "low-to-high") chips.push("Cheapest first");
  if (interpretation.category) chips.push(`📁 ${interpretation.category}`);

  return (
    <section className="mb-8 rounded-2xl border border-green-200 bg-gradient-to-br from-green-50 to-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="flex items-center gap-2 text-sm font-bold text-green-800 sm:text-base">
          <Sparkles size={17} />
          AI Smart Search
        </h2>

        {chips.map((chip) => (
          <span
            key={chip}
            className="rounded-full border border-green-200 bg-white px-2.5 py-0.5 text-xs font-medium text-green-800"
          >
            {chip}
          </span>
        ))}
      </div>

      {didYouMean && products.length === 0 && (
        <p className="mt-3 text-sm text-gray-700">
          Did you mean{" "}
          <Link
            to={`/products?search=${encodeURIComponent(didYouMean)}`}
            className="font-semibold text-green-700 underline"
          >
            {didYouMean}
          </Link>
          ?
        </p>
      )}

      {products.length > 0 && (
        <div className="-mx-1 mt-3 flex gap-3 overflow-x-auto px-1 pb-2">
          {products.map((p) => (
            <ProductMiniCard key={p.id} product={p} />
          ))}
        </div>
      )}
    </section>
  );
};

export default SmartSearchPanel;
