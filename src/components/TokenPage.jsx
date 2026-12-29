
import { useCallback, useEffect, useState } from "react";
import {
  Connection,
  PublicKey,
} from "@solana/web3.js";
import {
  ArrowLeft,
  Copy,
  ExternalLink,
  TrendingUp,
  Activity,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";
import TradePanel from "./TradePanel";
import { getTokenMarket } from "../lib/marketData";

const RPC_URL = "https://solana-rpc.publicnode.com";

const PUMP_PROGRAM_ID = new PublicKey(
  "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P"
);

const GLOBAL_ACCOUNT = new PublicKey(
  "4wTV1YmiEkRvAtNtsSGPtUrqRYQMe5SKy2uB4Jjaxnjf"
);

const connection = new Connection(RPC_URL, "confirmed");

const CURVE_DISCRIMINATOR = [
  23, 183, 248, 55, 96, 216, 172, 96,
];

function shortenAddress(address) {
  if (!address) return "Not available";
  return `${address.slice(0, 6)}...${address.slice(-6)}`;
}

function formatUSD(value) {
  if (
    value === null ||
    value === undefined ||
    !Number.isFinite(Number(value))
  ) {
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
  if (
    value === null ||
    value === undefined ||
    !Number.isFinite(Number(value))
  ) {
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
  if (
    value === null ||
    value === undefined ||
    !Number.isFinite(Number(value))
  ) {
    return "—";
  }

  const number = Number(value);

  return `${number > 0 ? "+" : ""}${number.toFixed(2)}%`;
}

function readU64(data, offset) {
  if (offset < 0 || offset + 8 > data.length) {
    throw new Error("The on-chain account data is incomplete.");
  }

  const view = new DataView(
    data.buffer,
    data.byteOffset,
    data.byteLength
  );

  return view.getBigUint64(offset, true);
}

function formatDate(timestamp) {
  if (!timestamp) return "Time unavailable";

  return new Date(timestamp * 1000).toLocaleString();
}

async function getPumpCurve(mint) {
  const mintKey = new PublicKey(mint);

  const [curveAddress] = PublicKey.findProgramAddressSync(
    [
      new TextEncoder().encode("bonding-curve"),
      mintKey.toBuffer(),
    ],
    PUMP_PROGRAM_ID
  );

  const [curveAccount, globalAccountInfo] = await Promise.all([
    connection.getAccountInfo(curveAddress, "confirmed"),
    connection.getAccountInfo(GLOBAL_ACCOUNT, "confirmed"),
  ]);

  if (
    !curveAccount ||
    !curveAccount.owner.equals(PUMP_PROGRAM_ID)
  ) {
    return null;
  }

  const data = curveAccount.data;

  if (data.length < 49) {
    throw new Error("The bonding curve account has an invalid layout.");
  }

  for (let i = 0; i < CURVE_DISCRIMINATOR.length; i++) {
    if (data[i] !== CURVE_DISCRIMINATOR[i]) {
      throw new Error("Unrecognized Pump.fun bonding curve account.");
    }
  }

  const virtualTokenReserves = readU64(data, 8);
  const virtualSolReserves = readU64(data, 16);
  const realTokenReserves = readU64(data, 24);
  const realSolReserves = readU64(data, 32);
  const totalSupply = readU64(data, 40);
  const complete = data[48] === 1;

  let initialRealTokenReserves = 0n;

  if (globalAccountInfo?.data?.length >= 89) {
    initialRealTokenReserves = readU64(
      globalAccountInfo.data,
      81
    );
  }

  let progress = null;

  if (initialRealTokenReserves > 0n) {
    const remaining = Number(realTokenReserves);
    const initial = Number(initialRealTokenReserves);

    if (
      Number.isFinite(remaining) &&
      Number.isFinite(initial) &&
      initial > 0
    ) {
      progress = Math.max(
        0,
        Math.min(100, ((initial - remaining) / initial) * 100)
      );
    }
  }

  return {
    address: curveAddress.toBase58(),
    virtualTokenReserves: virtualTokenReserves.toString(),
    virtualSolReserves: virtualSolReserves.toString(),
    realTokenReserves: realTokenReserves.toString(),
    realSolReserves: realSolReserves.toString(),
    totalSupply: totalSupply.toString(),
    realSol: Number(realSolReserves) / 1_000_000_000,
    progress,
    complete,
  };
}

async function getRecentActivity(address) {
  const publicKey = new PublicKey(address);

  const signatures = await connection.getSignaturesForAddress(
    publicKey,
    { limit: 8 },
    "confirmed"
  );

  return signatures.map((item) => ({
    signature: item.signature,
    blockTime: item.blockTime,
    slot: item.slot,
    failed: Boolean(item.err),
    confirmationStatus: item.confirmationStatus,
  }));
}

export default function TokenPage({ token, onBack }) {
  const [copied, setCopied] = useState(false);
  const [market, setMarket] = useState(token || null);
  const [refreshing, setRefreshing] = useState(false);
  const [marketError, setMarketError] = useState("");

  const [curve, setCurve] = useState(null);
  const [curveLoading, setCurveLoading] = useState(false);
  const [curveError, setCurveError] = useState("");

  const [activity, setActivity] = useState([]);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityError, setActivityError] = useState("");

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

  const refreshOnChain = useCallback(async () => {
    if (!mint) return;

    setCurveLoading(true);
    setActivityLoading(true);
    setCurveError("");
    setActivityError("");

    let curveResult = null;

    try {
      curveResult = await getPumpCurve(mint);
      setCurve(curveResult);
    } catch (error) {
      setCurve(null);
      setCurveError(
        error?.message || "Unable to read bonding curve data."
      );
    } finally {
      setCurveLoading(false);
    }

    try {
      const activityAddress =
        curveResult?.address ||
        market?.pairAddress ||
        mint;

      const records = await getRecentActivity(activityAddress);
      setActivity(records);
    } catch (error) {
      setActivity([]);
      setActivityError(
        error?.message || "Unable to load on-chain transactions."
      );
    } finally {
      setActivityLoading(false);
    }
  }, [mint, market?.pairAddress]);

  useEffect(() => {
    setMarket(token || null);
    setCurve(null);
    setActivity([]);
    setCurveError("");
    setActivityError("");
  }, [token]);

  useEffect(() => {
    if (!mint) return;

    refreshMarket();

    const interval = setInterval(refreshMarket, 15000);

    return () => clearInterval(interval);
  }, [mint, refreshMarket]);

  useEffect(() => {
    if (!mint) return;

    refreshOnChain();

    const interval = setInterval(refreshOnChain, 30000);

    return () => clearInterval(interval);
  }, [mint, refreshOnChain]);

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
  const pairAddress = current.pairAddress || null;

  const chartUrl = pairAddress
    ? `https://dexscreener.com/solana/${encodeURIComponent(pairAddress)}?embed=1&theme=dark&trades=0&info=0&chartStyle=1&interval=15`
    : null;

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
                <span className="token-header-mint">
                  {shortenAddress(mint)}
                </span>
              </div>

              <button
                className="token-copy-button"
                onClick={copyMint}
                disabled={!mint}
                type="button"
                aria-label="Copy contract address"
              >
                {copied ? (
                  <CheckCircle2 size={17} />
                ) : (
                  <Copy size={17} />
                )}
              </button>
            </div>

            <div className="token-price-panel">
              <div>
                <span className="token-price-label">
                  Current price
                </span>
                <strong>{formatUSD(current.price)}</strong>
              </div>

              <span
                className={`token-price-change ${
                  isPositive ? "positive" : "negative"
                }`}
              >
                {formatChange(priceChange)}
                <small>24h</small>
              </span>
            </div>

            <div className="token-stat-grid">
              <div className="token-stat">
                <span>Market cap</span>
                <strong>
                  {formatCompactUSD(current.marketCap)}
                </strong>
              </div>

              <div className="token-stat">
                <span>24h volume</span>
                <strong>
                  {formatCompactUSD(current.volume)}
                </strong>
              </div>

              <div className="token-stat">
                <span>Liquidity</span>
                <strong>
                  {formatCompactUSD(current.liquidity)}
                </strong>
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
                {refreshing
                  ? "Refreshing market data..."
                  : "Live market data"}
              </span>

              <button
                type="button"
                onClick={refreshMarket}
                disabled={refreshing}
                aria-label="Refresh market data"
              >
                <RefreshCw
                  size={16}
                  className={refreshing ? "spin" : ""}
                />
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
                <p>Live DexScreener market chart</p>
              </div>
              <TrendingUp size={20} />
            </div>

            {chartUrl ? (
              <>
                <div className="token-chart-embed">
                  <iframe
                    key={pairAddress}
                    title={`${current.symbol || "Token"} live price chart`}
                    src={chartUrl}
                    loading="lazy"
                    allow="clipboard-write"
                    referrerPolicy="origin"
                  />
                </div>

                <a
                  className="token-external-link"
                  href={
                    current.url ||
                    `https://dexscreener.com/solana/${encodeURIComponent(pairAddress)}`
                  }
                  target="_blank"
                  rel="noreferrer"
                >
                  Open full chart on DexScreener
                  <ExternalLink size={14} />
                </a>
              </>
            ) : (
              <div className="token-chart-placeholder">
                <Activity size={30} />
                <p>No active trading pair detected yet.</p>
                <span>
                  The live chart will appear when DexScreener identifies a
                  trading pair for this token.
                </span>
              </div>
            )}
          </section>

          <section className="token-curve-card">
            <div className="token-section-heading">
              <div>
                <h2>Bonding curve</h2>
                <p>On-chain Pump.fun curve status</p>
              </div>
              <Activity size={20} />
            </div>

            {curveLoading && !curve && (
              <p className="token-chain-loading">
                Reading curve account from Solana...
              </p>
            )}

            {curveError && (
              <p className="token-market-error" role="status">
                <AlertCircle size={15} />
                {curveError}
              </p>
            )}

            {!curveLoading && !curve && !curveError && (
              <p className="token-chain-loading">
                No active Pump.fun bonding curve was found for this token.
                It may use another launch or liquidity pool.
              </p>
            )}

            {curve && (
              <>
                <div className="token-curve-status">
                  {curve.complete ? (
                    <>
                      <CheckCircle2 size={17} />
                      Bonding curve completed
                    </>
                  ) : (
                    <>
                      <Activity size={17} />
                      Bonding curve active
                    </>
                  )}
                </div>

                <div className="token-curve-progress-heading">
                  <span>Curve progress</span>
                  <strong>
                    {curve.progress === null
                      ? "Unavailable"
                      : `${curve.progress.toFixed(2)}%`}
                  </strong>
                </div>

                <div
                  className="token-curve-progress-track"
                  role="progressbar"
                  aria-valuemin="0"
                  aria-valuemax="100"
                  aria-valuenow={curve.progress ?? 0}
                >
                  <div
                    className="token-curve-progress-fill"
                    style={{
                      width: `${curve.progress ?? 0}%`,
                    }}
                  />
                </div>

                <div className="token-curve-stats">
                  <div>
                    <span>Real SOL reserves</span>
                    <strong>{curve.realSol.toFixed(4)} SOL</strong>
                  </div>

                  <div>
                    <span>Real token reserves</span>
                    <strong>
                      {Number(curve.realTokenReserves).toLocaleString("en-US")}
                    </strong>
                  </div>
                </div>

                <a
                  className="token-external-link"
                  href={`https://solscan.io/account/${curve.address}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  View curve account on Solscan
                  <ExternalLink size={14} />
                </a>
              </>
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
                <p>On-chain transaction signatures</p>
              </div>

              <button
                type="button"
                onClick={refreshOnChain}
                disabled={activityLoading || curveLoading}
                aria-label="Refresh on-chain activity"
              >
                <RefreshCw
                  size={16}
                  className={activityLoading ? "spin" : ""}
                />
              </button>
            </div>

            {activityLoading && activity.length === 0 && (
              <p className="token-chain-loading">
                Loading transactions from Solana...
              </p>
            )}

            {activityError && (
              <p className="token-market-error" role="status">
                <AlertCircle size={15} />
                {activityError}
              </p>
            )}

            {!activityLoading &&
              !activityError &&
              activity.length === 0 && (
                <p className="token-chain-loading">
                  No recent transactions were returned by Solana.
                </p>
              )}

            {activity.length > 0 && (
              <div className="token-activity-list">
                {activity.map((item) => (
                  <a
                    className="token-activity-item"
                    href={`https://solscan.io/tx/${item.signature}`}
                    target="_blank"
                    rel="noreferrer"
                    key={item.signature}
                  >
                    <div className="token-activity-icon">
                      {item.failed ? (
                        <AlertCircle size={17} />
                      ) : (
                        <Activity size={17} />
                      )}
                    </div>

                    <div className="token-activity-details">
                      <strong>
                        {shortenAddress(item.signature)}
                      </strong>
                      <span>{formatDate(item.blockTime)}</span>
                    </div>

                    <div className="token-activity-status">
                      <span className={item.failed ? "negative" : "positive"}>
                        {item.failed ? "Failed" : "Confirmed"}
                      </span>
                      <ExternalLink size={13} />
                    </div>
                  </a>
                ))}
              </div>
            )}

            <p className="token-activity-note">
              These are transaction signatures returned for the detected
              curve, pool, or token account. Buy/sell amounts are not
              inferred from signatures.
            </p>
          </section>
        </div>

        <aside className="token-trade-column">
          <TradePanel mint={mint} />
        </aside>
      </div>
    </main>
  );
}
