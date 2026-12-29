
import { useCallback, useEffect, useState } from "react";
import { Connection, PublicKey } from "@solana/web3.js";
import {
  ArrowLeft,
  Copy,
  ExternalLink,
  TrendingUp,
  Activity,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  BarChart3,
  Droplets,
  Coins,
} from "lucide-react";

import TradePanel from "./TradePanel";
import { getTokenMarket } from "../lib/marketData";

const RPC_URL = "https://solana-rpc.publicnode.com";

const PUMP_PROGRAM_ID =
  "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P";

const connection = new Connection(RPC_URL, "confirmed");

const PUMP_CURVE_DISCRIMINATOR = [
  23, 183, 248, 55, 96, 216, 172, 96,
];

const INITIAL_REAL_TOKEN_RESERVES = 793_100_000_000_000n;

function shortenAddress(address) {
  if (!address) return "Not available";
  return `${address.slice(0, 6)}...${address.slice(-6)}`;
}

function formatUSD(value) {
  const number = Number(value);

  if (!Number.isFinite(number)) return "—";

  if (number < 0.000001) {
    return `$${number.toExponential(2)}`;
  }

  return number.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: number < 1 ? 8 : 2,
  });
}

function formatCompactUSD(value) {
  const number = Number(value);

  if (!Number.isFinite(number)) return "—";

  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: "compact",
    maximumFractionDigits: 2,
  }).format(number);
}

function formatChange(value) {
  const number = Number(value);

  if (!Number.isFinite(number)) return "—";

  return `${number > 0 ? "+" : ""}${number.toFixed(2)}%`;
}

function formatDate(timestamp) {
  if (!timestamp) return "Unknown";
  return new Date(timestamp * 1000).toLocaleString();
}

function readU64(buffer, offset) {
  return buffer.readBigUInt64LE(offset);
}

async function getPumpCurve(mint) {
  try {
    const mintKey = new PublicKey(mint);
    const programId = new PublicKey(PUMP_PROGRAM_ID);

    const [curveAddress] = PublicKey.findProgramAddressSync(
      [
        Buffer.from("bonding-curve"),
        mintKey.toBuffer(),
      ],
      programId
    );

    const curveInfo = await connection.getAccountInfo(
      curveAddress,
      "confirmed"
    );

    if (!curveInfo?.data || curveInfo.data.length < 49) {
      return null;
    }

    if (!curveInfo.owner.equals(programId)) {
      return null;
    }

    const curveData = curveInfo.data;

    const validDiscriminator =
      PUMP_CURVE_DISCRIMINATOR.every(
        (byte, index) => curveData[index] === byte
      );

    if (!validDiscriminator) {
      return null;
    }

    const virtualTokenReserves = readU64(curveData, 8);
    const virtualSolReserves = readU64(curveData, 16);
    const realTokenReserves = readU64(curveData, 24);
    const realSolReserves = readU64(curveData, 32);
    const tokenTotalSupply = readU64(curveData, 40);
    const complete = curveData[48] === 1;

    const soldTokens =
      INITIAL_REAL_TOKEN_RESERVES > realTokenReserves
        ? INITIAL_REAL_TOKEN_RESERVES - realTokenReserves
        : 0n;

    const progress = complete
      ? 100
      : Math.min(
          100,
          Math.max(
            0,
            Number(
              (soldTokens * 10000n) /
              INITIAL_REAL_TOKEN_RESERVES
            ) / 100
          )
        );

    return {
      virtualTokenReserves: virtualTokenReserves.toString(),
      virtualSolReserves: virtualSolReserves.toString(),
      realTokenReserves: realTokenReserves.toString(),
      realSolReserves: realSolReserves.toString(),
      tokenTotalSupply: tokenTotalSupply.toString(),
      progress,
      complete,
      curveAddress: curveAddress.toBase58(),
    };
  } catch (error) {
    console.error("Pump.fun curve detection error:", error);
    return null;
  }
}

async function getRecentActivity(mint) {
  try {
    const address = new PublicKey(mint);

    const signatures = await connection.getSignaturesForAddress(
      address,
      { limit: 8 },
      "confirmed"
    );

    return signatures || [];
  } catch (error) {
    console.error("Activity error:", error);
    return [];
  }
}

