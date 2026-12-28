
import React, { useMemo, useState } from "react";
import {
  Search,
  Wallet,
  Plus,
  TrendingUp,
  Flame,
  Rocket,
  Menu,
  X,
  Copy,
  ExternalLink,
  ArrowUpRight,
  CircleHelp,
} from "lucide-react";

import "./style.css";

const demoTokens = [
  { name: "Bonk", symbol: "BONK", price: "$0.000021", change: "+18.4%", volume: "$2.4M", marketCap: "$1.4B", tag: "Trending", color: "#F59E0B", icon: "B" },
  { name: "dogwifhat", symbol: "WIF", price: "$1.82", change: "+12.7%", volume: "$1.8M", marketCap: "$1.8B", tag: "Trending", color: "#D6A66B", icon: "W" },
  { name: "Popcat", symbol: "POPCAT", price: "$0.42", change: "+9.2%", volume: "$840K", marketCap: "$420M", tag: "New", color: "#F97316", icon: "P" },
  { name: "BOOK OF MEME", symbol: "BOME", price: "$0.0061", change: "-3.1%", volume: "$620K", marketCap: "$410M", tag: "New", color: "#8B5CF6", icon: "B" },
  { name: "Myro", symbol: "MYRO", price: "$0.087", change: "+6.8%", volume: "$390K", marketCap: "$85M", tag: "Graduating", color: "#22C55E", icon: "M" },
];

