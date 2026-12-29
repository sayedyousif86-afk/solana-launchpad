
import React, { useEffect, useMemo, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import {
  Search,
  Plus,
  TrendingUp,
  Clock3,
  Flame,
  Menu,
  X,
  Copy,
  ExternalLink,
  ArrowUpRight,
  ArrowDownRight,
  Rocket,
  Wallet,
  ImagePlus,
  ShieldCheck,
  Activity,
  ChartNoAxesCombined,
  RefreshCw,
  AlertCircle,
  LoaderCircle,
  BarChart3,
} from "lucide-react";

import useMarketData from "./hooks/useMarketData";

const COLORS = {
  purple: "#8b6cff",
  green: "#31d69a",
  red: "#ff647c",
  muted: "#9298a7",
};

const NAV_ITEMS = [
  { id: "trending", label: "Trending", icon: Flame },
  { id: "new", label: "New tokens", icon: Clock3 },
  { id: "graduating", label: "Graduating", icon: Rocket },
  { id: "create", label: "Create token", icon: Plus },
  { id: "portfolio", label: "Portfolio", icon: Wallet },
];

function shortenAddress(address = "") {
  if (!address || typeof address !== "string") return "Address unavailable";
  if (address.length < 16) return address;
  return `${address.slice(0, 6)}...${address.slice(-6)}`;
}

function formatUSD(value) {
  const number = Number(value);

  if (!Number.isFinite(number)) return "—";

  if (number === 0) return "$0";

  if (number < 0.000001) {
    return `$${number.toFixed(10).replace(/0+$/, "").replace(/\.$/, "")}`;
  }

  if (number < 0.01) return `$${number.toFixed(8).replace(/0+$/, "").replace(/\.$/, "")}`;

  if (number < 1) return `$${number.toFixed(6).replace(/0+$/, "").replace(/\.$/, "")}`;

  return number.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  });
}

function formatCompactUSD(value) {
  const number = Number(value);

  if (!Number.isFinite(number)) return "—";

  if (number >= 1_000_000_000) {
    return `$${(number / 1_000_000_000).toFixed(2)}B`;
  }

  if (number >= 1_000_000) {
    return `$${(number / 1_000_000).toFixed(2)}M`;
  }

  if (number >= 1_000) {
    return `$${(number / 1_000).toFixed(2)}K`;
  }

  return formatUSD(number);
}

function formatChange(value) {
  const number = Number(value);

  if (!Number.isFinite(number)) return "—";

  return `${number > 0 ? "+" : ""}${number.toFixed(2)}%`;
}

function normalizeToken(token, status = "Market data") {
  if (!token) return null;

  const address =
    token.mint ||
    token.address ||
    token.tokenAddress ||
    token.baseToken?.address ||
    "";

  const name =
    token.name ||
    token.baseToken?.name ||
    token.description ||
    "Unknown token";

  const symbol =
    token.symbol ||
    token.baseToken?.symbol ||
    "TOKEN";

  const price = Number(
    token.price ??
    token.priceUsd ??
    token.priceUsdValue
  );

  const marketCap = Number(
    token.marketCap ??
    token.fdv ??
    token.fullyDilutedValuation
  );

  const volume = Number(
    token.volume ??
    token.volume24h ??
    token.volume?.h24 ??
    token.volume?.H24
  );

  const change = Number(
    token.priceChange24h ??
    token.change ??
    token.priceChange?.h24 ??
    token.priceChange?.H24
  );

  const image =
    token.image ||
    token.imageUrl ||
    token.icon ||
    token.info?.imageUrl ||
    token.baseToken?.image ||
    "";

  const liquidity = Number(
    token.liquidity ??
    token.liquidityUsd ??
    token.liquidity?.usd
  );

  const url =
    token.url ||
    token.dexUrl ||
    "";

  return {
    ...token,
    address,
    mint: address,
    name,
    symbol,
    image,
    price,
    marketCap,
    volume,
    change,
    liquidity,
    url,
    status,
    description:
      token.description ||
      token.baseToken?.name ||
      "Live market information from available market data.",
  };
}

