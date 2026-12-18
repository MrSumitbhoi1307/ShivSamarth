import ProductMiniCard from "./ProductMiniCard";

// Horizontal scrolling row with a loading skeleton.
// Renders nothing when there is nothing to show.

const RecommendationRow = ({
  title,
  subtitle,
  products,
  loading,
  icon: Icon,
  action,
}) => {
  if (!loading && (!products || products.length === 0)) return null;

  return (
    <section className="mt-8">
      <div className="mb-3 flex items-end justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-gray-900 sm:text-xl">
            {Icon && <Icon size={19} className="text-green-600" />}
            {title}
          </h2>
          {subtitle && (
            <p className="mt-0.5 text-xs text-gray-500 sm:text-sm">{subtitle}</p>
          )}
        </div>
        {action}
      </div>

      <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-2">
        {loading
          ? Array.from({ length: 5 }).map((_, i) => (
              <div
                key={i}
                className="h-56 w-44 shrink-0 animate-pulse rounded-xl bg-gray-100 sm:w-48"
              />
            ))
          : products.map((p) => <ProductMiniCard key={p.id} product={p} />)}
      </div>
    </section>
  );
};

export default RecommendationRow;
