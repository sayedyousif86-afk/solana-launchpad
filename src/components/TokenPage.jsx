
import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  Copy,
  ExternalLink,
  TrendingUp,
  Users,
  Activity,
  RefreshCw,
  AlertCircle,
} from "lucide-react";
import TradePanel from "./TradePanel";
import { getTokenMarket } from "../lib/marketData";

function shortenAddress(address) {
  if (!address) return "Not available";
  return `${address.slice(0, 6)}...${address.slice(-6)}`;
}

function formatUSD(value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return "—";
  }

  const number = Number(value);

  if (number > 0 && number < 0.000001) {
    return `$${number.toExponential(2)}`;
  }

  return `$${number.toLocaleString("en-US", {
    maximumFractionDigits: number < 1 ? 8 : 2,
  })}`;
}

function formatCompactUSD(value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return "—";
  }

  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: "compact",
    maximumFractionDigits: 2,
  }).format(Number(value));
}

function formatChange(value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return "—";
  }

  const number = Number(value);

  return `${number > 0 ? "+" : ""}${number.toFixed(2)}%`;
}

export default function TokenPage({ token, onBack }) {
  const [copied, setCopied] = useState(false);
  const [market, setMarket] = useState(token || null);
  const [refreshing, setRefreshing] = useState(false);
  const [marketError, setMarketError] = useState("");

  const mint = token?.mint || token?.address || null;

  const refreshMarket = useCallback(async () => {
    if (!mint) return;

    setRefreshing(true);
    setMarketError("");

    try {
      const result = await getTokenMarket(mint);

      if (result) {
        setMarket((previous) => ({
          ...previous,
          ...result,
          mint,
        }));
      } else {
        setMarketError("No active trading market was found.");
      }
    } catch (error) {
      setMarketError(
        error?.message || "Unable to refresh market information."
      );
    } finally {
      setRefreshing(false);
    }
  }, [mint]);

  useEffect(() => {
    setMarket(token || null);
  }, [token]);

  useEffect(() => {
    if (!mint) return;

    refreshMarket();

    const interval = setInterval(refreshMarket, 15000);

    return () => clearInterval(interval);
  }, [mint, refreshMarket]);

  if (!token) {
    return (
      <div className="token-page-empty">
        <h2>Token not found</h2>
        <button onClick={onBack}>Go back</button>
      </div>
    );
  }

  async function copyMint() {
    if (!mint) return;

    try {
      await navigator.clipboard.writeText(mint);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  const current = market || token;
  const priceChange = current.priceChange24h;
  const isPositive = Number(priceChange) >= 0;

  return (
    <main className="token-page">
      <button className="token-back-button" onClick={onBack}>
        <ArrowLeft size={18} />
        Back to tokens
      </button>

      <div className="token-page-layout">
        <div className="token-main-column">
          <section className="token-overview-card">
            <div className="token-overview-heading">
              <div className="token-large-avatar">
                {current.image ? (
                  <img
                    src={current.image}
                    alt={current.name || "Token"}
                  />
                ) : (
                  <span>
                    {(current.symbol || current.name || "?")
                      .slice(0, 2)
                      .toUpperCase()}
                  </span>
                )}
              </div>

              <div className="token-heading-info">
                <h1>{current.name || "Unknown token"}</h1>
                <p>${current.symbol || "TOKEN"}</p>
              </div>
            </div>

            <div className="token-mint-row">
              <span>Contract address</span>

              <button onClick={copyMint} disabled={!mint}>
                {shortenAddress(mint)}
                {copied ? " Copied" : <Copy size={14} />}
              </button>
            </div>

            <div className="token-live-price">
              <strong>{formatUSD(current.price)}</strong>

              <span className={isPositive ? "positive" : "negative"}>
                {formatChange(priceChange)} (24h)
              </span>
            </div>

            <div className="token-stat-grid">
              <div className="token-stat">
                <span>Market cap</span>
                <strong>{formatCompactUSD(current.marketCap)}</strong>
              </div>

              <div className="token-stat">
                <span>24h volume</span>
                <strong>{formatCompactUSD(current.volume)}</strong>
              </div>

              <div className="token-stat">
                <span>Liquidity</span>
                <strong>{formatCompactUSD(current.liquidity)}</strong>
              </div>

              <div className="token-stat">
                <span>24h buys / sells</span>
                <strong>
                  {current.buys24h ?? "—"} / {current.sells24h ?? "—"}
                </strong>
              </div>
            </div>

            <div className="token-market-refresh">
              <span>
                {refreshing ? "Refreshing market data..." : "Market data"}
              </span>

              <button
                type="button"
                onClick={refreshMarket}
                disabled={refreshing}
                aria-label="Refresh market data"
              >
                <RefreshCw size={16} className={refreshing ? "spin" : ""} />
              </button>
            </div>

            {marketError && (
              <p className="token-market-error" role="status">
                <AlertCircle size={15} />
                {marketError}
              </p>
            )}
          </section>

          <section className="token-chart-card">
            <div className="token-section-heading">
              <div>
                <h2>Price chart</h2>
                <p>Live market information</p>
              </div>
              <TrendingUp size={20} />
            </div>

            <div className="token-chart-placeholder">
              <Activity size={30} />
              <p>Historical chart integration is not connected yet.</p>
              <span>
                Current market statistics refresh automatically.
              </span>
            </div>

            {current.url && (
              <a
                className="token-external-link"
                href={current.url}
                target="_blank"
                rel="noreferrer"
              >
                Open live chart on DexScreener
                <ExternalLink size={14} />
              </a>
            )}
          </section>

          <section className="token-info-card">
            <h2>About this token</h2>

            <p>
              {current.description ||
                "No token description has been provided."}
            </p>

            <div className="token-info-links">
              {current.website && (
                <a href={current.website} target="_blank" rel="noreferrer">
                  Website <ExternalLink size={14} />
                </a>
              )}

              {current.twitter && (
                <a href={current.twitter} target="_blank" rel="noreferrer">
                  X <ExternalLink size={14} />
                </a>
              )}

              {mint && (
                <a
                  href={`https://solscan.io/token/${mint}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Solscan <ExternalLink size={14} />
                </a>
              )}

              {current.url && (
                <a href={current.url} target="_blank" rel="noreferrer">
                  DexScreener <ExternalLink size={14} />
                </a>
              )}
            </div>
          </section>

          <section className="token-activity-card">
            <div className="token-section-heading">
              <div>
                <h2>Recent transactions</h2>
                <p>On-chain activity</p>
              </div>
              <Users size={20} />
            </div>

            <div className="token-chart-placeholder">
              <Activity size={28} />
              <p>Detailed transaction history is not connected yet.</p>
              <span>
                Use Solscan to inspect actual on-chain transactions.
              </span>
            </div>

            {mint && (
              <a
                className="token-external-link"
                href={`https://solscan.io/token/${mint}#transfers`}
                target="_blank"
                rel="noreferrer"
              >
                View token transfers on Solscan
                <ExternalLink size={14} />
              </a>
            )}
          </section>
        </div>

        <aside className="token-trade-column">
          <TradePanel mint={mint} />
        </aside>
      </div>
    </main>
  );
}
