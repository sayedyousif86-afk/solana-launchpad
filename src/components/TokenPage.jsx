
import { useState } from "react";
import {
  ArrowLeft,
  Copy,
  ExternalLink,
  TrendingUp,
  Users,
  Activity,
} from "lucide-react";
import TradePanel from "./TradePanel";

function shortenAddress(address) {
  if (!address) return "Not available";
  return `${address.slice(0, 6)}...${address.slice(-6)}`;
}

export default function TokenPage({ token, onBack }) {
  const [copied, setCopied] = useState(false);

  if (!token) {
    return (
      <div className="token-page-empty">
        <h2>Token not found</h2>
        <button onClick={onBack}>Go back</button>
      </div>
    );
  }

  async function copyMint() {
    try {
      await navigator.clipboard.writeText(token.mint);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  const mint = token.mint || token.address;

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
                {token.image ? (
                  <img src={token.image} alt={token.name || "Token"} />
                ) : (
                  <span>
                    {(token.symbol || token.name || "?")
                      .slice(0, 2)
                      .toUpperCase()}
                  </span>
                )}
              </div>

              <div className="token-heading-info">
                <h1>{token.name || "Unknown token"}</h1>
                <p>${token.symbol || "TOKEN"}</p>
              </div>
            </div>

            <div className="token-mint-row">
              <span>Contract address</span>

              <button onClick={copyMint} disabled={!mint}>
                {shortenAddress(mint)}
                {copied ? " Copied" : <Copy size={14} />}
              </button>
            </div>

            <div className="token-stat-grid">
              <div className="token-stat">
                <span>Price</span>
                <strong>
                  {token.price
                    ? `$${Number(token.price).toLocaleString()}`
                    : "—"}
                </strong>
              </div>

              <div className="token-stat">
                <span>Market cap</span>
                <strong>
                  {token.marketCap
                    ? `$${Number(token.marketCap).toLocaleString()}`
                    : "—"}
                </strong>
              </div>

              <div className="token-stat">
                <span>24h volume</span>
                <strong>
                  {token.volume
                    ? `$${Number(token.volume).toLocaleString()}`
                    : "—"}
                </strong>
              </div>

              <div className="token-stat">
                <span>Liquidity</span>
                <strong>
                  {token.liquidity
                    ? `$${Number(token.liquidity).toLocaleString()}`
                    : "—"}
                </strong>
              </div>
            </div>
          </section>

          <section className="token-chart-card">
            <div className="token-section-heading">
              <div>
                <h2>Price chart</h2>
                <p>Market activity</p>
              </div>
              <TrendingUp size={20} />
            </div>

            <div className="token-chart-placeholder">
              <Activity size={30} />
              <p>Live chart integration is coming next.</p>
              <span>Price data is not displayed until a market-data source is connected.</span>
            </div>
          </section>

          <section className="token-info-card">
            <h2>About this token</h2>
            <p>
              {token.description ||
                "No token description has been provided."}
            </p>

            <div className="token-info-links">
              {token.website && (
                <a href={token.website} target="_blank" rel="noreferrer">
                  Website <ExternalLink size={14} />
                </a>
              )}

              {token.twitter && (
                <a href={token.twitter} target="_blank" rel="noreferrer">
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
              <p>Transaction history integration is coming next.</p>
            </div>
          </section>
        </div>

        <aside className="token-trade-column">
          <TradePanel mint={mint} />
        </aside>
      </div>
    </main>
  );
}