function App() {
  const [tab, setTab] = useState("Trending");
  const [search, setSearch] = useState("");
  const [wallet, setWallet] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);

  const tokens = useMemo(() => {
    return demoTokens.filter((token) => {
      const matchesSearch =
        token.name.toLowerCase().includes(search.toLowerCase()) ||
        token.symbol.toLowerCase().includes(search.toLowerCase());

      const matchesTab =
        tab === "All" ||
        (tab === "Trending" && token.tag === "Trending") ||
        (tab === "New" && token.tag === "New") ||
        (tab === "Graduating" && token.tag === "Graduating");

      return matchesSearch && matchesTab;
    });
  }, [tab, search]);

  async function connectWallet() {
    if (!window.solana?.isPhantom) {
      window.open("https://phantom.app/", "_blank", "noopener,noreferrer");
      return;
    }

    try {
      const response = await window.solana.connect();
      setWallet(response.publicKey.toString());
    } catch (error) {
      console.error("Wallet connection cancelled or failed:", error);
    }
  }

  function disconnectWallet() {
    window.solana?.disconnect?.();
    setWallet("");
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="/">
          <span className="brand-mark">S</span>
          <span>Solana<span className="brand-light">Launch</span></span>
        </a>

        <div className="search-box">
          <Search size={17} />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search tokens..."
          />
          <kbd>/</kbd>
        </div>

        <nav className="desktop-nav">
          <a className="active" href="#tokens">Explore</a>
          <a href="#how-it-works">How it works</a>
        </nav>

        <div className="header-actions">
          <button className="create-button" onClick={() => alert("Coin creation will be enabled in the next stage.")}>
            <Plus size={17} /> Create coin
          </button>

          <button className="wallet-button" onClick={wallet ? disconnectWallet : connectWallet}>
            <Wallet size={17} />
            {wallet ? `${wallet.slice(0, 4)}...${wallet.slice(-4)}` : "Connect wallet"}
          </button>

          <button className="mobile-menu" onClick={() => setMenuOpen(!menuOpen)}>
            {menuOpen ? <X /> : <Menu />}
          </button>
        </div>
      </header>

      {menuOpen && (
        <div className="mobile-nav">
          <a href="#tokens" onClick={() => setMenuOpen(false)}>Explore</a>
          <a href="#how-it-works" onClick={() => setMenuOpen(false)}>How it works</a>
        </div>
      )}

      <main>
        <section className="hero">
          <div className="hero-content">
            <div className="eyebrow"><span className="live-dot" /> THE SOLANA TOKEN LAUNCHPAD</div>
            <h1>Find the next<br /><span>big thing.</span></h1>
            <p>Discover new tokens, launch your own coin, and trade directly from your Solana wallet.</p>
            <div className="hero-actions">
              <a href="#tokens" className="primary-cta">Explore tokens <ArrowUpRight size={18} /></a>
              <button className="secondary-cta" onClick={() => alert("Coin creation will be enabled in the next stage.")}>
                <Plus size={18} /> Launch a coin
              </button>
            </div>
          </div>

          <div className="hero-card">
            <div className="hero-card-top">
              <span>MARKET OVERVIEW</span>
              <span className="market-live"><span className="live-dot" /> LIVE UI PREVIEW</span>
            </div>
            <div className="market-number">$2.84B</div>
            <div className="market-label">Example market capitalization</div>
            <div className="market-chart">
              <svg viewBox="0 0 420 130" preserveAspectRatio="none">
                <defs>
                  <linearGradient id="chartFill" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="#a78bfa" stopOpacity=".32" />
                    <stop offset="100%" stopColor="#a78bfa" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path d="M0 108 L28 98 L55 105 L82 75 L110 85 L137 60 L165 70 L192 45 L220 63 L247 38 L275 50 L302 24 L330 39 L357 15 L385 26 L420 5 L420 130 L0 130 Z" fill="url(#chartFill)" />
                <path d="M0 108 L28 98 L55 105 L82 75 L110 85 L137 60 L165 70 L192 45 L220 63 L247 38 L275 50 L302 24 L330 39 L357 15 L385 26 L420 5" fill="none" stroke="#a78bfa" strokeWidth="2.5" />
              </svg>
            </div>
            <div className="hero-card-bottom">
              <span>Solana ecosystem</span>
              <span>Illustrative data</span>
            </div>
          </div>
        </section>

        <section className="stats-strip">
          <div><span className="stat-label">NETWORK</span><strong>Solana</strong></div>
          <div><span className="stat-label">WALLET</span><strong>{wallet ? "Connected" : "Not connected"}</strong></div>
          <div><span className="stat-label">TOKEN LIST</span><strong>Demo preview</strong></div>
        </section>

        <section className="tokens-section" id="tokens">
          <div className="section-heading">
            <div>
              <div className="eyebrow">DISCOVER</div>
              <h2>Explore tokens</h2>
              <p>Find tokens and discover what's gaining attention.</p>
            </div>
            <button className="view-all" onClick={() => setTab("All")}>View all <ArrowUpRight size={16} /></button>
          </div>

          <div className="token-toolbar">
            <div className="tabs">
              <button className={tab === "Trending" ? "selected" : ""} onClick={() => setTab("Trending")}><Flame size={16} /> Trending</button>
              <button className={tab === "New" ? "selected" : ""} onClick={() => setTab("New")}><Plus size={16} /> New</button>
              <button className={tab === "Graduating" ? "selected" : ""} onClick={() => setTab("Graduating")}><Rocket size={16} /> Graduating</button>
            </div>
            <div className="network-label"><span className="solana-dot" /> Solana network</div>
          </div>

          <div className="token-table">
            <div className="token-table-head">
              <span>NAME</span><span>PRICE</span><span>24H CHANGE</span><span>VOLUME</span><span>MARKET CAP</span><span></span>
            </div>

            {tokens.length ? tokens.map((token) => (
              <div className="token-row" key={token.symbol}>
                <div className="token-name">
                  <div className="token-avatar" style={{ background: token.color }}>{token.icon}</div>
                  <div><strong>{token.name}</strong><small>${token.symbol}</small></div>
                </div>
                <span className="token-price">{token.price}</span>
                <span className={token.change.startsWith("-") ? "negative" : "positive"}>{token.change}</span>
                <span className="token-muted">{token.volume}</span>
                <span className="token-muted">{token.marketCap}</span>
                <button className="trade-button" onClick={connectWallet}>Trade <ArrowUpRight size={14} /></button>
              </div>
            )) : (
              <div className="empty-state">No tokens match your search.</div>
            )}
          </div>

          <div className="demo-note">
            <CircleHelp size={15} />
            Token names, prices, volume, and market caps above are sample data. Live on-chain token data will be connected in the next stage.
          </div>
        </section>

        <section className="how-section" id="how-it-works">
          <div className="eyebrow">GET STARTED</div>
          <h2>Three steps. One wallet.</h2>
          <div className="steps-grid">
            <div className="step-card"><span>01</span><Wallet /><h3>Connect wallet</h3><p>Use your Solana wallet as your account. No email or password required.</p></div>
            <div className="step-card"><span>02</span><Plus /><h3>Create or discover</h3><p>Launch your own token or explore new projects on Solana.</p></div>
            <div className="step-card"><span>03</span><TrendingUp /><h3>Trade on-chain</h3><p>Review each transaction and approve it directly in your wallet.</p></div>
          </div>
        </section>
      </main>

      <footer>
        <a className="brand" href="#"><span className="brand-mark">S</span><span>Solana<span className="brand-light">Launch</span></span></a>
        <span>Built for the Solana ecosystem.</span>
        <span className="footer-links"><a href="#tokens">Explore</a><a href="#how-it-works">How it works</a></span>
      </footer>
    </div>
  );
}

export default App;