export default function TokenPage({
  token,
  mint: suppliedMint,
  onBack,
}) {
  const mint =
    suppliedMint ||
    token?.mint ||
    token?.address ||
    token?.tokenAddress ||
    token?.baseToken?.address ||
    "";

  const [market, setMarket] = useState(null);
  const [curve, setCurve] = useState(null);
  const [activity, setActivity] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const refreshMarket = useCallback(async () => {
    if (!mint) {
      setLoading(false);
      setError("Token mint address is missing.");
      return;
    }

    try {
      const data = await getTokenMarket(mint);
      setMarket(data);
      setError("");
    } catch (err) {
      console.error("Market refresh error:", err);
      setError(
        "Unable to load live market data. Showing available token information."
      );
    } finally {
      setLoading(false);
    }
  }, [mint]);

  const refreshOnChain = useCallback(async () => {
    if (!mint) return;

    try {
      const [curveData, activityData] = await Promise.all([
        getPumpCurve(mint),
        getRecentActivity(mint),
      ]);

      setCurve(curveData);
      setActivity(activityData);
    } catch (err) {
      console.error("On-chain refresh error:", err);
    }
  }, [mint]);

  const handleRefresh = async () => {
    setRefreshing(true);

    try {
      await Promise.all([
        refreshMarket(),
        refreshOnChain(),
      ]);
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (!mint) {
      setLoading(false);
      setError("Token mint address is missing.");
      return;
    }

    setLoading(true);

    refreshMarket();
    refreshOnChain();

    const marketInterval = setInterval(refreshMarket, 15000);
    const chainInterval = setInterval(refreshOnChain, 15000);

    return () => {
      clearInterval(marketInterval);
      clearInterval(chainInterval);
    };
  }, [mint, refreshMarket, refreshOnChain]);

  const tokenName =
    market?.name ||
    market?.baseToken?.name ||
    token?.name ||
    token?.baseToken?.name ||
    "Unknown Token";

  const tokenSymbol =
    market?.symbol ||
    market?.baseToken?.symbol ||
    token?.symbol ||
    token?.baseToken?.symbol ||
    "TOKEN";

  const image =
    market?.image ||
    market?.info?.imageUrl ||
    token?.image ||
    token?.imageUrl ||
    token?.icon ||
    "";

  const price =
    market?.price ??
    market?.priceUsd ??
    token?.price;

  const priceChange =
    market?.priceChange24h ??
    market?.priceChange?.h24 ??
    market?.change24h ??
    token?.priceChange24h ??
    token?.change;

  const liquidity =
    market?.liquidity?.usd ??
    market?.liquidity ??
    market?.liquidityUsd ??
    token?.liquidity;

  const volume =
    market?.volume?.h24 ??
    market?.volume ??
    market?.volume24h ??
    token?.volume;

  const marketCap =
    market?.marketCap ??
    market?.fdv ??
    token?.marketCap;

  const pairAddress =
    market?.pairAddress ||
    token?.pairAddress;

  const dexName =
    market?.dexId ||
    market?.dex ||
    token?.dexId ||
    token?.dex ||
    "DEX market";

  const chartUrl = pairAddress
    ? `https://dexscreener.com/solana/${pairAddress}?embed=1&theme=dark&trades=0&info=0`
    : null;

  const copyMint = async () => {
    if (!mint) return;

    try {
      await navigator.clipboard.writeText(mint);
    } catch (err) {
      console.error("Copy failed:", err);
    }
  };

  const isGraduated = curve?.complete === true;
  const hasDexMarket = Boolean(pairAddress);
  const hasPumpCurve = Boolean(curve);

  return (
    <div className="token-page">

      <button
        className="token-back-button"
        onClick={onBack}
        type="button"
      >
        <ArrowLeft size={18} />
        <span>Back to tokens</span>
      </button>

      {error && (
        <div className="token-error">
          <AlertCircle size={17} />
          <span>{error}</span>
        </div>
      )}

      <section className="token-overview-card">

        <div className="token-overview-top">

          <div className="token-identity">

            <div className="token-avatar">
              {image ? (
                <img src={image} alt={tokenName} />
              ) : (
                <span>
                  {tokenSymbol.slice(0, 1).toUpperCase()}
                </span>
              )}
            </div>

            <div className="token-identity-details">
              <h1>{tokenName}</h1>

              <span className="token-symbol">
                ${tokenSymbol}
              </span>

              <button
                className="token-mint-copy"
                onClick={copyMint}
                type="button"
              >
                <span>{shortenAddress(mint)}</span>
                <Copy size={13} />
              </button>
            </div>

          </div>

          <div className="token-price-block">
            <span className="token-price-label">
              Current price
            </span>

            <strong className="token-live-price">
              {loading && !market
                ? "Loading..."
                : formatUSD(price)}
            </strong>

            <span
              className={`token-price-change ${
                Number(priceChange) >= 0
                  ? "positive"
                  : "negative"
              }`}
            >
              <TrendingUp size={14} />
              {formatChange(priceChange)} (24h)
            </span>
          </div>

        </div>

        <div className="token-stat-grid">

          <div className="token-stat-card">
            <span>Market cap</span>
            <strong>{formatCompactUSD(marketCap)}</strong>
          </div>

          <div className="token-stat-card">
            <span>24h volume</span>
            <strong>{formatCompactUSD(volume)}</strong>
          </div>

          <div className="token-stat-card">
            <span>Liquidity</span>
            <strong>{formatCompactUSD(liquidity)}</strong>
          </div>

          <div className="token-stat-card">
            <span>24h change</span>
            <strong
              className={
                Number(priceChange) >= 0
                  ? "positive"
                  : "negative"
              }
            >
              {formatChange(priceChange)}
            </strong>
          </div>

        </div>

      </section>

      <div className="token-page-layout">

        <main className="token-main-column">

          {/* PRICE CHART */}

          <section className="token-section-card token-chart-card">

            <div className="token-section-header">
              <div>
                <h2>Price chart</h2>
                <p>Live market activity</p>
              </div>

              <button
                className="token-refresh-button"
                onClick={handleRefresh}
                disabled={refreshing}
                type="button"
              >
                <RefreshCw
                  size={15}
                  className={refreshing ? "token-spin" : ""}
                />
                <span>Refresh</span>
              </button>
            </div>

            {chartUrl ? (
              <div className="token-chart-embed">
                <iframe
                  title={`${tokenName} price chart`}
                  src={chartUrl}
                  loading="lazy"
                  allow="clipboard-write"
                  referrerPolicy="origin"
                />
              </div>
            ) : (
              <div className="token-empty-state">
                {loading
                  ? "Loading chart..."
                  : "Chart data is not available yet."}
              </div>
            )}

          </section>

          {/* BONDING CURVE OR DEX MARKET */}

          <section className="token-section-card">

            <div className="token-section-header">
              <div>
                <h2>
                  {hasPumpCurve
                    ? "Bonding curve"
                    : "Market information"}
                </h2>

                <p>
                  {hasPumpCurve
                    ? "On-chain launch progress"
                    : "Decentralized exchange market"}
                </p>
              </div>

              <span className="token-live-indicator">
                <span />
                Live
              </span>
            </div>

            {hasPumpCurve ? (

              <>
                <div className="token-curve-status">

                  {isGraduated ? (
                    <>
                      <CheckCircle2 size={18} />
                      <strong>Graduated</strong>
                      <span>
                        Bonding curve completed
                      </span>
                    </>
                  ) : (
                    <>
                      <Activity size={18} />
                      <strong>Bonding curve active</strong>
                      <span>
                        Trading on the launch curve
                      </span>
                    </>
                  )}

                </div>

                <div className="token-curve-progress-header">
                  <span>Graduation progress</span>
                  <strong>
                    {curve.progress.toFixed(2)}%
                  </strong>
                </div>

                <div
                  className="token-curve-track"
                  role="progressbar"
                  aria-valuenow={curve.progress}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Bonding curve graduation progress"
                >
                  <div
                    className="token-curve-fill"
                    style={{
                      width: `${curve.progress}%`,
                    }}
                  />
                </div>

                <div className="token-curve-stats">

                  <div>
                    <span>Virtual SOL reserves</span>
                    <strong>
                      {(
                        Number(curve.virtualSolReserves) /
                        1_000_000_000
                      ).toFixed(3)} SOL
                    </strong>
                  </div>

                  <div>
                    <span>Real SOL reserves</span>
                    <strong>
                      {(
                        Number(curve.realSolReserves) /
                        1_000_000_000
                      ).toFixed(3)} SOL
                    </strong>
                  </div>

                  <div>
                    <span>Tokens remaining</span>
                    <strong>
                      {(
                        Number(curve.realTokenReserves) /
                        1_000_000
                      ).toLocaleString("en-US", {
                        maximumFractionDigits: 2,
                      })}
                    </strong>
                  </div>

                  <div>
                    <span>Total token supply</span>
                    <strong>
                      {(
                        Number(curve.tokenTotalSupply) /
                        1_000_000
                      ).toLocaleString("en-US", {
                        maximumFractionDigits: 0,
                      })}
                    </strong>
                  </div>

                </div>

                {isGraduated && (
                  <div className="token-graduated-message">
                    The bonding curve is complete. Trading may
                    continue through the migrated market.
                  </div>
                )}

              </>

            ) : hasDexMarket ? (

              <div className="token-dex-market">

                <div className="token-curve-status">
                  <BarChart3 size={18} />
                  <strong>DEX market detected</strong>
                  <span>{dexName}</span>
                </div>

                <p className="token-dex-description">
                  This token has a market pair on a decentralized
                  exchange. A Pump.fun bonding curve was not
                  detected, so bonding-curve progress is not
                  displayed.
                </p>

                <div className="token-curve-stats">

                  <div>
                    <span>DEX</span>
                    <strong>{dexName}</strong>
                  </div>

                  <div>
                    <span>Market liquidity</span>
                    <strong>
                      {formatCompactUSD(liquidity)}
                    </strong>
                  </div>

                  <div>
                    <span>24h trading volume</span>
                    <strong>
                      {formatCompactUSD(volume)}
                    </strong>
                  </div>

                  <div>
                    <span>Token price</span>
                    <strong>
                      {formatUSD(price)}
                    </strong>
                  </div>

                </div>

                <div className="token-graduated-message">
                  Market trading is available through the
                  detected DEX pair. This does not establish
                  whether the token previously graduated from
                  a bonding curve.
                </div>

                <a
                  className="token-dex-link"
                  href={`https://dexscreener.com/solana/${pairAddress}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <ExternalLink size={15} />
                  View DEX market
                </a>

              </div>

            ) : (

              <div className="token-empty-state">
                {loading
                  ? "Loading market information..."
                  : "No supported bonding curve or DEX market pair was found for this token."}
              </div>

            )}

          </section>

          {/* TOKEN INFORMATION */}

          <section className="token-section-card">

            <div className="token-section-header">
              <div>
                <h2>Token information</h2>
                <p>Contract and market details</p>
              </div>
            </div>

            <div className="token-info-list">

              <div className="token-info-row">
                <span>Token name</span>
                <strong>{tokenName}</strong>
              </div>

              <div className="token-info-row">
                <span>Symbol</span>
                <strong>${tokenSymbol}</strong>
              </div>

              <div className="token-info-row">
                <span>Contract address</span>

                <button
                  className="token-info-address"
                  onClick={copyMint}
                  type="button"
                >
                  {shortenAddress(mint)}
                  <Copy size={13} />
                </button>
              </div>

              {curve && (
                <div className="token-info-row">
                  <span>Bonding curve</span>

                  <a
                    href={`https://solscan.io/account/${curve.curveAddress}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    View account
                    <ExternalLink size={13} />
                  </a>
                </div>
              )}

              {pairAddress && (
                <div className="token-info-row">
                  <span>Market pair</span>

                  <a
                    href={`https://dexscreener.com/solana/${pairAddress}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    View pair
                    <ExternalLink size={13} />
                  </a>
                </div>
              )}

            </div>

          </section>

          {/* RECENT ACTIVITY */}

          <section className="token-section-card">

            <div className="token-section-header">
              <div>
                <h2>Recent activity</h2>
                <p>Recent on-chain transactions</p>
              </div>

              <Activity size={18} />
            </div>

            {activity.length > 0 ? (

              <div className="token-activity-list">

                {activity.map((item) => (
                  <a
                    key={item.signature}
                    className="token-activity-row"
                    href={`https://solscan.io/tx/${item.signature}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <div className="token-activity-icon">
                      <Activity size={15} />
                    </div>

                    <div className="token-activity-details">
                      <strong>
                        {shortenAddress(item.signature)}
                      </strong>

                      <span>
                        {formatDate(item.blockTime)}
                      </span>
                    </div>

                    <ExternalLink size={15} />
                  </a>
                ))}

              </div>

            ) : (

              <div className="token-empty-state">
                No recent activity available.
              </div>

            )}

          </section>

        </main>

        {/* TRADING PANEL */}

        <aside className="token-trade-column">
          <TradePanel
            mint={mint}
            graduated={isGraduated}
          />
        </aside>

      </div>

    </div>
  );
}