function Logo() {
  return (
    <div className="brand">
      <div className="brand-mark">S</div>
      <span>Solana Launchpad</span>
    </div>
  );
}

function SectionTitle({ eyebrow, title, description }) {
  return (
    <div className="section-heading">
      {eyebrow && <div className="eyebrow">{eyebrow}</div>}
      <h1>{title}</h1>
      {description && <p>{description}</p>}
    </div>
  );
}

function TokenAvatar({ token, size = 48 }) {
  return (
    <div
      className="token-avatar"
      style={{
        width: size,
        height: size,
        minWidth: size,
        overflow: "hidden",
        background: "linear-gradient(135deg, #8b6cff, #202433)",
      }}
    >
      {token.image ? (
        <img
          src={token.image}
          alt={token.name}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
          }}
          onError={(event) => {
            event.currentTarget.style.display = "none";
          }}
        />
      ) : (
        <span>{(token.symbol || "?").slice(0, 1)}</span>
      )}
    </div>
  );
}

function TokenCard({ token, onSelect }) {
  const positive = Number(token.change) >= 0;
  const hasChange = Number.isFinite(Number(token.change));

  return (
    <button
      className="token-card"
      onClick={() => onSelect(token)}
      type="button"
    >
      <div className="token-card-top">
        <TokenAvatar token={token} />

        <div className="token-identity">
          <strong>{token.name}</strong>
          <span>${token.symbol}</span>
        </div>

        {hasChange && (
          <span className={`change ${positive ? "positive" : "negative"}`}>
            {positive ? (
              <ArrowUpRight size={14} />
            ) : (
              <ArrowDownRight size={14} />
            )}
            {formatChange(token.change)}
          </span>
        )}
      </div>

      <p className="token-description">
        {token.description}
      </p>

      <div className="token-card-stats">
        <div>
          <span>Market cap</span>
          <strong>{formatCompactUSD(token.marketCap)}</strong>
        </div>

        <div>
          <span>24h volume</span>
          <strong>{formatCompactUSD(token.volume)}</strong>
        </div>

        <div>
          <span>Liquidity</span>
          <strong>{formatCompactUSD(token.liquidity)}</strong>
        </div>
      </div>

      <div className="token-card-footer">
        <span className="token-status">{token.status}</span>

        <span className="view-token">
          View token <ArrowUpRight size={14} />
        </span>
      </div>
    </button>
  );
}

