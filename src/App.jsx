import React, { useMemo, useState } from "react";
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
  ChevronDown,
  ArrowUpRight,
  ArrowDownRight,
  BarChart3,
  CircleDollarSign,
  Rocket,
  Wallet,
  ImagePlus,
  Settings,
  Globe,
  ShieldCheck,
  Activity,
  ChartNoAxesCombined,
} from "lucide-react";

const COLORS = {
  background: "#08090d",
  surface: "#101218",
  card: "#141720",
  border: "#252936",
  text: "#f5f6fa",
  muted: "#9298a7",
  purple: "#8b6cff",
  green: "#31d69a",
  red: "#ff647c",
};

const SAMPLE_TOKENS = [
  {
    symbol: "MOON",
    name: "Moon Mission",
    address: "Mo0n111111111111111111111111111111111111111",
    price: "$0.00042",
    marketCap: "$42.8K",
    volume: "$18.4K",
    change: "+24.8%",
    holders: 384,
    status: "Trending",
    color: "#8266ff",
    description: "The next mission starts here.",
  },
  {
    symbol: "CATX",
    name: "Cat X",
    address: "CatX111111111111111111111111111111111111111",
    price: "$0.00128",
    marketCap: "$128K",
    volume: "$52.1K",
    change: "+18.2%",
    holders: 1290,
    status: "Trending",
    color: "#f4a261",
    description: "The internet belongs to cats.",
  },
  {
    symbol: "SOLBOY",
    name: "Sol Boy",
    address: "So1B111111111111111111111111111111111111111",
    price: "$0.000089",
    marketCap: "$8.9K",
    volume: "$3.2K",
    change: "+8.6%",
    holders: 92,
    status: "New",
    color: "#31d69a",
    description: "Born on Solana.",
  },
  {
    symbol: "PEPPER",
    name: "Pepper Coin",
    address: "PepP111111111111111111111111111111111111111",
    price: "$0.00210",
    marketCap: "$210K",
    volume: "$96.5K",
    change: "-4.3%",
    holders: 2180,
    status: "Graduating",
    color: "#ff647c",
    description: "A little spice for the blockchain.",
  },
  {
    symbol: "FROG",
    name: "Frog Club",
    address: "Fr0g111111111111111111111111111111111111111",
    price: "$0.00031",
    marketCap: "$31K",
    volume: "$11.8K",
    change: "+12.5%",
    holders: 265,
    status: "New",
    color: "#75c96b",
    description: "Welcome to the pond.",
  },
];

const NAV_ITEMS = [
  { id: "trending", label: "Trending", icon: Flame },
  { id: "new", label: "New tokens", icon: Clock3 },
  { id: "graduating", label: "Graduating", icon: Rocket },
  { id: "create", label: "Create token", icon: Plus },
  { id: "portfolio", label: "Portfolio", icon: Wallet },
];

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
        background: `linear-gradient(135deg, ${token.color}, #202433)`,
      }}
    >
      {token.symbol.slice(0, 1)}
    </div>
  );
}

