"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { fetchResilient } from "./lib/fetchResilient";
import { DashboardSkeleton } from "./components/Skeletons";
import { useCountUp } from "./components/CountUp";
import Modal from "./components/Modal";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  GridIcon,
  ListIcon,
  MenuIcon,
  PlusIcon,
  RefreshIcon,
  SparklesIcon,
  SpinnerIcon,
  TrashIcon,
  TrendIcon,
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
  const [today, setToday] = useState("");
  const [greeting, setGreeting] = useState("Welcome back");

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
      // Date and time-of-day greeting are set here (client only) so the
      // server-rendered HTML never disagrees with the browser's clock.
      const now = new Date();
      setToday(now.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" }));
      const hour = now.getHours();
      setGreeting(hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening");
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

    loadInsights(pid);
  };

  const loadInsights = (pid: number) => {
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

  // Biggest positions first, with each one's share of the portfolio
  const weighted = [...holdings]
    .sort((a, b) => b.marketValue - a.marketValue)
    .map((h, i) => ({
      ...h,
      weight: totalValue > 0 ? (h.marketValue / totalValue) * 100 : 0,
      color: SLICE_COLORS[i % SLICE_COLORS.length],
    }));
  const maxWeight = weighted.length ? weighted[0].weight : 0;
  const allocationSummary = weighted.map((h) => `${h.ticker} ${h.weight.toFixed(1)}%`).join(", ");

  const initials = (userName || "?").slice(0, 2).toUpperCase();
  const showDashboard = !needsPortfolio && !loading && !loadError;

  const navLink =
    "press flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors " +
    "focus-visible:outline-2 focus-visible:outline-brand-500";

  const deleteButton = (h: HoldingPerformance) => (
    // Always visible on touch; on desktop it fades in on row hover or keyboard focus
    <button
      onClick={() => setDeleteTarget(h)}
      aria-label={`Delete ${h.ticker}`}
      className="press grid h-10 w-10 flex-shrink-0 place-items-center rounded-lg text-gray-400 hover:bg-loss-bg hover:text-loss focus-visible:outline-2 focus-visible:outline-loss [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100"
    >
      <TrashIcon size={17} />
    </button>
  );

  const tickerBadge = (t: string) => (
    <div
      aria-hidden="true"
      className="grid h-10 w-10 flex-shrink-0 place-items-center rounded-xl bg-brand-50 text-[10px] font-bold tracking-tight text-brand-700"
    >
      {t.slice(0, 4)}
    </div>
  );

  return (
    <div className="min-h-dvh bg-canvas">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-brand-700 focus:shadow"
      >
        Skip to content
      </a>

      {/* Mobile drawer overlay */}
      <div
        className={`fixed inset-0 z-40 bg-black/40 transition-opacity duration-200 md:hidden ${
          sidebarOpen ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
        onClick={() => setSidebarOpen(false)}
        aria-hidden="true"
      />

      {/* Sidebar (desktop) / account drawer (mobile) */}
      <aside
        id="sidebar"
        className={`drawer fixed inset-y-0 left-0 z-50 flex w-[240px] flex-col border-r border-line bg-surface transition-transform duration-300 ease-[var(--ease-drawer)] md:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center gap-2.5 px-6 py-6">
          <div className="grid h-8 w-8 place-items-center rounded-lg bg-brand-700 text-white" aria-hidden="true">
            <TrendIcon size={18} />
          </div>
          <span className="text-[17px] font-bold tracking-tight text-gray-900">WealthTrack</span>
        </div>

        <nav aria-label="Dashboard sections" className="flex-1 space-y-1 px-4">
          <a href="#top" onClick={() => setSidebarOpen(false)} aria-current="page" className={`${navLink} bg-brand-50 font-semibold text-brand-700`}>
            <GridIcon /> Dashboard
          </a>
          <a href="#holdings" onClick={() => setSidebarOpen(false)} className={`${navLink} text-gray-600 hover:bg-brand-50 hover:text-brand-700`}>
            <ListIcon /> Holdings
          </a>
          <a href="#insights" onClick={() => setSidebarOpen(false)} className={`${navLink} text-gray-600 hover:bg-brand-50 hover:text-brand-700`}>
            <SparklesIcon /> AI insights
          </a>
        </nav>

        <div className="border-t border-line px-4 py-4">
          <div className="flex items-center gap-3 px-2 pb-3">
            <div className="grid h-9 w-9 flex-shrink-0 place-items-center rounded-full bg-brand-50 text-xs font-bold text-brand-700" aria-hidden="true">
              {initials}
            </div>
            <span className="truncate text-sm font-semibold text-gray-900">{userName || "Your account"}</span>
          </div>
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
      <main id="main" className="px-4 pb-28 pt-5 sm:px-6 md:ml-[240px] md:px-10 md:pb-12 md:pt-8">
        <div className="mx-auto max-w-6xl" id="top">
          {/* Greeting */}
          <header className="mb-6 flex items-center justify-between gap-3">
            <div className="min-w-0">
              {today && <p className="text-xs text-gray-600 md:text-sm">{today}</p>}
              <h1 className="mt-0.5 truncate text-[22px] font-bold tracking-tight text-gray-900 md:text-[26px]">
                {userName ? (
                  <>
                    <span className="md:hidden">Hi, {userName}</span>
                    <span className="hidden md:inline">{greeting}, {userName}</span>
                  </>
                ) : (
                  "Your portfolio"
                )}
              </h1>
            </div>
            {showDashboard && (
              <div className="hidden md:block">
                <button onClick={() => setShowModal(true)} className={`${primaryButton} min-h-11`}>
                  <PlusIcon size={16} />
                  Add holding
                </button>
              </div>
            )}
            {/* Mobile: avatar opens the account drawer */}
            <button
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
              aria-expanded={sidebarOpen}
              aria-controls="sidebar"
              className="press grid h-11 w-11 flex-shrink-0 place-items-center rounded-full bg-brand-50 text-sm font-bold text-brand-700 focus-visible:outline-2 focus-visible:outline-brand-500 md:hidden"
            >
              {userName ? initials : <MenuIcon size={20} />}
            </button>
          </header>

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
            <div className="space-y-4 md:space-y-6">
              {/* Summary: blue hero card on phones, white strip on desktop */}
              <section
                aria-labelledby="total-label"
                className="animate-fade-in-up flex flex-col gap-5 rounded-2xl bg-brand-700 p-6 text-white md:flex-row md:flex-wrap md:items-end md:gap-8 md:border md:border-line md:bg-surface md:p-7 md:text-gray-900"
              >
                <div className="md:flex-1">
                  <p id="total-label" className="text-sm text-brand-200 md:font-medium md:text-gray-600">Total portfolio value</p>
                  <p className="tabular mb-3 mt-1.5 text-[40px] font-bold leading-none tracking-tight md:text-5xl">
                    ${fmt(displayedTotalValue)}
                  </p>
                  <span
                    className={`tabular inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-semibold ${
                      isUp ? "bg-gain-bg text-gain-strong" : "bg-loss-bg text-loss"
                    }`}
                  >
                    {isUp ? <ArrowUpIcon size={12} /> : <ArrowDownIcon size={12} />}
                    <span className="sr-only">{isUp ? "Up" : "Down"}</span>${fmt(Math.abs(totalGain))} · {signed(totalGainPercent)}
                    <span className="hidden md:inline">&nbsp;all time</span>
                  </span>
                </div>

                <dl className="tabular grid grid-cols-2 border-t border-white/20 pt-4 md:flex md:flex-1 md:border-l md:border-t-0 md:border-line md:pt-0">
                  <div className="md:flex-1 md:px-6">
                    <dt className="text-xs text-brand-200 md:text-gray-600">Invested</dt>
                    <dd className="mt-1 text-base font-semibold md:text-xl">${fmt(totalCost)}</dd>
                  </div>
                  <div className="md:hidden">
                    <dt className="text-xs text-brand-200">Positions</dt>
                    <dd className="mt-1 text-base font-semibold">{holdings.length}</dd>
                  </div>
                  {best && (
                    <div className="hidden md:block md:flex-1 md:border-l md:border-line md:px-6">
                      <dt className="text-xs text-gray-600">Best</dt>
                      <dd className="mt-1 text-xl font-semibold">
                        {best.ticker} <span className="text-sm text-gain">{signed(best.gainLossPercent)}</span>
                      </dd>
                    </div>
                  )}
                  {worst && worst !== best && (
                    <div className="hidden md:block md:flex-1 md:border-l md:border-line md:px-6">
                      <dt className="text-xs text-gray-600">Worst</dt>
                      <dd className="mt-1 text-xl font-semibold">
                        {worst.ticker}{" "}
                        <span className={`text-sm ${worst.gainLossPercent < 0 ? "text-loss" : "text-gray-600"}`}>
                          {signed(worst.gainLossPercent)}
                        </span>
                      </dd>
                    </div>
                  )}
                </dl>
              </section>

              <div className="grid grid-cols-1 gap-4 md:gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
                {/* Holdings */}
                <section
                  id="holdings"
                  aria-labelledby="holdings-title"
                  className={`${card} animate-fade-in-up rounded-2xl lg:row-span-2 lg:self-start`}
                  style={{ animationDelay: "50ms" }}
                >
                  <div className="flex items-center justify-between px-5 pb-2 pt-5 md:px-6">
                    <h2 id="holdings-title" className="text-base font-semibold text-gray-900">Holdings</h2>
                    {holdings.length > 0 && (
                      <span className="text-sm text-gray-600">
                        {holdings.length} {holdings.length === 1 ? "position" : "positions"}
                      </span>
                    )}
                  </div>

                  {holdings.length === 0 ? (
                    <div className="flex flex-col items-start gap-3 px-5 pb-6 pt-2 md:px-6">
                      <p className="text-sm text-gray-600">No holdings yet. Add your first stock to start tracking it.</p>
                      <button onClick={() => setShowModal(true)} className={primaryButton}>
                        <PlusIcon size={16} />
                        Add holding
                      </button>
                    </div>
                  ) : (
                    <>
                      {/* Phones: compact list */}
                      <ul className="tabular md:hidden">
                        {weighted.map((h) => (
                          <li key={h.ticker} className="group flex items-center gap-3 border-t border-line/60 px-5 py-3">
                            {tickerBadge(h.ticker)}
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-[15px] font-semibold text-gray-900">{h.ticker}</div>
                              <div className="truncate text-xs text-gray-600">
                                {h.shares} {h.shares === 1 ? "share" : "shares"}
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="text-[15px] font-semibold text-gray-900">${fmt(h.marketValue)}</div>
                              <div className={`text-xs font-semibold ${h.gainLoss >= 0 ? "text-gain" : "text-loss"}`}>
                                {signed(h.gainLossPercent)}
                              </div>
                            </div>
                            {deleteButton(h)}
                          </li>
                        ))}
                      </ul>

                      {/* Desktop: table */}
                      <div className="hidden overflow-x-auto md:block">
                        <table className="tabular w-full min-w-[560px] text-sm">
                          <thead>
                            <tr className="text-left text-xs text-gray-600">
                              <th scope="col" className="px-6 py-2.5 font-medium">Asset</th>
                              <th scope="col" className="px-3 py-2.5 text-right font-medium">Shares</th>
                              <th scope="col" className="px-3 py-2.5 text-right font-medium">Value</th>
                              <th scope="col" className="px-3 py-2.5 text-right font-medium">Return</th>
                              <th scope="col" className="px-3 py-2.5 font-medium">Weight</th>
                              <th scope="col" className="w-14 py-2.5 pr-4"><span className="sr-only">Actions</span></th>
                            </tr>
                          </thead>
                          <tbody>
                            {weighted.map((h) => (
                              <tr key={h.ticker} className="group border-t border-line/60 transition-colors hover:bg-canvas/60">
                                <td className="px-6 py-3">
                                  <div className="flex items-center gap-3">
                                    {tickerBadge(h.ticker)}
                                    <div className="min-w-0">
                                      <div className="font-semibold text-gray-900">{h.ticker}</div>
                                      <div className="max-w-[200px] truncate text-xs text-gray-600" title={h.companyName}>
                                        {h.companyName}
                                      </div>
                                    </div>
                                  </div>
                                </td>
                                <td className="px-3 py-3 text-right text-gray-600">{h.shares}</td>
                                <td className="px-3 py-3 text-right font-semibold text-gray-900">${fmt(h.marketValue)}</td>
                                <td className={`px-3 py-3 text-right font-semibold ${h.gainLoss >= 0 ? "text-gain" : "text-loss"}`}>
                                  {signed(h.gainLossPercent)}
                                </td>
                                <td className="px-3 py-3">
                                  <div className="flex items-center gap-2">
                                    <div className="h-1.5 w-16 flex-shrink-0 rounded-full bg-line/60" aria-hidden="true">
                                      <div
                                        className="h-1.5 rounded-full bg-brand-500"
                                        style={{ width: `${maxWeight > 0 ? (h.weight / maxWeight) * 100 : 0}%` }}
                                      />
                                    </div>
                                    <span className="w-11 text-xs text-gray-600">{h.weight.toFixed(1)}%</span>
                                  </div>
                                </td>
                                <td className="py-3 pr-4">{deleteButton(h)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}
                </section>

                {/* Allocation */}
                <section
                  aria-labelledby="allocation-title"
                  className={`${card} animate-fade-in-up rounded-2xl p-5 md:p-6`}
                  style={{ animationDelay: "90ms" }}
                >
                  <h2 id="allocation-title" className="mb-4 text-base font-semibold text-gray-900">Allocation</h2>
                  {weighted.length === 0 ? (
                    <p className="text-sm text-gray-600">Add holdings to see how your money is split.</p>
                  ) : (
                    <>
                      <div
                        role="img"
                        aria-label={`Portfolio allocation: ${allocationSummary}`}
                        className="flex h-3 gap-0.5 overflow-hidden rounded-full"
                      >
                        {weighted.map((h) => (
                          <div key={h.ticker} style={{ width: `${h.weight}%`, background: h.color }} />
                        ))}
                      </div>
                      <ul className="tabular mt-4 grid grid-cols-2 gap-x-5 gap-y-2.5 text-[13px]">
                        {weighted.map((h) => (
                          <li key={h.ticker} className="flex items-center gap-2">
                            <span aria-hidden="true" className="h-2 w-2 flex-shrink-0 rounded-sm" style={{ background: h.color }} />
                            <span className="font-medium text-gray-800">{h.ticker}</span>
                            <span className="ml-auto text-gray-600">{h.weight.toFixed(1)}%</span>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </section>

                {/* AI insights */}
                <section
                  id="insights"
                  aria-labelledby="insights-title"
                  className="animate-fade-in-up flex flex-col gap-3 rounded-2xl bg-[#0f2a4a] p-5 text-[#e8f0fa] md:p-6"
                  style={{ animationDelay: "130ms" }}
                >
                  <div className="flex items-center gap-2">
                    <SparklesIcon size={16} className="text-brand-200" />
                    <h2 id="insights-title" className="text-[15px] font-semibold">AI insights</h2>
                    <span className="ml-auto text-[11px] text-[#a9c3e0]">Generated by AI</span>
                  </div>
                  {insightLoading ? (
                    <div className="space-y-2" role="status" aria-label="Generating insights">
                      <div className="h-3 w-full animate-pulse rounded bg-white/10" />
                      <div className="h-3 w-11/12 animate-pulse rounded bg-white/10" />
                      <div className="h-3 w-3/4 animate-pulse rounded bg-white/10" />
                    </div>
                  ) : insight ? (
                    <p className="whitespace-pre-line text-sm leading-relaxed text-[#d4e2f2]">{insight}</p>
                  ) : (
                    <p className="text-sm leading-relaxed text-[#d4e2f2]">
                      Insights aren&apos;t available right now. Try refreshing in a minute.
                    </p>
                  )}
                  {portfolioId !== null && (
                    <button
                      onClick={() => loadInsights(portfolioId)}
                      disabled={insightLoading}
                      className="press mt-1 inline-flex min-h-10 items-center gap-2 self-start rounded-lg border border-[#3a5a80] px-3.5 text-[13px] font-medium hover:bg-white/5 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-200"
                    >
                      <RefreshIcon size={14} />
                      Refresh insights
                    </button>
                  )}
                </section>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Mobile bottom tab bar */}
      <nav
        aria-label="Quick actions"
        className="fixed inset-x-0 bottom-0 z-30 flex items-start justify-around border-t border-line bg-surface px-3 pb-[max(env(safe-area-inset-bottom),12px)] pt-2 md:hidden"
      >
        <a href="#top" aria-current="page" className="press flex min-h-11 min-w-16 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold text-brand-700">
          <GridIcon size={22} />
          Home
        </a>
        {showDashboard && (
          <button
            onClick={() => setShowModal(true)}
            aria-label="Add holding"
            className="press -mt-7 grid h-14 w-14 place-items-center rounded-full border-4 border-canvas bg-brand-700 text-white shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
          >
            <PlusIcon size={22} />
          </button>
        )}
        <a href="#insights" className="press flex min-h-11 min-w-16 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-gray-600">
          <SparklesIcon size={22} />
          Insights
        </a>
      </nav>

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
