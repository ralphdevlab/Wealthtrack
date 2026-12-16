"use client";

import { useEffect, useRef, useState } from "react";
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from "recharts";
import { useRouter } from "next/navigation";
import { fetchResilient } from "./lib/fetchResilient";
import { DashboardSkeleton, InsightsSkeleton } from "./components/Skeletons";
import { useCountUp } from "./components/CountUp";
import Modal from "./components/Modal";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  MenuIcon,
  PlusIcon,
  SparklesIcon,
  SpinnerIcon,
  TrashIcon,
} from "./components/Icons";

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080";

// Allocation slices: blues of different lightness so neighbours stay
// distinguishable, plus labels in the legend so color is never the only cue.
const SLICE_COLORS = ["#185FA5", "#378ADD", "#7EB6EA", "#0E3F70", "#9FB8CC", "#5BA3E8"];

type HoldingPerformance = {
  id: number;
  ticker: string;
  companyName: string;
  shares: number;
  avgCostBasis: number;
  currentPrice: number;
  marketValue: number;
  totalCost: number;
  gainLoss: number;
  gainLossPercent: number;
};

const fmt = (n: number) =>
  n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const signed = (n: number) => `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(2)}%`;

const inputClass =
  "mt-1 w-full rounded-lg border border-gray-300 bg-surface px-3 py-2.5 text-base sm:text-sm " +
  "transition-[border-color,box-shadow] duration-150 " +
  "focus:border-brand-500 focus:outline-none focus:ring-3 focus:ring-brand-500/20";

const primaryButton =
  "press inline-flex items-center justify-center gap-2 rounded-lg bg-brand-700 px-4 py-2.5 text-sm font-medium text-white " +
  "hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50 " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500";

const secondaryButton =
  "press inline-flex items-center justify-center rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-medium text-gray-700 " +
  "hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500";

const dangerButton =
  "press inline-flex items-center justify-center rounded-lg bg-loss px-4 py-2.5 text-sm font-medium text-white " +
  "hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50 " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-loss";

const card = "rounded-xl border border-line bg-surface";

function Field({
  id,
  label,
  children,
}: {
  id: string;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="text-xs font-medium text-gray-600">
        {label}
      </label>
      {children}
    </div>
  );
}