function TokenCard({ token, onSelect }) {
  const positive = token.change.startsWith("+");

  return (
    <button className="token-card" onClick={() => onSelect(token)}>
      <div className="token-card-top">
        <TokenAvatar token={token} />
        <div className="token-identity">
          <strong>{token.name}</strong>
          <span>${token.symbol}</span>
        </div>
        <span className={`change ${positive ? "positive" : "negative"}`}>
          {positive ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
          {token.change}
        </span>
      </div>

      <p className="token-description">{token.description}</p>

      <div className="token-card-stats">
        <div>
          <span>Market cap</span>
          <strong>{token.marketCap}</strong>
        </div>
        <div>
          <span>Volume</span>
          <strong>{token.volume}</strong>
        </div>
        <div>
          <span>Holders</span>
          <strong>{token.holders.toLocaleString()}</strong>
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
            <th>Holders</th>
          </tr>
        </thead>
        <tbody>
          {tokens.map((token) => (
            <tr key={token.address} onClick={() => onSelect(token)}>
              <td>
                <div className="table-token">
                  <TokenAvatar token={token} size={36} />
                  <div>
                    <strong>{token.name}</strong>
                    <span>${token.symbol}</span>
                  </div>
                </div>
              </td>
              <td>{token.price}</td>
              <td>{token.marketCap}</td>
              <td>{token.volume}</td>
              <td
                className={
                  token.change.startsWith("+") ? "positive" : "negative"
                }
              >
                {token.change}
              </td>
              <td>{token.holders.toLocaleString()}</td>
            </tr>
          ))}
        </tbody>
      </table>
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
    if (file) setImage(file);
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
      "Token details are ready. Token creation will be enabled after the launch backend is connected."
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
              onChange={(e) => setName(e.target.value)}
              placeholder="Example: Moon Mission"
              maxLength={32}
            />
          </label>

          <label>
            Token symbol
            <input
              value={symbol}
              onChange={(e) =>
                setSymbol(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))
              }
              placeholder="MOON"
              maxLength={10}
            />
          </label>

          <label>
            Description
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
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
              onChange={(e) => setWebsite(e.target.value)}
              placeholder="https://yourwebsite.com"
            />
          </label>

          <label>
            X / Twitter
            <input
              value={twitter}
              onChange={(e) => setTwitter(e.target.value)}
              placeholder="https://x.com/yourproject"
            />
          </label>

          <label>
            Telegram
            <input
              value={telegram}
              onChange={(e) => setTelegram(e.target.value)}
              placeholder="https://t.me/yourproject"
            />
          </label>

          <button className="primary-button full-button" type="submit">
            <Rocket size={17} />
            Prepare token launch
          </button>

          <p className="form-note">
            Launching a token requires a wallet signature and network fees.
            Nothing is deployed by this preview form.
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
  const positive = token.change.startsWith("+");

  return (
    <div className="page-content">
      <button className="back-button" onClick={onBack}>
        ← Back to tokens
      </button>

      <div className="token-detail-header">
        <TokenAvatar token={token} size={72} />
        <div>
          <h1>{token.name}</h1>
          <p>${token.symbol}</p>
        </div>
        <span className={`change ${positive ? "positive" : "negative"}`}>
          {token.change}
        </span>
      </div>

      <div className="detail-stats-grid">
        <div className="stat-card">
          <span>Price</span>
          <strong>{token.price}</strong>
        </div>
        <div className="stat-card">
          <span>Market cap</span>
          <strong>{token.marketCap}</strong>
        </div>
        <div className="stat-card">
          <span>24h volume</span>
          <strong>{token.volume}</strong>
        </div>
        <div className="stat-card">
          <span>Holders</span>
          <strong>{token.holders.toLocaleString()}</strong>
        </div>
      </div>

      <div className="detail-panel">
        <div className="panel-heading">
          <h2>Price chart</h2>
          <span>Chart data will appear when market data is connected.</span>
        </div>
        <div className="chart-placeholder">
          <ChartNoAxesCombined size={42} />
          <p>Live chart not connected yet</p>
        </div>
      </div>

      <div className="detail-panel">
        <h2>Token information</h2>
        <p>{token.description}</p>
        <div className="address-row">
          <span>Token address</span>
          <code>{token.address}</code>
          <button
            onClick={() => navigator.clipboard?.writeText(token.address)}
            title="Copy address"
          >
            <Copy size={16} />
          </button>
        </div>
      </div>

      <div className="trade-panel">
        <h2>Trade {token.symbol}</h2>
        <p>
          Trading becomes available after the on-chain transaction service
          is connected.
        </p>
        <div className="trade-actions">
          <button className="primary-button" disabled>
            Buy {token.symbol}
          </button>
          <button className="secondary-button" disabled>
            Sell {token.symbol}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const { publicKey, connected } = useWallet();
  const [activePage, setActivePage] = useState("trending");
  const [selectedToken, setSelectedToken] = useState(null);
  const [search, setSearch] = useState("");
  const [mobileMenu, setMobileMenu] = useState(false);

  const filteredTokens = useMemo(() => {
    let result = [...SAMPLE_TOKENS];

    if (activePage === "new") {
      result = result.filter((token) => token.status === "New");
    }

    if (activePage === "graduating") {
      result = result.filter((token) => token.status === "Graduating");
    }

    if (search.trim()) {
      const query = search.toLowerCase();
      result = result.filter(
        (token) =>
          token.name.toLowerCase().includes(query) ||
          token.symbol.toLowerCase().includes(query) ||
          token.address.toLowerCase().includes(query)
      );
    }

    return result;
  }, [activePage, search]);

  function navigate(page) {
    setActivePage(page);
    setSelectedToken(null);
    setMobileMenu(false);
  }

  function renderPage() {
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
            description="Your token holdings and activity will appear here."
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
              <p>
                {publicKey?.toBase58()}
              </p>
              <p>Portfolio data is not connected yet.</p>
            </div>
          )}
        </div>
      );
    }

    const pageTitles = {
      trending: {
        eyebrow: "Discover projects",
        title: "Trending tokens",
        description: "Explore projects getting attention on Solana.",
      },
      new: {
        eyebrow: "Fresh launches",
        title: "New tokens",
        description: "Discover recently listed projects.",
      },
      graduating: {
        eyebrow: "Moving up",
        title: "Graduating tokens",
        description: "Projects approaching their next market milestone.",
      },
    };

    const heading = pageTitles[activePage] || pageTitles.trending;

    return (
      <div className="page-content">
        <SectionTitle {...heading} />

        <div className="discovery-tabs">
          {[
            { id: "trending", label: "Trending", icon: Flame },
            { id: "new", label: "New", icon: Clock3 },
            { id: "graduating", label: "Graduating", icon: TrendingUp },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                className={activePage === item.id ? "active" : ""}
                onClick={() => navigate(item.id)}
              >
                <Icon size={16} />
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="token-grid">
          {filteredTokens.map((token) => (
            <TokenCard
              key={token.address}
              token={token}
              onSelect={setSelectedToken}
            />
          ))}
        </div>

        <div className="all-tokens-heading">
          <div>
            <h2>All tokens</h2>
            <p>Explore available projects</p>
          </div>
          <span>{filteredTokens.length} results</span>
        </div>

        {filteredTokens.length > 0 ? (
          <TokenTable
            tokens={filteredTokens}
            onSelect={setSelectedToken}
          />
        ) : (
          <div className="empty-state">
            <Search size={30} />
            <h3>No tokens found</h3>
            <p>Try another search.</p>
          </div>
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
        >
          {mobileMenu ? <X size={21} /> : <Menu size={21} />}
        </button>

        <Logo />

        <div className="topbar-search">
          <Search size={17} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tokens..."
          />
          <span>⌘ K</span>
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
              Interface preview — sample token data, not live market data.
            </span>
          </div>

          {renderPage()}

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
