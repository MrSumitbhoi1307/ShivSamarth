import { useEffect, useState } from "react";
import { Sparkles, RotateCcw, Flame } from "lucide-react";

import { aiForYou, aiPopular } from "../../api/ai";
import { useAuth } from "../../context/AuthContext";
import RecommendationRow from "./RecommendationRow";

// Home page: personalised for logged-in customers,
// popular products for guests / new customers.

const ForYouSection = () => {
  const { isAuthenticated, loading: authLoading } = useAuth();

  const [data, setData] = useState({ buyAgain: [], recommended: [], personalised: false });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (authLoading) return;

    let cancelled = false;
    setLoading(true);

    const request = isAuthenticated
      ? aiForYou().then((res) => res.data)
      : aiPopular().then((res) => ({
          personalised: false,
          buyAgain: [],
          recommended: res.data.products || [],
        }));

    request
      .then((d) => !cancelled && setData(d))
      .catch(() => !cancelled && setData({ buyAgain: [], recommended: [], personalised: false }))
      .finally(() => !cancelled && setLoading(false));

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, authLoading]);

  return (
    <div className="mx-auto max-w-7xl px-6 pb-8 lg:px-8">
      <RecommendationRow
        title="Buy it again"
        subtitle="Your regular items, one tap away"
        icon={RotateCcw}
        products={data.buyAgain}
        loading={false}
      />

      <RecommendationRow
        title={data.personalised ? "Recommended for you" : "Popular this month"}
        subtitle={
          data.personalised
            ? "Picked by AI from your shopping history"
            : "What other customers love"
        }
        icon={data.personalised ? Sparkles : Flame}
        products={data.recommended}
        loading={loading}
      />
    </div>
  );
};

export default ForYouSection;
