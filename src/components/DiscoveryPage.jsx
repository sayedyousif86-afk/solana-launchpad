
import { useEffect, useMemo, useState } from "react";
import {
  Search,
  RefreshCw,
  TrendingUp,
  Clock3,
  Flame,
  ExternalLink,
} from "lucide-react";

import useMarketData from "../hooks/useMarketData";

function formatUSD(value) {
  if (!Number.isFinite(Number(value)) || Number(value) <= 0) {
    return "—";
  }

  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: Number(value) >= 1000000 ? "compact" : "standard",
    maximumFractionDigits: 2,
  }).format(Number(value));
}

function TokenRow({ token, onSelect }) {
  return (
    <button
      type="button"
      className="discovery-token-row"
      onClick={() => onSelect(token)}
    >
      <div className="discovery-token-identity">
        {token.image ? (
          <img
            className="discovery-token-image"
            src={token.image}
            alt=""
            loading="lazy"
          />
        ) : (
          <div className="discovery-token-placeholder">
            {(token.symbol || "?").slice(0, 2).toUpperCase()}
          </div>
        )}

        <div>
          <strong>{token.name || "Unknown token"}</strong>
          <span>${token.symbol || "TOKEN"}</span>
        </div>
      </div>

      <div className="discovery-token-stats">
        <strong>{formatUSD(token.price)}</strong>
        <span>MC {formatUSD(token.marketCap)}</span>
      </div>

      <ExternalLink size={15} />
    </button>
  );
}

function ProfileRow({ token, onSelect }) {
  return (
    <button
      type="button"
      className="discovery-profile-row"
      onClick={() =>
        onSelect({
          mint: token.mint,
          name: token.name,
          image: token.image,
          description: token.description,
          symbol: "TOKEN",
        })
      }
    >
      {token.image ? (
        <img src={token.image} alt="" loading="lazy" />
      ) : (
        <div className="discovery-token-placeholder">?</div>
      )}

      <span>{token.name}</span>
      <ExternalLink size={14} />
    </button>
  );
}

export default function DiscoveryPage({ onSelectToken }) {
  const {
    tokens,
    latestProfiles,
    latestBoosted,
    topBoosted,
    loading,
    searching,
    error,
    search,
    clearSearch,
    refresh,
  } = useMarketData();

  const [query, setQuery] = useState("");
  const [section, setSection] = useState("trending");

  useEffect(() => {
    const value = query.trim();

    if (!value) {
      clearSearch();
      return;
    }

    const timer = setTimeout(() => {
      search(value);
    }, 400);

    return () => clearTimeout(timer);
  }, [query, search, clearSearch]);

  const displayedTokens = useMemo(() => {
    if (query.trim()) return tokens;

    if (section === "latest") {
      return latestProfiles.map((item) => ({
        ...item,
        symbol: "TOKEN",
      }));
    }

    if (section === "boosted") {
      return latestBoosted.map((item) => ({
        ...item,
        symbol: "TOKEN",
      }));
    }

    return topBoosted.map((item) => ({
      ...item,
      symbol: "TOKEN",
    }));
  }, [
    query,
    tokens,
    section,
    latestProfiles,
    latestBoosted,
    topBoosted,
  ]);

  return (
    <main className="discovery-page">
      <header className="discovery-header">
        <div>
          <span className="discovery-eyebrow">SOLANA ECOSYSTEM</span>
          <h1>Discover tokens</h1>
          <p>Explore tokens and market activity on Solana.</p>
        </div>

        <button
          type="button"
          className="discovery-refresh"
          onClick={refresh}
          disabled={loading}
          aria-label="Refresh discovery"
        >
          <RefreshCw size={17} />
        </button>
      </header>

      <div className="discovery-search">
        <Search size={19} />

        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search token name, symbol, or mint address"
        />

        {searching && <RefreshCw className="spin" size={16} />}
      </div>

      {!query.trim() && (
        <nav className="discovery-tabs">
          <button
            type="button"
            className={section === "trending" ? "active" : ""}
            onClick={() => setSection("trending")}
          >
            <TrendingUp size={16} />
            Trending
          </button>

          <button
            type="button"
            className={section === "latest" ? "active" : ""}
            onClick={() => setSection("latest")}
          >
            <Clock3 size={16} />
            New profiles
          </button>

          <button
            type="button"
            className={section === "boosted" ? "active" : ""}
            onClick={() => setSection("boosted")}
          >
            <Flame size={16} />
            Latest boosted
          </button>
        </nav>
      )}

      <section className="discovery-results">
        <div className="discovery-results-heading">
          <div>
            <h2>
              {query.trim()
                ? "Search results"
                : section === "trending"
                  ? "Top boosted tokens"
                  : section === "latest"
                    ? "Latest token profiles"
                    : "Recently boosted"}
            </h2>

            <p>
              {query.trim()
                ? "Matching Solana market pairs"
                : "Data supplied by DexScreener"}
            </p>
          </div>
        </div>

        {error && (
          <div className="discovery-error" role="alert">
            {error}
            <button type="button" onClick={refresh}>
              Try again
            </button>
          </div>
        )}

        {loading && !displayedTokens.length && (
          <div className="discovery-empty">
            <RefreshCw className="spin" size={22} />
            <p>Loading token discovery...</p>
          </div>
        )}

        {!loading && !searching && !error && !displayedTokens.length && (
          <div className="discovery-empty">
            <Search size={25} />
            <p>
              {query.trim()
                ? "No matching Solana tokens found."
                : "No tokens are available in this section right now."}
            </p>
          </div>
        )}

        {displayedTokens.length > 0 && (
          <div className="discovery-token-list">
            {displayedTokens.map((token, index) => (
              <div key={`${token.mint}-${index}`}>
                {query.trim() || section === "trending" ? (
                  <TokenRow
                    token={token}
                    onSelect={onSelectToken}
                  />
                ) : (
                  <ProfileRow
                    token={token}
                    onSelect={onSelectToken}
                  />
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <p className="discovery-disclaimer">
        Trending and boosted status reflects DexScreener data, not an
        endorsement or safety assessment. Always verify a token before
        trading.
      </p>
    </main>
  );
}

