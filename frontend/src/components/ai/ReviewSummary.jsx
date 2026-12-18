import { useEffect, useState } from "react";
import { Sparkles, ThumbsUp, ThumbsDown, AlertCircle } from "lucide-react";

import { aiReviewSummary } from "../../api/ai";

const SENTIMENT = {
  positive: "bg-green-100 text-green-700",
  mixed: "bg-yellow-100 text-yellow-700",
  negative: "bg-red-100 text-red-700",
};

// AI summary of all customer reviews (pros, cons, complaints).
// Re-fetched when the number of reviews changes.

const ReviewSummary = ({ productId, reviewCount }) => {
  const [data, setData] = useState(null);

  useEffect(() => {
    if (!reviewCount || reviewCount < 3) {
      setData(null);
      return;
    }

    let cancelled = false;

    aiReviewSummary(productId)
      .then((res) => !cancelled && setData(res.data))
      .catch(() => !cancelled && setData(null));

    return () => {
      cancelled = true;
    };
  }, [productId, reviewCount]);

  const analysis = data?.analysis;
  if (!analysis) return null;

  return (
    <div className="mt-5 rounded-xl border border-green-100 bg-green-50/60 p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold text-gray-900">
          <Sparkles size={16} className="text-green-600" />
          AI review summary
        </h3>
        <span
          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${
            SENTIMENT[analysis.sentiment] || SENTIMENT.mixed
          }`}
        >
          {analysis.sentiment}
        </span>
        <span className="text-[11px] text-gray-400">
          based on {data.stats.count} reviews
        </span>
      </div>

      <p className="mt-2 text-sm text-gray-700">{analysis.summary}</p>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {analysis.pros.length > 0 && (
          <div>
            <p className="mb-1 flex items-center gap-1.5 text-xs font-bold text-green-700">
              <ThumbsUp size={13} /> What customers like
            </p>
            <ul className="space-y-0.5 text-sm text-gray-700">
              {analysis.pros.map((p) => (
                <li key={p}>• {p}</li>
              ))}
            </ul>
          </div>
        )}

        {analysis.cons.length > 0 && (
          <div>
            <p className="mb-1 flex items-center gap-1.5 text-xs font-bold text-red-600">
              <ThumbsDown size={13} /> What to watch out for
            </p>
            <ul className="space-y-0.5 text-sm text-gray-700">
              {analysis.cons.map((c) => (
                <li key={c}>• {c}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {analysis.commonComplaints.length > 0 && (
        <p className="mt-3 flex items-start gap-1.5 text-xs text-gray-600">
          <AlertCircle size={13} className="mt-0.5 shrink-0 text-yellow-600" />
          Common complaints: {analysis.commonComplaints.join("; ")}
        </p>
      )}
    </div>
  );
};

export default ReviewSummary;