export default function Dashboard() {
  const [holdings, setHoldings] = useState<HoldingPerformance[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [insight, setInsight] = useState("");
  const [insightLoading, setInsightLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<HoldingPerformance | null>(null);
  const [deleting, setDeleting] = useState(false);
  const router = useRouter();
  const [portfolioId, setPortfolioId] = useState<number | null>(null);
  const [userName, setUserName] = useState("");
  const [needsPortfolio, setNeedsPortfolio] = useState(false);
  const [newPortfolioName, setNewPortfolioName] = useState("");
  const [creatingPortfolio, setCreatingPortfolio] = useState(false);
  const [portfolioError, setPortfolioError] = useState("");
  const [showDeleteAccount, setShowDeleteAccount] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [wakingUp, setWakingUp] = useState(false);
  const [loadError, setLoadError] = useState(false);

  // Form fields
  const [ticker, setTicker] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [shares, setShares] = useState("");
  const [avgCostBasis, setAvgCostBasis] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  // Ticker autocomplete
  const [suggestions, setSuggestions] = useState<{ symbol: string; description: string }[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [activeSuggestion, setActiveSuggestion] = useState(-1);
  const searchDebounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  const getAuthHeaders = () => {
    const token = typeof window !== "undefined" ? localStorage.getItem("token") : null;
    return {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    };
  };

  const loadDashboard = async () => {
    const token = localStorage.getItem("token");
    if (!token) {
      router.push("/login");
      return;
    }

    try {
      // Get the user's portfolios
      const res = await fetchResilient(
        `${API}/api/portfolios/me`,
        { headers: getAuthHeaders() },
        {
          onStatusChange: (status) => {
            setWakingUp(status === "waking");
          },
        }
      );

      if (res.status === 401 || res.status === 403) {
        // Token invalid/expired — back to login
        localStorage.removeItem("token");
        router.push("/login");
        return;
      }

      setUserName(localStorage.getItem("firstName") || "");
      const portfolios = await res.json();

      if (!portfolios || portfolios.length === 0) {
        // No portfolio yet — show the create prompt
        setNeedsPortfolio(true);
        setLoading(false);
        return;
      }

      const pid = portfolios[0].id;
      setPortfolioId(pid);
      loadHoldings(pid);
    } catch {
      setWakingUp(false);
      setLoadError(true);
      setLoading(false);
    }
  };

  const retryLoad = () => {
    setLoadError(false);
    setLoading(true);
    loadDashboard();
  };

  const handleCreatePortfolio = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!newPortfolioName.trim()) {
      setPortfolioError("Give your portfolio a name.");
      return;
    }
    setPortfolioError("");
    setCreatingPortfolio(true);
    try {
      const res = await fetch(`${API}/api/portfolios`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({ name: newPortfolioName.trim() }),
      });
      if (!res.ok) throw new Error();
      const portfolio = await res.json();
      setNeedsPortfolio(false);
      setPortfolioId(portfolio.id);
      setLoading(true);
      loadHoldings(portfolio.id);
    } catch {
      setPortfolioError("Couldn't create the portfolio. Please try again.");
    }
    setCreatingPortfolio(false);
  };

  const loadHoldings = (pid: number) => {
    fetch(`${API}/api/portfolios/${pid}/performance`, {
      headers: getAuthHeaders(),
    })
      .then((res) => res.json())
      .then((data) => {
        setHoldings(data);
        setLoading(false);
      })
      .catch(() => setLoading(false));

    setInsightLoading(true);
    fetch(`${API}/api/portfolios/${pid}/insights`, {
      headers: getAuthHeaders(),
    })
      .then((res) => res.json())
      .then((data) => {
        setInsight(data.insight);
        setInsightLoading(false);
      })
      .catch(() => {
        setInsight("");
        setInsightLoading(false);
      });
  };

  // Fetch the dashboard once on mount. State is only set after the network
  // call resolves, so this doesn't cause cascading synchronous renders.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadDashboard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Escape closes the mobile drawer
  useEffect(() => {
    if (!sidebarOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSidebarOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [sidebarOpen]);

  const resetAddForm = () => {
    setTicker("");
    setCompanyName("");
    setShares("");
    setAvgCostBasis("");
    setError("");
    setSuggestions([]);
    setShowSuggestions(false);
    setActiveSuggestion(-1);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!ticker || !companyName || !shares || !avgCostBasis) {
      setError("Please fill in all fields.");
      return;
    }
    if (parseFloat(shares) <= 0) {
      setError("Shares must be more than 0.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`${API}/api/holdings`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          ticker,
          companyName,
          shares: parseFloat(shares),
          avgCostBasis: parseFloat(avgCostBasis),
          portfolioId: portfolioId,
        }),
      });

      if (!res.ok) {
        setError("Couldn't add this holding. Check the values and try again.");
        setSubmitting(false);
        return;
      }

      resetAddForm();
      setShowModal(false);
      if (portfolioId) loadHoldings(portfolioId);
    } catch {
      setError("Couldn't reach the server. Please try again.");
    }
    setSubmitting(false);
  };

  const handleTickerChange = (value: string) => {
    const upper = value.toUpperCase();
    setTicker(upper);
    setActiveSuggestion(-1);

    if (searchDebounce.current) clearTimeout(searchDebounce.current);

    if (upper.trim().length < 1) {
      setSuggestions([]);
      setShowSuggestions(false);
      return;
    }

    searchDebounce.current = setTimeout(async () => {
      try {
        const res = await fetch(`${API}/api/market/search?q=${encodeURIComponent(upper)}`, {
          headers: getAuthHeaders(),
        });
        if (!res.ok) return;
        const results = await res.json();
        setSuggestions(results);
        setShowSuggestions(true);
      } catch {
        // autocomplete is best-effort
      }
    }, 300);
  };

  const handleSelectSuggestion = (suggestion: { symbol: string; description: string }) => {
    setTicker(suggestion.symbol);
    setCompanyName(suggestion.description);
    setSuggestions([]);
    setShowSuggestions(false);
    setActiveSuggestion(-1);
  };

  // Arrow keys + Enter pick a suggestion without the mouse
  const handleTickerKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showSuggestions || suggestions.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveSuggestion((i) => (i + 1) % suggestions.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveSuggestion((i) => (i <= 0 ? suggestions.length - 1 : i - 1));
    } else if (e.key === "Enter" && activeSuggestion >= 0) {
      e.preventDefault();
      handleSelectSuggestion(suggestions[activeSuggestion]);
    } else if (e.key === "Escape") {
      e.stopPropagation();
      setShowSuggestions(false);
    }
  };

  const closeAddModal = () => {
    setShowModal(false);
    resetAddForm();
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await fetch(`${API}/api/holdings/${deleteTarget.id}`, {
        method: "DELETE",
        headers: getAuthHeaders(),
      });
      setDeleteTarget(null);
      if (portfolioId) loadHoldings(portfolioId);
    } catch {
      // keep the dialog open so the user can retry
    }
    setDeleting(false);
  };

  const handleLogout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("firstName");
    router.push("/login");
  };

  const handleDeleteAccount = async () => {
    setDeletingAccount(true);
    try {
      await fetch(`${API}/api/users/me`, {
        method: "DELETE",
        headers: getAuthHeaders(),
      });
      localStorage.removeItem("token");
      localStorage.removeItem("firstName");
      router.push("/login");
    } catch {
      setDeletingAccount(false);
    }
  };

  const totalValue = holdings.reduce((sum, h) => sum + h.marketValue, 0);
  const totalCost = holdings.reduce((sum, h) => sum + h.totalCost, 0);
  const totalGain = totalValue - totalCost;
  const totalGainPercent = totalCost > 0 ? (totalGain / totalCost) * 100 : 0;
  const displayedTotalValue = useCountUp(totalValue);
  const isUp = totalGain >= 0;

  const best = holdings.length ? [...holdings].sort((a, b) => b.gainLossPercent - a.gainLossPercent)[0] : null;
  const worst = holdings.length ? [...holdings].sort((a, b) => a.gainLossPercent - b.gainLossPercent)[0] : null;

  const allocationSummary = holdings
    .map((h) => `${h.ticker} ${totalValue > 0 ? ((h.marketValue / totalValue) * 100).toFixed(1) : 0}%`)
    .join(", ");

  const navLink =
    "press flex items-center rounded-lg px-3 py-2.5 text-sm font-medium transition-colors " +
    "focus-visible:outline-2 focus-visible:outline-brand-500";

  return (
    <div className="min-h-dvh bg-canvas">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-brand-700 focus:shadow"
      >
        Skip to content
      </a>

      {/* Mobile top bar */}
      <header className="fixed inset-x-0 top-0 z-40 flex h-14 items-center justify-between border-b border-line bg-surface px-2 md:hidden">
        <button
          onClick={() => setSidebarOpen(true)}
          aria-label="Open menu"
          aria-expanded={sidebarOpen}
          aria-controls="sidebar"
          className="press grid h-11 w-11 place-items-center rounded-lg text-gray-600 hover:bg-brand-50 hover:text-brand-700"
        >
          <MenuIcon size={22} />
        </button>
        <div className="text-base font-semibold text-brand-700">WealthTrack</div>
        <div className="w-11" aria-hidden="true" />
      </header>

      {/* Mobile drawer overlay */}
      <div
        className={`fixed inset-0 z-40 bg-black/40 transition-opacity duration-200 md:hidden ${
          sidebarOpen ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
        onClick={() => setSidebarOpen(false)}
        aria-hidden="true"
      />

      {/* Sidebar */}
      <aside
        id="sidebar"
        className={`drawer fixed inset-y-0 left-0 z-50 flex w-[200px] flex-col border-r border-line bg-surface transition-transform duration-300 ease-[var(--ease-drawer)] md:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="px-5 py-6">
          <div className="text-lg font-semibold text-brand-700">WealthTrack</div>
        </div>

        <nav aria-label="Dashboard sections" className="flex-1 space-y-1 px-3">
          <a href="#top" onClick={() => setSidebarOpen(false)} aria-current="page" className={`${navLink} bg-brand-50 text-brand-700`}>
            Dashboard
          </a>
          <a href="#holdings" onClick={() => setSidebarOpen(false)} className={`${navLink} text-gray-600 hover:bg-brand-50 hover:text-brand-700`}>
            Holdings
          </a>
          <a href="#insights" onClick={() => setSidebarOpen(false)} className={`${navLink} text-gray-600 hover:bg-brand-50 hover:text-brand-700`}>
            AI insights
          </a>
        </nav>

        <div className="space-y-1 border-t border-line px-3 py-4">
          <button
            onClick={() => { setSidebarOpen(false); handleLogout(); }}
            className={`${navLink} w-full text-gray-600 hover:bg-brand-50 hover:text-brand-700`}
          >
            Log out
          </button>
          <button
            onClick={() => { setSidebarOpen(false); setShowDeleteAccount(true); }}
            className={`${navLink} w-full text-gray-500 hover:bg-loss-bg hover:text-loss`}
          >
            Delete account
          </button>
        </div>
      </aside>

      {/* Main content */}
      <main id="main" className="px-4 pb-10 pt-20 sm:px-6 md:ml-[200px] md:p-8">
        <div className="mx-auto max-w-5xl" id="top">
          {/* Top bar */}
          <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-xl font-semibold text-gray-900 text-balance">
              {userName ? `Welcome back, ${userName}` : "Your portfolio"}
            </h1>
            {!needsPortfolio && !loading && !loadError && (
              <button onClick={() => setShowModal(true)} className={primaryButton}>
                <PlusIcon size={16} />
                Add holding
              </button>
            )}
          </div>

          {wakingUp && (
            <div role="status" className="mb-6 flex items-center gap-3 rounded-lg border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-brand-700">
              <SpinnerIcon className="flex-shrink-0" />
              Waking up the server. This can take up to a minute.
            </div>
          )}

          {loadError ? (
            <div className={`${card} mx-auto mt-12 max-w-md p-8 text-center`} role="alert">
              <div className="mb-2 text-lg font-semibold text-gray-900">Couldn&apos;t reach the server</div>
              <div className="mb-5 text-sm text-gray-600">Please try again in a moment.</div>
              <button onClick={retryLoad} className={primaryButton}>
                Try again
              </button>
            </div>
          ) : loading ? (
            <DashboardSkeleton />
          ) : needsPortfolio ? (
            <form onSubmit={handleCreatePortfolio} className={`${card} mx-auto mt-12 max-w-md p-8 text-center`} noValidate>
              <h2 className="mb-2 text-lg font-semibold text-gray-900">Create your first portfolio</h2>
              <p className="mb-5 text-sm text-gray-600">
                Give it a name to get started, like &ldquo;Brokerage&rdquo; or &ldquo;Retirement.&rdquo;
              </p>
              <label htmlFor="portfolio-name" className="sr-only">Portfolio name</label>
              <input
                id="portfolio-name"
                value={newPortfolioName}
                onChange={(e) => setNewPortfolioName(e.target.value)}
                placeholder="My portfolio"
                aria-invalid={!!portfolioError}
                aria-describedby={portfolioError ? "portfolio-error" : undefined}
                className={`${inputClass} mb-3 text-left`}
              />
              {portfolioError && (
                <p id="portfolio-error" role="alert" className="mb-3 text-left text-sm text-loss">
                  {portfolioError}
                </p>
              )}
              <button type="submit" disabled={creatingPortfolio} className={`${primaryButton} w-full`}>
                {creatingPortfolio && <SpinnerIcon />}
                {creatingPortfolio ? "Creating…" : "Create portfolio"}
              </button>
            </form>
          ) : (
            <>
              {/* Headline value */}
              <section aria-labelledby="total-label" className="mb-8">
                <div id="total-label" className="mb-1 text-sm text-gray-600">Total portfolio value</div>
                <div className="tabular mb-3 text-4xl font-semibold tracking-tight text-gray-900 sm:text-5xl">
                  ${fmt(displayedTotalValue)}
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <span
                    className={`tabular inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${
                      isUp ? "bg-gain-bg text-gain-strong" : "bg-loss-bg text-loss"
                    }`}
                  >
                    {isUp ? <ArrowUpIcon size={12} /> : <ArrowDownIcon size={12} />}
                    <span className="sr-only">{isUp ? "Up" : "Down"}</span>${fmt(Math.abs(totalGain))}
                  </span>
                  <span className="tabular text-sm text-gray-600">{signed(totalGainPercent)} all time</span>
                </div>
              </section>

              {/* Stat cards */}
              <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-3 animate-fade-in-up">
                <div className={`${card} p-4`}>
                  <div className="mb-1 text-xs font-medium text-gray-600">Invested</div>
                  <div className="tabular text-xl font-semibold text-gray-900">${fmt(totalCost)}</div>
                </div>
                <div className={`${card} p-4`}>
                  <div className="mb-1 text-xs font-medium text-gray-600">Total gain</div>
                  <div className={`tabular text-xl font-semibold ${isUp ? "text-gain" : "text-loss"}`}>
                    {isUp ? "+" : "−"}${fmt(Math.abs(totalGain))}
                  </div>
                </div>
                <div className={`${card} p-4`}>
                  <div className="mb-1 text-xs font-medium text-gray-600">Holdings</div>
                  <div className="tabular text-xl font-semibold text-gray-900">{holdings.length}</div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
                {/* Holdings list */}
                <section
                  id="holdings"
                  aria-labelledby="holdings-title"
                  className={`${card} p-5 lg:col-span-2 animate-fade-in-up`}
                  style={{ animationDelay: "50ms" }}
                >
                  <h2 id="holdings-title" className="mb-2 text-sm font-semibold text-gray-900">Holdings</h2>
                  {holdings.length === 0 ? (
                    <div className="flex flex-col items-start gap-3 py-6">
                      <p className="text-sm text-gray-600">No holdings yet. Add your first stock to start tracking it.</p>
                      <button onClick={() => setShowModal(true)} className={primaryButton}>
                        <PlusIcon size={16} />
                        Add holding
                      </button>
                    </div>
                  ) : (
                    <ul>
                      {holdings.map((h) => (
                        <li
                          key={h.ticker}
                          className="group flex items-center justify-between gap-3 border-b border-line/60 py-3 last:border-0"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-semibold text-gray-900">{h.ticker}</div>
                            <div className="truncate text-xs text-gray-600" title={h.companyName}>{h.companyName}</div>
                            <div className="tabular mt-0.5 truncate text-xs text-gray-500">
                              {h.shares} {h.shares === 1 ? "share" : "shares"} · ${fmt(h.currentPrice)} each
                            </div>
                          </div>
                          <div className="flex flex-shrink-0 items-center gap-2">
                            <div className="text-right">
                              <div className="tabular text-sm font-semibold text-gray-900">${fmt(h.marketValue)}</div>
                              <div className={`tabular text-xs font-medium ${h.gainLoss >= 0 ? "text-gain" : "text-loss"}`}>
                                {signed(h.gainLossPercent)}
                              </div>
                            </div>
                            {/* Always visible on touch; on desktop it fades in on row hover or keyboard focus */}
                            <button
                              onClick={() => setDeleteTarget(h)}
                              aria-label={`Delete ${h.ticker}`}
                              className="press grid h-10 w-10 place-items-center rounded-lg text-gray-400 hover:bg-loss-bg hover:text-loss focus-visible:outline-2 focus-visible:outline-loss [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100"
                            >
                              <TrashIcon size={17} />
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                {/* Allocation chart */}
                <section
                  aria-labelledby="allocation-title"
                  className={`${card} p-5 animate-fade-in-up`}
                  style={{ animationDelay: "90ms" }}
                >
                  <h2 id="allocation-title" className="mb-2 text-sm font-semibold text-gray-900">Allocation</h2>
                  {holdings.length === 0 ? (
                    <p className="py-6 text-sm text-gray-600">Add holdings to see how your money is split.</p>
                  ) : (
                    <>
                      <div role="img" aria-label={`Portfolio allocation: ${allocationSummary}`}>
                        <ResponsiveContainer width="100%" height={200}>
                          <PieChart>
                            <Pie
                              data={holdings.map((h) => ({ name: h.ticker, value: h.marketValue }))}
                              dataKey="value"
                              nameKey="name"
                              cx="50%"
                              cy="50%"
                              outerRadius={78}
                              innerRadius={52}
                              paddingAngle={2}
                              stroke="none"
                              isAnimationActive={false}
                            >
                              {holdings.map((_, i) => (
                                <Cell key={i} fill={SLICE_COLORS[i % SLICE_COLORS.length]} />
                              ))}
                            </Pie>
                            <Tooltip
                              formatter={(value) => `$${fmt(Number(value))}`}
                              contentStyle={{ borderRadius: 8, border: "1px solid #dce7f5", fontSize: 12 }}
                            />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>
                      <ul className="mt-3 space-y-1.5">
                        {holdings.map((h, i) => (
                          <li key={h.ticker} className="flex items-center gap-2 text-xs">
                            <span
                              aria-hidden="true"
                              className="inline-block h-2.5 w-2.5 rounded-full"
                              style={{ background: SLICE_COLORS[i % SLICE_COLORS.length] }}
                            />
                            <span className="font-medium text-gray-700">{h.ticker}</span>
                            <span className="tabular ml-auto text-gray-600">
                              {totalValue > 0 ? ((h.marketValue / totalValue) * 100).toFixed(1) : 0}%
                            </span>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </section>
              </div>

              {/* AI insights + performers */}
              <div id="insights" className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-3 animate-fade-in-up" style={{ animationDelay: "130ms" }}>
                <section aria-labelledby="insights-title" className={`${card} p-5 lg:col-span-2`}>
                  <div className="mb-3 flex items-center gap-2">
                    <h2 id="insights-title" className="text-sm font-semibold text-gray-900">AI insights</h2>
                    <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 text-xs text-brand-700">
                      <SparklesIcon size={12} />
                      Generated by AI
                    </span>
                  </div>
                  {insightLoading ? (
                    <InsightsSkeleton />
                  ) : insight ? (
                    <div className="rounded-lg border border-brand-200 bg-brand-50 p-4">
                      <p className="whitespace-pre-line text-sm leading-relaxed text-gray-800">{insight}</p>
                    </div>
                  ) : (
                    <p className="text-sm text-gray-600">
                      Insights aren&apos;t available right now. They&apos;ll show up here once the analysis runs.
                    </p>
                  )}
                </section>

                <section aria-labelledby="performance-title" className={`${card} p-5`}>
                  <h2 id="performance-title" className="mb-3 text-sm font-semibold text-gray-900">Performance</h2>
                  {!best || !worst ? (
                    <p className="text-sm text-gray-600">No data yet.</p>
                  ) : (
                    <div className="space-y-3">
                      <div className="rounded-lg border border-gain-line bg-gain-bg p-3">
                        <div className="mb-1 text-xs font-medium text-gain-strong">Top performer</div>
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-semibold text-gray-900">{best.ticker}</span>
                          <span className="tabular text-sm font-semibold text-gain">{signed(best.gainLossPercent)}</span>
                        </div>
                      </div>
                      {(() => {
                        const isLoss = worst.gainLossPercent < 0;
                        return (
                          <div className={`rounded-lg border p-3 ${isLoss ? "border-loss-line bg-loss-bg" : "border-line bg-canvas"}`}>
                            <div className={`mb-1 text-xs font-medium ${isLoss ? "text-loss" : "text-gray-600"}`}>
                              {isLoss ? "Biggest loss" : "Lowest gain"}
                            </div>
                            <div className="flex items-center justify-between">
                              <span className="text-sm font-semibold text-gray-900">{worst.ticker}</span>
                              <span className={`tabular text-sm font-semibold ${isLoss ? "text-loss" : "text-gray-700"}`}>
                                {signed(worst.gainLossPercent)}
                              </span>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </section>
              </div>
            </>
          )}
        </div>
      </main>

      {/* Add holding */}
      {showModal && (
        <Modal title="Add a holding" onClose={closeAddModal} busy={submitting}>
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div className="relative">
              <Field id="ticker" label="Ticker">
                <input
                  id="ticker"
                  value={ticker}
                  onChange={(e) => handleTickerChange(e.target.value)}
                  onKeyDown={handleTickerKeyDown}
                  onFocus={() => suggestions.length > 0 && setShowSuggestions(true)}
                  onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
                  placeholder="AAPL"
                  autoComplete="off"
                  autoCapitalize="characters"
                  role="combobox"
                  aria-expanded={showSuggestions && suggestions.length > 0}
                  aria-controls="ticker-suggestions"
                  aria-autocomplete="list"
                  aria-activedescendant={activeSuggestion >= 0 ? `ticker-opt-${activeSuggestion}` : undefined}
                  className={inputClass}
                />
              </Field>
              {showSuggestions && suggestions.length > 0 && (
                <ul
                  id="ticker-suggestions"
                  role="listbox"
                  className="popover-enter absolute z-10 mt-1 max-h-52 w-full overflow-y-auto rounded-lg border border-line bg-surface py-1 shadow-lg"
                >
                  {suggestions.map((s, i) => (
                    <li
                      key={s.symbol}
                      id={`ticker-opt-${i}`}
                      role="option"
                      aria-selected={i === activeSuggestion}
                      onMouseDown={() => handleSelectSuggestion(s)}
                      onMouseEnter={() => setActiveSuggestion(i)}
                      className={`flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-sm ${
                        i === activeSuggestion ? "bg-brand-50" : ""
                      }`}
                    >
                      <span className="font-semibold text-gray-900">{s.symbol}</span>
                      <span className="truncate text-gray-600">{s.description}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <Field id="company" label="Company name">
              <input
                id="company"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="Apple Inc."
                className={inputClass}
              />
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field id="shares" label="Shares">
                <input
                  id="shares"
                  value={shares}
                  onChange={(e) => setShares(e.target.value)}
                  placeholder="10"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  className={`${inputClass} tabular`}
                />
              </Field>
              <Field id="avg-cost" label="Average cost ($)">
                <input
                  id="avg-cost"
                  value={avgCostBasis}
                  onChange={(e) => setAvgCostBasis(e.target.value)}
                  placeholder="150.00"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  className={`${inputClass} tabular`}
                />
              </Field>
            </div>

            {error && (
              <p role="alert" className="text-sm text-loss">
                {error}
              </p>
            )}

            <button type="submit" disabled={submitting} className={`${primaryButton} w-full`}>
              {submitting && <SpinnerIcon />}
              {submitting ? "Adding…" : "Add holding"}
            </button>
          </form>
        </Modal>
      )}

      {/* Delete holding */}
      {deleteTarget && (
        <Modal title="Delete this holding?" onClose={() => setDeleteTarget(null)} width="max-w-sm" hideCloseButton busy={deleting}>
          <p className="mb-6 text-sm text-gray-600">
            <span className="font-semibold text-gray-900">{deleteTarget.ticker}</span> ({deleteTarget.companyName}) will be
            removed from your portfolio. This can&apos;t be undone.
          </p>
          <div className="flex gap-3">
            <button onClick={() => setDeleteTarget(null)} className={`${secondaryButton} flex-1`}>
              Keep it
            </button>
            <button onClick={handleDelete} disabled={deleting} className={`${dangerButton} flex-1 gap-2`}>
              {deleting && <SpinnerIcon />}
              {deleting ? "Deleting…" : "Delete"}
            </button>
          </div>
        </Modal>
      )}

      {/* Delete account */}
      {showDeleteAccount && (
        <Modal title="Delete your account?" onClose={() => setShowDeleteAccount(false)} width="max-w-sm" hideCloseButton busy={deletingAccount}>
          <p className="mb-6 text-sm text-gray-600">
            This permanently deletes your account, every portfolio, and every holding. This can&apos;t be undone.
          </p>
          <div className="flex gap-3">
            <button onClick={() => setShowDeleteAccount(false)} className={`${secondaryButton} flex-1`}>
              Cancel
            </button>
            <button onClick={handleDeleteAccount} disabled={deletingAccount} className={`${dangerButton} flex-1 gap-2`}>
              {deletingAccount && <SpinnerIcon />}
              {deletingAccount ? "Deleting…" : "Delete forever"}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
