import { useEffect, useState, useCallback } from "react";
import {
  Sparkles,
  RefreshCw,
  Loader2,
  TrendingUp,
  TrendingDown,
  IndianRupee,
  ShoppingCart,
  Receipt,
  PackageX,
  AlertTriangle,
  Target,
} from "lucide-react";

import { aiAdminInsights } from "../../api/ai";

const money = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;

const Change = ({ value }) => {
  if (value === null || value === undefined) {
    return <span className="text-xs text-gray-400">no previous data</span>;
  }

  const up = value >= 0;

  return (
    <span
      className={`inline-flex items-center gap-1 text-xs font-semibold ${
        up ? "text-green-600" : "text-red-600"
      }`}
    >
      {up ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
      {up ? "+" : ""}
      {value}% vs previous 30 days
    </span>
  );
};

const Kpi = ({ icon: Icon, label, value, children, tone = "green" }) => (
  <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
    <div className="flex items-center justify-between">
      <p className="text-sm font-medium text-gray-500">{label}</p>
      <div className={`rounded-xl p-2 ${tone === "red" ? "bg-red-50 text-red-600" : "bg-green-50 text-green-600"}`}>
        <Icon size={18} />
      </div>
    </div>
    <p className="mt-2 text-2xl font-extrabold text-gray-900">{value}</p>
    <div className="mt-1">{children}</div>
  </div>
);

const Card = ({ title, children, className = "" }) => (
  <section className={`rounded-2xl border border-gray-100 bg-white p-5 shadow-sm ${className}`}>
    <h2 className="mb-4 text-base font-bold text-gray-900">{title}</h2>
    {children}
  </section>
);

const Empty = ({ text }) => (
  <p className="rounded-xl bg-gray-50 px-4 py-6 text-center text-sm text-gray-400">{text}</p>
);

// simple SVG bar chart (no chart library needed)
const DailyChart = ({ data }) => {
  const max = Math.max(...data.map((d) => d.revenue), 1);
  const W = 600;
  const H = 150;
  const gap = 4;
  const barW = (W - gap * (data.length - 1)) / data.length;

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H + 22}`} className="w-full" role="img" aria-label="Daily revenue for the last 30 days">
        {data.map((d, i) => {
          const h = Math.max((d.revenue / max) * H, d.revenue > 0 ? 3 : 1);
          return (
            <g key={d.date}>
              <rect
                x={i * (barW + gap)}
                y={H - h}
                width={barW}
                height={h}
                rx="2"
                className={d.revenue > 0 ? "fill-green-500" : "fill-gray-200"}
              >
                <title>{`${d.date}: ${money(d.revenue)} (${d.orders} orders)`}</title>
              </rect>
            </g>
          );
        })}
        <text x="0" y={H + 16} className="fill-gray-400" fontSize="10">
          {data[0]?.date}
        </text>
        <text x={W} y={H + 16} textAnchor="end" className="fill-gray-400" fontSize="10">
          {data[data.length - 1]?.date}
        </text>
      </svg>
    </div>
  );
};

const AdminAIInsights = () => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async (refresh = false) => {
    try {
      if (refresh) setRefreshing(true);
      else setLoading(true);
      setError("");

      const res = await aiAdminInsights(refresh);
      setData(res.data.insights);
    } catch (err) {
      setError(err.response?.data?.message || "Unable to load AI insights.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="animate-spin text-green-600" size={34} />
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6">
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-600">{error}</div>
      </div>
    );
  }

  const { summary, narrative } = data;
  const maxCategory = Math.max(...data.categoryRevenue.map((c) => c.revenue), 1);

  return (
    <div className="space-y-6 p-4 sm:p-6 lg:p-8">
      {/* header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold text-gray-900">
            <Sparkles className="text-green-600" size={24} />
            AI Business Insights
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            Last 30 days · updated {new Date(data.generatedAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
          </p>
        </div>

        <button
          type="button"
          onClick={() => load(true)}
          disabled={refreshing}
          className="flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 shadow-sm hover:bg-gray-50 disabled:opacity-60"
        >
          <RefreshCw size={15} className={refreshing ? "animate-spin" : ""} />
          Refresh
        </button>
      </div>

      {/* AI advice */}
      <section className="rounded-2xl border border-green-200 bg-gradient-to-br from-green-50 to-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-base font-bold text-green-900">{narrative.headline}</h2>
          <span
            className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
              narrative.mode === "ai" ? "bg-green-600 text-white" : "bg-gray-200 text-gray-600"
            }`}
          >
            {narrative.mode === "ai" ? "AI generated" : "Rule based"}
          </span>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {narrative.insights.map((insight) => (
            <div key={insight.title} className="rounded-xl bg-white p-4 shadow-sm">
              <p className="text-sm font-bold text-gray-900">{insight.title}</p>
              <p className="mt-1 text-sm text-gray-600">{insight.detail}</p>
              {insight.action && (
                <p className="mt-2 flex items-start gap-1.5 text-sm font-medium text-green-700">
                  <Target size={14} className="mt-0.5 shrink-0" />
                  {insight.action}
                </p>
              )}
            </div>
          ))}
        </div>

        {narrative.priorities.length > 0 && (
          <div className="mt-4 rounded-xl bg-green-600 p-4 text-white">
            <p className="text-sm font-bold">This week&apos;s top priorities</p>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">
              {narrative.priorities.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ol>
          </div>
        )}
      </section>

      {/* KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon={IndianRupee} label="Revenue (30 days)" value={money(summary.revenue)}>
          <Change value={summary.revenueChangePercent} />
        </Kpi>
        <Kpi icon={ShoppingCart} label="Orders" value={summary.orders}>
          <Change value={summary.ordersChangePercent} />
        </Kpi>
        <Kpi icon={Receipt} label="Average order value" value={money(summary.averageOrderValue)}>
          <span className="text-xs text-gray-400">per order</span>
        </Kpi>
        <Kpi icon={PackageX} label="Money stuck in slow stock" value={money(summary.deadStockValue)} tone="red">
          <span className="text-xs text-gray-400">{summary.outOfStockProducts} products out of stock</span>
        </Kpi>
      </div>

      {/* daily chart + categories */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Daily revenue" className="lg:col-span-2">
          <DailyChart data={data.dailySales} />
        </Card>

        <Card title="Revenue by category">
          {data.categoryRevenue.length === 0 ? (
            <Empty text="No sales yet" />
          ) : (
            <ul className="space-y-3">
              {data.categoryRevenue.map((c) => (
                <li key={c.name}>
                  <div className="flex justify-between text-sm">
                    <span className="font-medium text-gray-700">{c.name}</span>
                    <span className="text-gray-500">{money(c.revenue)}</span>
                  </div>
                  <div className="mt-1 h-2 rounded-full bg-gray-100">
                    <div className="h-2 rounded-full bg-green-500" style={{ width: `${(c.revenue / maxCategory) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* top sellers */}
        <Card title="Top selling products">
          {data.topSellers.length === 0 ? (
            <Empty text="No sales in the last 30 days" />
          ) : (
            <ul className="divide-y divide-gray-100">
              {data.topSellers.map((p, i) => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-green-100 text-xs font-bold text-green-700">
                      {i + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-gray-800">{p.name}</p>
                      <p className="text-xs text-gray-400">{money(p.revenue)} revenue</p>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-bold text-gray-900">{p.units} sold</p>
                    {p.trendPercent !== null && (
                      <p className={`text-xs font-semibold ${p.trendPercent >= 0 ? "text-green-600" : "text-red-600"}`}>
                        {p.trendPercent >= 0 ? "▲" : "▼"} {Math.abs(p.trendPercent)}%
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {/* reorder */}
        <Card title="Restock these (predicted from sales speed)">
          {data.reorder.length === 0 ? (
            <Empty text="Stock levels look healthy 🎉" />
          ) : (
            <ul className="divide-y divide-gray-100">
              {data.reorder.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-gray-800">{p.name}</p>
                    <p className="text-xs text-gray-400">
                      stock {p.stock} · sold {p.soldLast30Days} in 30 days
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        p.urgency === "high" ? "bg-red-100 text-red-700" : "bg-yellow-100 text-yellow-700"
                      }`}
                    >
                      {p.stock === 0 ? "Out of stock" : `${p.daysLeft} days left`}
                    </span>
                    <p className="mt-1 text-xs font-semibold text-gray-600">Order ~{p.suggestedOrderQty}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {/* slow movers */}
        <Card title="Slow movers (no sale in 30 days)">
          {data.slowMovers.length === 0 ? (
            <Empty text="Every product is selling 👍" />
          ) : (
            <ul className="divide-y divide-gray-100">
              {data.slowMovers.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-2.5">
                  <p className="truncate text-sm font-semibold text-gray-800">{p.name}</p>
                  <p className="shrink-0 text-xs text-gray-500">
                    {p.stock} in stock · <span className="font-bold text-red-600">{money(p.tiedUpValue)}</span> tied up
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {/* trends + quality */}
        <Card title="Trends & quality alerts">
          {data.trendingUp.length + data.declining.length + data.lowRated.length === 0 ? (
            <Empty text="Nothing unusual this month" />
          ) : (
            <ul className="space-y-2.5 text-sm">
              {data.trendingUp.map((p) => (
                <li key={`up${p.id}`} className="flex items-center gap-2 text-gray-700">
                  <TrendingUp size={16} className="shrink-0 text-green-600" />
                  <span><b>{p.name}</b> is trending up (+{p.trendPercent}%)</span>
                </li>
              ))}
              {data.declining.map((p) => (
                <li key={`down${p.id}`} className="flex items-center gap-2 text-gray-700">
                  <TrendingDown size={16} className="shrink-0 text-red-600" />
                  <span><b>{p.name}</b> sales are dropping ({p.trendPercent}%)</span>
                </li>
              ))}
              {data.lowRated.map((p) => (
                <li key={`low${p.id}`} className="flex items-center gap-2 text-gray-700">
                  <AlertTriangle size={16} className="shrink-0 text-yellow-600" />
                  <span><b>{p.name}</b> has low rating {p.average}★ ({p.reviews} reviews)</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
};

export default AdminAIInsights;