function TokenTable({ tokens, onSelect }) {
  return (
    <div className="table-wrapper">
      <table className="token-table">
        <thead>
          <tr>
            <th>Token</th>
            <th>Price</th>
            <th>Market cap</th>
            <th>Volume</th>
            <th>24h</th>
            <th>Liquidity</th>
          </tr>
        </thead>

        <tbody>
          {tokens.map((token, index) => {
            const positive = Number(token.change) >= 0;

            return (
              <tr
                key={token.address || `${token.symbol}-${index}`}
                onClick={() => onSelect(token)}
              >
                <td>
                  <div className="table-token">
                    <TokenAvatar token={token} size={36} />

                    <div>
                      <strong>{token.name}</strong>
                      <span>${token.symbol}</span>
                    </div>
                  </div>
                </td>

                <td>{formatUSD(token.price)}</td>
                <td>{formatCompactUSD(token.marketCap)}</td>
                <td>{formatCompactUSD(token.volume)}</td>

                <td className={positive ? "positive" : "negative"}>
                  {formatChange(token.change)}
                </td>

                <td>{formatCompactUSD(token.liquidity)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function LoadingState({ message = "Loading market data..." }) {
  return (
    <div className="empty-state">
      <LoaderCircle size={34} className="loading-icon" />
      <h3>{message}</h3>
      <p>Please wait while the market data loads.</p>
    </div>
  );
}

function ErrorState({ message, onRetry }) {
  return (
    <div className="empty-state">
      <AlertCircle size={34} />
      <h3>Market data unavailable</h3>
      <p>{message}</p>

      <button
        className="secondary-button"
        onClick={onRetry}
        type="button"
      >
        <RefreshCw size={16} />
        Try again
      </button>
    </div>
  );
}

function CreateToken({ walletConnected }) {
  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState("");
  const [description, setDescription] = useState("");
  const [website, setWebsite] = useState("");
  const [twitter, setTwitter] = useState("");
  const [telegram, setTelegram] = useState("");
  const [image, setImage] = useState(null);

  function handleImage(event) {
    const file = event.target.files?.[0];

    if (file) {
      setImage(file);
    }
  }

  function handleSubmit(event) {
    event.preventDefault();

    if (!walletConnected) {
      alert("Connect your Solana wallet first.");
      return;
    }

    if (!name.trim() || !symbol.trim()) {
      alert("Enter a token name and symbol.");
      return;
    }

    alert(
      "Your token details are ready. Actual token creation is not enabled yet."
    );
  }

  return (
    <div className="create-layout">
      <div className="create-form-panel">
        <SectionTitle
          eyebrow="Launch a project"
          title="Create a token"
          description="Set up your token details before launching it on Solana."
        />

        <form className="create-form" onSubmit={handleSubmit}>
          <label>
            Token name
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Example: Moon Mission"
              maxLength={32}
              required
            />
          </label>

          <label>
            Token symbol
            <input
              value={symbol}
              onChange={(event) =>
                setSymbol(
                  event.target.value
                    .toUpperCase()
                    .replace(/[^A-Z0-9]/g, "")
                )
              }
              placeholder="MOON"
              maxLength={10}
              required
            />
          </label>

          <label>
            Description
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Describe your project..."
              rows={4}
              maxLength={500}
            />
          </label>

          <label>
            Token image
            <div className="upload-box">
              <ImagePlus size={24} />
              <span>{image ? image.name : "Choose an image"}</span>
              <small>PNG, JPG or WEBP</small>

              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleImage}
              />
            </div>
          </label>

          <div className="form-divider" />

          <div className="form-subheading">Social links</div>

          <label>
            Website
            <input
              value={website}
              onChange={(event) => setWebsite(event.target.value)}
              placeholder="https://yourwebsite.com"
            />
          </label>

          <label>
            X / Twitter
            <input
              value={twitter}
              onChange={(event) => setTwitter(event.target.value)}
              placeholder="https://x.com/yourproject"
            />
          </label>

          <label>
            Telegram
            <input
              value={telegram}
              onChange={(event) => setTelegram(event.target.value)}
              placeholder="https://t.me/yourproject"
            />
          </label>

          <button className="primary-button full-button" type="submit">
            <Rocket size={17} />
            Prepare token launch
          </button>

          <p className="form-note">
            Token creation is not connected yet. A real launch requires
            wallet approval, network fees and a working launch backend.
          </p>
        </form>
      </div>

      <div className="launch-info-panel">
        <div className="launch-info-icon">
          <Rocket size={28} />
        </div>

        <h2>Your project starts here.</h2>

        <p>
          Create your token identity, add your community links and prepare
          your launch.
        </p>

        <div className="launch-step">
          <span>01</span>
          <div>
            <strong>Token details</strong>
            <p>Name, symbol and description.</p>
          </div>
        </div>

        <div className="launch-step">
          <span>02</span>
          <div>
            <strong>Project identity</strong>
            <p>Upload an image and add your links.</p>
          </div>
        </div>

        <div className="launch-step">
          <span>03</span>
          <div>
            <strong>Wallet approval</strong>
            <p>Review and sign the launch transaction.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function TokenDetails({ token, onBack }) {
  const positive = Number(token.change) >= 0;
  const hasChange = Number.isFinite(Number(token.change));

  async function copyAddress() {
    if (!token.address) return;

    try {
      await navigator.clipboard.writeText(token.address);
      alert("Token address copied.");
    } catch {
      alert("Unable to copy the token address.");
    }
  }

  return (
    <div className="page-content">
      <button className="back-button" onClick={onBack} type="button">
        ← Back to tokens
      </button>

      <div className="token-detail-header">
        <TokenAvatar token={token} size={72} />

        <div>
          <h1>{token.name}</h1>
          <p>${token.symbol}</p>
        </div>

        {hasChange && (
          <span className={`change ${positive ? "positive" : "negative"}`}>
            {positive ? (
              <ArrowUpRight size={14} />
            ) : (
              <ArrowDownRight size={14} />
            )}
            {formatChange(token.change)}
          </span>
        )}
      </div>

      <div className="detail-stats-grid">
        <div className="stat-card">
          <span>Price</span>
          <strong>{formatUSD(token.price)}</strong>
        </div>

        <div className="stat-card">
          <span>Market cap</span>
          <strong>{formatCompactUSD(token.marketCap)}</strong>
        </div>

        <div className="stat-card">
          <span>24h volume</span>
          <strong>{formatCompactUSD(token.volume)}</strong>
        </div>

        <div className="stat-card">
          <span>Liquidity</span>
          <strong>{formatCompactUSD(token.liquidity)}</strong>
        </div>
      </div>

      <div className="detail-panel">
        <div className="panel-heading">
          <h2>Price chart</h2>
          <span>Historical chart integration is the next stage.</span>
        </div>

        <div className="chart-placeholder">
          <ChartNoAxesCombined size={42} />
          <p>Chart not connected yet</p>
        </div>
      </div>

      <div className="detail-panel">
        <h2>Token information</h2>
        <p>{token.description}</p>

        <div className="address-row">
          <span>Token address</span>
          <code>{shortenAddress(token.address)}</code>

          <button
            onClick={copyAddress}
            title="Copy address"
            type="button"
            disabled={!token.address}
          >
            <Copy size={16} />
          </button>
        </div>

        {token.url && (
          <div className="address-row">
            <span>Market page</span>
            <a
              href={token.url}
              target="_blank"
              rel="noreferrer"
            >
              Open market page <ExternalLink size={14} />
            </a>
          </div>
        )}
      </div>

      <div className="trade-panel">
        <h2>Trade {token.symbol}</h2>

        <p>
          Trading is not enabled until the transaction service and wallet
          signing flow have been verified.
        </p>

        <div className="trade-actions">
          <button className="primary-button" disabled type="button">
            Buy {token.symbol}
          </button>

          <button className="secondary-button" disabled type="button">
            Sell {token.symbol}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const { publicKey, connected } = useWallet();

  const {
    tokens: searchResults,
    latestProfiles,
    latestBoosted,
    topBoosted,
    loading,
    searching,
    error,
    search: searchMarket,
    clearSearch,
    refresh,
  } = useMarketData();

  const [activePage, setActivePage] = useState("trending");
  const [selectedToken, setSelectedToken] = useState(null);
  const [search, setSearch] = useState("");
  const [mobileMenu, setMobileMenu] = useState(false);

  useEffect(() => {
    const query = search.trim();

    if (!query) {
      clearSearch();
      return;
    }

    const timer = setTimeout(() => {
      searchMarket(query);
    }, 450);

    return () => clearTimeout(timer);
  }, [search, searchMarket, clearSearch]);

  const trendingTokens = useMemo(
    () =>
      (topBoosted || [])
        .map((token) => normalizeToken(token, "Top boosted"))
        .filter((token) => token?.address),
    [topBoosted]
  );

  const newTokens = useMemo(
    () =>
      (latestBoosted || [])
        .map((token) => normalizeToken(token, "Latest boosted"))
        .filter((token) => token?.address),
    [latestBoosted]
  );

  const profileTokens = useMemo(
    () =>
      (latestProfiles || [])
        .map((token) => normalizeToken(token, "Latest profile"))
        .filter((token) => token?.address),
    [latestProfiles]
  );

  const searchedTokens = useMemo(
    () =>
      (searchResults || [])
        .map((token) => normalizeToken(token, "Search result"))
        .filter((token) => token?.address),
    [searchResults]
  );

  const currentTokens = useMemo(() => {
    if (search.trim()) return searchedTokens;

    if (activePage === "new") return newTokens;

    if (activePage === "graduating") return [];

    return trendingTokens;
  }, [
    search,
    searchedTokens,
    activePage,
    newTokens,
    trendingTokens,
  ]);

  function navigate(page) {
    setActivePage(page);
    setSelectedToken(null);
    setMobileMenu(false);
  }

  function renderDiscoveryPage() {
    if (selectedToken) {
      return (
        <TokenDetails
          token={selectedToken}
          onBack={() => setSelectedToken(null)}
        />
      );
    }

    if (activePage === "create") {
      return <CreateToken walletConnected={connected} />;
    }

    if (activePage === "portfolio") {
      return (
        <div className="page-content">
          <SectionTitle
            eyebrow="Your wallet"
            title="Portfolio"
            description="Your token holdings and wallet activity will appear here."
          />

          {!connected ? (
            <div className="empty-state">
              <Wallet size={36} />
              <h3>Connect your wallet</h3>
              <p>Connect a Solana wallet to view your portfolio.</p>
            </div>
          ) : (
            <div className="empty-state">
              <ShieldCheck size={36} />
              <h3>Wallet connected</h3>
              <p>{shortenAddress(publicKey?.toBase58())}</p>
              <p>Portfolio balances are not connected yet.</p>
            </div>
          )}
        </div>
      );
    }

    if (activePage === "graduating") {
      return (
        <div className="page-content">
          <SectionTitle
            eyebrow="Launch milestones"
            title="Graduating tokens"
            description="Tokens approaching graduation will appear here when a verified graduation data source is connected."
          />

          <div className="empty-state">
            <Rocket size={36} />
            <h3>Graduation tracking not connected</h3>
            <p>
              We will not label tokens as graduating without reliable
              launchpad curve and graduation data.
            </p>
          </div>
        </div>
      );
    }

    const isSearching = Boolean(search.trim());

    const heading = isSearching
      ? {
          eyebrow: "Market search",
          title: "Search results",
          description: `Results for "${search.trim()}".`,
        }
      : activePage === "new"
        ? {
            eyebrow: "Recently boosted",
            title: "Latest tokens",
            description: "Explore recently boosted token profiles.",
          }
        : {
            eyebrow: "Discover projects",
            title: "Trending tokens",
            description: "Explore the tokens currently appearing in the top boosted feed.",
          };

    const displayTokens = isSearching
      ? searchedTokens
      : currentTokens;

    const isInitialLoading = loading && !isSearching && displayTokens.length === 0;

    return (
      <div className="page-content">
        <SectionTitle {...heading} />

        {!isSearching && (
          <div className="discovery-tabs">
            {[
              { id: "trending", label: "Trending", icon: Flame },
              { id: "new", label: "Latest", icon: Clock3 },
              { id: "graduating", label: "Graduating", icon: TrendingUp },
            ].map((item) => {
              const Icon = item.icon;

              return (
                <button
                  key={item.id}
                  className={activePage === item.id ? "active" : ""}
                  onClick={() => navigate(item.id)}
                  type="button"
                >
                  <Icon size={16} />
                  {item.label}
                </button>
              );
            })}
          </div>
        )}

        {isSearching && searching && (
          <div className="market-status">
            <LoaderCircle size={15} />
            Searching tokens...
          </div>
        )}

        {!isSearching && (
          <div className="market-toolbar">
            <span>
              {displayTokens.length} results
            </span>

            <button
              className="secondary-button"
              onClick={refresh}
              type="button"
              disabled={loading}
            >
              <RefreshCw size={15} />
              Refresh
            </button>
          </div>
        )}

        {isInitialLoading ? (
          <LoadingState />
        ) : error && displayTokens.length === 0 ? (
          <ErrorState message={error} onRetry={refresh} />
        ) : displayTokens.length > 0 ? (
          <>
            <div className="token-grid">
              {displayTokens.map((token, index) => (
                <TokenCard
                  key={token.address || `${token.symbol}-${index}`}
                  token={token}
                  onSelect={setSelectedToken}
                />
              ))}
            </div>

            <div className="all-tokens-heading">
              <div>
                <h2>All tokens</h2>
                <p>Market data from available discovery feeds</p>
              </div>

              <span>{displayTokens.length} results</span>
            </div>

            <TokenTable
              tokens={displayTokens}
              onSelect={setSelectedToken}
            />
          </>
        ) : (
          <div className="empty-state">
            {isSearching ? (
              <Search size={30} />
            ) : (
              <BarChart3 size={30} />
            )}

            <h3>
              {isSearching ? "No matching tokens" : "No tokens available"}
            </h3>

            <p>
              {isSearching
                ? "Try another token name, symbol or mint address."
                : "There are no results in this feed right now."}
            </p>
          </div>
        )}

        {!isSearching && activePage === "trending" && profileTokens.length > 0 && (
          <>
            <div className="all-tokens-heading">
              <div>
                <h2>Latest token profiles</h2>
                <p>Recently updated token profile listings</p>
              </div>

              <span>{profileTokens.length} results</span>
            </div>

            <div className="token-grid">
              {profileTokens.slice(0, 6).map((token, index) => (
                <TokenCard
                  key={token.address || `profile-${index}`}
                  token={token}
                  onSelect={setSelectedToken}
                />
              ))}
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <button
          className="mobile-menu-button"
          onClick={() => setMobileMenu(!mobileMenu)}
          aria-label="Toggle menu"
          type="button"
        >
          {mobileMenu ? <X size={21} /> : <Menu size={21} />}
        </button>

        <Logo />

        <div className="topbar-search">
          <Search size={17} />

          <input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setSelectedToken(null);
            }}
            placeholder="Search tokens..."
          />

          {search ? (
            <button
              type="button"
              onClick={() => setSearch("")}
              aria-label="Clear search"
            >
              <X size={15} />
            </button>
          ) : (
            <span>⌘ K</span>
          )}
        </div>

        <div className="topbar-actions">
          <div className={`connection-indicator ${connected ? "online" : ""}`}>
            <span />
            {connected ? "Connected" : "Wallet"}
          </div>

          <WalletMultiButton className="wallet-button" />
        </div>
      </header>

      <div className="main-layout">
        <aside className={`sidebar ${mobileMenu ? "mobile-open" : ""}`}>
          <div className="sidebar-label">MENU</div>

          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;

            return (
              <button
                key={item.id}
                className={`nav-item ${activePage === item.id ? "active" : ""}`}
                onClick={() => navigate(item.id)}
                type="button"
              >
                <Icon size={19} />
                <span>{item.label}</span>
              </button>
            );
          })}

          <div className="sidebar-divider" />

          <div className="sidebar-label">NETWORK</div>

          <div className="network-card">
            <div className="network-status">
              <span />
              Solana Mainnet
            </div>

            <small>Network selection</small>
          </div>

          <div className="sidebar-bottom">
            <div className="sidebar-bottom-icon">
              <ShieldCheck size={18} />
            </div>

            <div>
              <strong>Wallet-first</strong>
              <span>Your keys stay with you.</span>
            </div>
          </div>
        </aside>

        <main className="content">
          <div className="network-banner">
            <Activity size={15} />

            <span>
              Live discovery data — prices and token information are supplied
              by external market data feeds.
            </span>
          </div>

          {renderDiscoveryPage()}

          <footer className="app-footer">
            <span>Solana Launchpad</span>
            <span>Built on Solana</span>
            <span>Wallet-first access</span>
          </footer>
        </main>
      </div>
    </div>
  );
}
