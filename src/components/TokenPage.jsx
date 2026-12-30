
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";

import { Connection, PublicKey } from "@solana/web3.js";

import {
  ArrowLeft,
  ArrowUpRight,
  ArrowDownRight,
  Copy,
  ExternalLink,
  TrendingUp,
  Activity,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  BarChart3,
  Clock3,
  Droplets,
  Zap,
} from "lucide-react";

import TradePanel from "./TradePanel";

import {
  getTokenMarket,
  getTokenChart,
} from "../lib/marketData";

const RPC_URL = "https://solana-rpc.publicnode.com";

const PUMP_PROGRAM_ID =
  "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P";

const connection = new Connection(RPC_URL, "confirmed");

const PUMP_CURVE_DISCRIMINATOR = [
  23, 183, 248, 55, 96, 216, 172, 96,
];

const INITIAL_REAL_TOKEN_RESERVES =
  793_100_000_000_000n;

const CHART_INTERVALS = [
  { label: "1M", value: "minute" },
  { label: "1H", value: "hour" },
  { label: "1D", value: "day" },
];

/* ---------------------------------------
   FORMATTERS
--------------------------------------- */

function shortenAddress(address) {
  if (!address) return "Not available";

  return `${address.slice(0, 6)}...${address.slice(-6)}`;
}

function formatUSD(value) {
  const number = Number(value);

  if (!Number.isFinite(number)) return "—";

  if (number === 0) return "$0.00";

  if (Math.abs(number) < 0.000001) {
    return `$${number.toExponential(2)}`;
  }

  return number.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits:
      number < 1 ? 8 : 2,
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

function formatNumber(value) {
  const number = Number(value);

  if (!Number.isFinite(number)) return "—";

  return new Intl.NumberFormat("en-US", {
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

function formatChartDate(timestamp, interval) {
  const date = new Date(timestamp * 1000);

  if (interval === "minute") {
    return date.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  return date.toLocaleDateString([], {
    month: "short",
    day: "numeric",
  });
}

function readU64(buffer, offset) {
  return buffer.readBigUInt64LE(offset);
}

/* ---------------------------------------
   PUMP BONDING CURVE
--------------------------------------- */

async function getPumpCurve(mint) {
  try {
    const mintKey = new PublicKey(mint);

    const programId = new PublicKey(
      PUMP_PROGRAM_ID
    );

    const [curveAddress] =
      PublicKey.findProgramAddressSync(
        [
          Buffer.from("bonding-curve"),
          mintKey.toBuffer(),
        ],
        programId
      );

    const curveInfo =
      await connection.getAccountInfo(
        curveAddress,
        "confirmed"
      );

    if (
      !curveInfo?.data ||
      curveInfo.data.length < 49
    ) {
      return null;
    }

    if (!curveInfo.owner.equals(programId)) {
      return null;
    }

    const curveData = curveInfo.data;

    const validDiscriminator =
      PUMP_CURVE_DISCRIMINATOR.every(
        (byte, index) =>
          curveData[index] === byte
      );

    if (!validDiscriminator) return null;

    const virtualTokenReserves =
      readU64(curveData, 8);

    const virtualSolReserves =
      readU64(curveData, 16);

    const realTokenReserves =
      readU64(curveData, 24);

    const realSolReserves =
      readU64(curveData, 32);

    const tokenTotalSupply =
      readU64(curveData, 40);

    const complete = curveData[48] === 1;

    const soldTokens =
      INITIAL_REAL_TOKEN_RESERVES >
      realTokenReserves
        ? INITIAL_REAL_TOKEN_RESERVES -
          realTokenReserves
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
      virtualTokenReserves:
        virtualTokenReserves.toString(),

      virtualSolReserves:
        virtualSolReserves.toString(),

      realTokenReserves:
        realTokenReserves.toString(),

      realSolReserves:
        realSolReserves.toString(),

      tokenTotalSupply:
        tokenTotalSupply.toString(),

      progress,
      complete,

      curveAddress:
        curveAddress.toBase58(),
    };
  } catch (error) {
    console.error(
      "Bonding curve detection error:",
      error
    );

    return null;
  }
}

/* ---------------------------------------
   ON-CHAIN ACTIVITY
--------------------------------------- */

async function getRecentActivity(mint) {
  try {
    const address = new PublicKey(mint);

    return await connection.getSignaturesForAddress(
      address,
      { limit: 10 },
      "confirmed"
    );
  } catch (error) {
    console.error(
      "Activity error:",
      error
    );

    return [];
  }
}

/* ---------------------------------------
   ADVANCED CANDLESTICK CHART
--------------------------------------- */

function PriceChart({
  candles,
  interval,
  onIntervalChange,
  loading,
  error,
}) {
  const chart = useMemo(() => {
    if (!candles?.length) return null;

    const width = 1000;
    const height = 340;

    const padding = {
      top: 20,
      bottom: 30,
      left: 12,
      right: 85,
    };

    const chartWidth =
      width - padding.left - padding.right;

    const chartHeight =
      height - padding.top - padding.bottom;

    const values = candles.flatMap((candle) => [
      candle.high,
      candle.low,
    ]);

    const min = Math.min(...values);
    const max = Math.max(...values);

    const difference = max - min || max * 0.01 || 1;

    const extra = difference * 0.08;

    const minimum = min - extra;
    const maximum = max + extra;

    const y = (price) =>
      padding.top +
      ((maximum - price) /
        (maximum - minimum)) *
        chartHeight;

    const x = (index) =>
      padding.left +
      (index / Math.max(1, candles.length)) *
        chartWidth +
      chartWidth / candles.length / 2;

    const candleWidth = Math.max(
      2,
      Math.min(10, chartWidth / candles.length * 0.62)
    );

    const points = candles.map(
      (candle, index) => ({
        ...candle,
        x: x(index),
        openY: y(candle.open),
        closeY: y(candle.close),
        highY: y(candle.high),
        lowY: y(candle.low),
        positive: candle.close >= candle.open,
      })
    );

    const last = candles[candles.length - 1];

    const first = candles[0];

    const change =
      first.open > 0
        ? ((last.close - first.open) /
            first.open) *
          100
        : null;

    return {
      width,
      height,
      padding,
      chartWidth,
      chartHeight,
      minimum,
      maximum,
      points,
      candleWidth,
      lastPrice: last.close,
      change,
      grid: [0, 1, 2, 3, 4].map(
        (step) => ({
          y:
            padding.top +
            (step / 4) * chartHeight,

          price:
            maximum -
            (step / 4) *
              (maximum - minimum),
        })
      ),
    };
  }, [candles]);

  return (
    <div className="ph-chart">

      <div className="ph-chart-toolbar">

        <div className="ph-chart-heading">
          <span className="ph-live-dot" />
          <span>MARKET CHART</span>
          <span className="ph-chart-live-label">
            {loading ? "UPDATING" : "LIVE DATA"}
          </span>
        </div>

        <div className="ph-chart-intervals">
          {CHART_INTERVALS.map((item) => (
            <button
              key={item.value}
              type="button"
              className={
                interval === item.value
                  ? "active"
                  : ""
              }
              onClick={() =>
                onIntervalChange(item.value)
              }
            >
              {item.label}
            </button>
          ))}
        </div>

      </div>

      {error ? (
        <div className="token-empty-state">
          <AlertCircle size={18} />
          {error}
        </div>
      ) : !chart ? (
        <div className="token-empty-state">
          {loading
            ? "Loading historical market data..."
            : "No chart data available for this market yet."}
        </div>
      ) : (
        <>
          <div className="ph-chart-price">
            <strong>
              {formatUSD(chart.lastPrice)}
            </strong>

            <span
              className={
                Number(chart.change) >= 0
                  ? "positive"
                  : "negative"
              }
            >
              {formatChange(chart.change)}
            </span>
          </div>

          <div className="ph-chart-canvas">

            <svg
              viewBox={`0 0 ${chart.width} ${chart.height}`}
              preserveAspectRatio="none"
              role="img"
              aria-label="Token candlestick price chart"
            >

              {chart.grid.map((line, index) => (
                <g key={index}>
                  <line
                    x1={chart.padding.left}
                    x2={chart.width - chart.padding.right}
                    y1={line.y}
                    y2={line.y}
                    stroke="#26312c"
                    strokeDasharray="4 5"
                  />

                  <text
                    x={chart.width - chart.padding.right + 9}
                    y={line.y + 4}
                    fill="#84918a"
                    fontSize="12"
                  >
                    {formatUSD(line.price)}
                  </text>
                </g>
              ))}

              {chart.points.map(
                (candle, index) => {
                  const color = candle.positive
                    ? "#00e599"
                    : "#ff5964";

                  const bodyTop = Math.min(
                    candle.openY,
                    candle.closeY
                  );

                  const bodyHeight = Math.max(
                    1.5,
                    Math.abs(
                      candle.closeY -
                        candle.openY
                    )
                  );

                  return (
                    <g key={`${candle.time}-${index}`}>
                      <line
                        x1={candle.x}
                        x2={candle.x}
                        y1={candle.highY}
                        y2={candle.lowY}
                        stroke={color}
                        strokeWidth="1.5"
                      />

                      <rect
                        x={
                          candle.x -
                          chart.candleWidth / 2
                        }
                        y={bodyTop}
                        width={chart.candleWidth}
                        height={bodyHeight}
                        fill={color}
                        rx="1"
                      />
                    </g>
                  );
                }
              )}

              <line
                x1={chart.padding.left}
                x2={chart.width - chart.padding.right}
                y1={
                  chart.points[
                    chart.points.length - 1
                  ].closeY
                }
                y2={
                  chart.points[
                    chart.points.length - 1
                  ].closeY
                }
                stroke="#00e599"
                strokeDasharray="5 5"
                opacity="0.8"
              />

            </svg>

          </div>

          <div className="ph-chart-footer">
            <span>
              {formatChartDate(
                candles[0].time,
                interval
              )}
            </span>

            <span>
              {candles.length} candles
            </span>

            <span>
              {formatChartDate(
                candles[candles.length - 1].time,
                interval
              )}
            </span>
          </div>
        </>
      )}

    </div>
  );
}

/* ---------------------------------------
   MAIN TOKEN PAGE
--------------------------------------- */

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

  const [candles, setCandles] = useState([]);

  const [interval, setIntervalValue] =
    useState("hour");

  const [loading, setLoading] = useState(true);
  const [chartLoading, setChartLoading] =
    useState(true);

  const [refreshing, setRefreshing] =
    useState(false);

  const [error, setError] = useState("");
  const [chartError, setChartError] =
    useState("");

  const [copied, setCopied] = useState(false);

  /* ---------------------------------------
     MARKET DATA
  --------------------------------------- */

  const refreshMarket = useCallback(async () => {
    if (!mint) return;

    try {
      const data = await getTokenMarket(mint);

      setMarket(data);
      setError("");
    } catch (err) {
      console.error(
        "Market refresh error:",
        err
      );

      setError(
        "Market data is temporarily unavailable."
      );
    } finally {
      setLoading(false);
    }
  }, [mint]);

  /* ---------------------------------------
     CHART DATA
  --------------------------------------- */

  const refreshChart = useCallback(async () => {
    if (!mint) return;

    setChartLoading(true);

    try {
      const data = await getTokenChart(
        mint,
        interval,
        100
      );

      setCandles(data);
      setChartError("");
    } catch (err) {
      console.error(
        "Chart refresh error:",
        err
      );

      setChartError(
        "Historical chart data is not available for this trading pair yet."
      );
    } finally {
      setChartLoading(false);
    }
  }, [mint, interval]);

  /* ---------------------------------------
     ON-CHAIN DATA
  --------------------------------------- */

  const refreshOnChain = useCallback(async () => {
    if (!mint) return;

    try {
      const [curveData, activityData] =
        await Promise.all([
          getPumpCurve(mint),
          getRecentActivity(mint),
        ]);

      setCurve(curveData);
      setActivity(activityData);
    } catch (err) {
      console.error(
        "On-chain refresh error:",
        err
      );
    }
  }, [mint]);

  /* ---------------------------------------
     MANUAL REFRESH
  --------------------------------------- */

  const handleRefresh = async () => {
    setRefreshing(true);

    try {
      await Promise.all([
        refreshMarket(),
        refreshChart(),
        refreshOnChain(),
      ]);
    } finally {
      setRefreshing(false);
    }
  };

  /* ---------------------------------------
     AUTOMATIC REFRESH
  --------------------------------------- */

  useEffect(() => {
    if (!mint) {
      setLoading(false);
      setError("Token mint address is missing.");
      return;
    }

    setMarket(null);
    setCandles([]);
    setCurve(null);
    setActivity([]);

    setLoading(true);
    setChartLoading(true);

    refreshMarket();
    refreshChart();
    refreshOnChain();

    const marketInterval = setInterval(
      refreshMarket,
      15000
    );

    const chainInterval = setInterval(
      refreshOnChain,
      20000
    );

    return () => {
      clearInterval(marketInterval);
      clearInterval(chainInterval);
    };
  }, [
    mint,
    refreshMarket,
    refreshChart,
    refreshOnChain,
  ]);

  /* ---------------------------------------
     COPY CONTRACT ADDRESS
  --------------------------------------- */

  const copyMint = async () => {
    if (!mint) return;

    try {
      await navigator.clipboard.writeText(mint);

      setCopied(true);

      setTimeout(() => {
        setCopied(false);
      }, 1800);
    } catch (err) {
      console.error("Copy failed:", err);
    }
  };

  /* ---------------------------------------
     TOKEN INFORMATION
  --------------------------------------- */

  const tokenName =
    market?.name ||
    token?.name ||
    "Unknown Token";

  const tokenSymbol =
    market?.symbol ||
    token?.symbol ||
    "TOKEN";

  const image =
    market?.image ||
    token?.image ||
    token?.imageUrl ||
    token?.icon ||
    "";

  const price =
    market?.price ??
    token?.price ??
    null;

  const priceChange =
    market?.priceChange24h ??
    token?.priceChange24h ??
    token?.change ??
    null;

  const liquidity =
    market?.liquidity ??
    token?.liquidity ??
    null;

  const volume =
    market?.volume24h ??
    market?.volume ??
    token?.volume ??
    null;

  const marketCap =
    market?.marketCap ??
    market?.fdv ??
    token?.marketCap ??
    null;

  const buys =
    market?.buys24h ?? null;

  const sells =
    market?.sells24h ?? null;

  const pairAddress =
    market?.pairAddress ||
    token?.pairAddress ||
    null;

  const dexName =
    market?.dexId ||
    token?.dexId ||
    "DEX market";

  const isGraduated =
    curve?.complete === true;

  const hasPumpCurve =
    Boolean(curve);

  const hasDexMarket =
    Boolean(pairAddress);

  const isPositive =
    Number(priceChange) >= 0;

  /* ---------------------------------------
     RENDER
  --------------------------------------- */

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

      {/* TOKEN HEADER */}

      <section className="token-overview-card">

        <div className="token-overview-top">

          <div className="token-identity">

            <div className="token-avatar">
              {image ? (
                <img
                  src={image}
                  alt={tokenName}
                />
              ) : (
                <span>
                  {tokenSymbol
                    .slice(0, 1)
                    .toUpperCase()}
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
                <span>
                  {copied
                    ? "Copied!"
                    : shortenAddress(mint)}
                </span>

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
                isPositive
                  ? "positive"
                  : "negative"
              }`}
            >
              {isPositive ? (
                <ArrowUpRight size={16} />
              ) : (
                <ArrowDownRight size={16} />
              )}

              {formatChange(priceChange)}
              {" "}24h
            </span>

          </div>

        </div>

        {/* MARKET STATISTICS */}

        <div className="token-stat-grid">

          <div className="token-stat-card">
            <span>Market cap / FDV</span>
            <strong>
              {formatCompactUSD(marketCap)}
            </strong>
          </div>

          <div className="token-stat-card">
            <span>24h volume</span>
            <strong>
              {formatCompactUSD(volume)}
            </strong>
          </div>

          <div className="token-stat-card">
            <span>Liquidity</span>
            <strong>
              {formatCompactUSD(liquidity)}
            </strong>
          </div>

          <div className="token-stat-card">
            <span>DEX</span>
            <strong>{dexName}</strong>
          </div>

        </div>

      </section>

      {/* MAIN TRADING LAYOUT */}

      <div className="token-page-layout">

        <main className="token-main-column">

          {/* ADVANCED CHART */}

          <section className="token-section-card token-chart-card">

            <div className="token-section-header">

              <div>
                <h2>Price chart</h2>
                <p>
                  Historical market candles
                </p>
              </div>

              <button
                className="token-refresh-button"
                onClick={handleRefresh}
                disabled={refreshing}
                type="button"
              >
                <RefreshCw
                  size={15}
                  className={
                    refreshing
                      ? "token-spin"
                      : ""
                  }
                />

                <span>
                  {refreshing
                    ? "Updating"
                    : "Refresh"}
                </span>
              </button>

            </div>

            <PriceChart
              candles={candles}
              interval={interval}
              onIntervalChange={setIntervalValue}
              loading={chartLoading}
              error={chartError}
            />

          </section>

          {/* BUY AND SELL ACTIVITY */}

          <section className="token-section-card">

            <div className="token-section-header">

              <div>
                <h2>Trading activity</h2>
                <p>
                  Transactions over the last 24 hours
                </p>
              </div>

              <Activity size={18} />

            </div>

            <div className="ph-activity-stats">

              <div className="ph-activity-stat">
                <div className="ph-activity-label">
                  <ArrowUpRight size={16} />
                  Buys
                </div>

                <strong>
                  {buys === null
                    ? "—"
                    : formatNumber(buys)}
                </strong>
              </div>

              <div className="ph-activity-stat">
                <div className="ph-activity-label">
                  <ArrowDownRight size={16} />
                  Sells
                </div>

                <strong>
                  {sells === null
                    ? "—"
                    : formatNumber(sells)}
                </strong>
              </div>

              <div className="ph-activity-stat">
                <div className="ph-activity-label">
                  <Droplets size={16} />
                  Liquidity
                </div>

                <strong>
                  {formatCompactUSD(liquidity)}
                </strong>
              </div>

              <div className="ph-activity-stat">
                <div className="ph-activity-label">
                  <Zap size={16} />
                  24h volume
                </div>

                <strong>
                  {formatCompactUSD(volume)}
                </strong>
              </div>

            </div>

          </section>

          {/* PUMP BONDING CURVE */}

          {hasPumpCurve && (
            <section className="token-section-card">

              <div className="token-section-header">

                <div>
                  <h2>Bonding curve</h2>
                  <p>
                    On-chain launch progress
                  </p>
                </div>

                <TrendingUp size={18} />

              </div>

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
                    <strong>
                      Bonding curve active
                    </strong>
                    <span>
                      Trading on the launch curve
                    </span>
                  </>
                )}

              </div>

              <div className="token-curve-progress-header">
                <span>
                  Graduation progress
                </span>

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
                  <span>
                    Virtual SOL reserves
                  </span>

                  <strong>
                    {(
                      Number(
                        curve.virtualSolReserves
                      ) / 1_000_000_000
                    ).toFixed(3)} SOL
                  </strong>
                </div>

                <div>
                  <span>
                    Real SOL reserves
                  </span>

                  <strong>
                    {(
                      Number(
                        curve.realSolReserves
                      ) / 1_000_000_000
                    ).toFixed(3)} SOL
                  </strong>
                </div>

                <div>
                  <span>
                    Tokens remaining
                  </span>

                  <strong>
                    {(
                      Number(
                        curve.realTokenReserves
                      ) / 1_000_000
                    ).toLocaleString("en-US", {
                      maximumFractionDigits: 2,
                    })}
                  </strong>
                </div>

                <div>
                  <span>
                    Total token supply
                  </span>

                  <strong>
                    {(
                      Number(
                        curve.tokenTotalSupply
                      ) / 1_000_000
                    ).toLocaleString("en-US", {
                      maximumFractionDigits: 0,
                    })}
                  </strong>
                </div>

              </div>

              {isGraduated && (
                <div className="token-graduated-message">
                  The bonding curve is complete.
                  Trading may continue through the
                  migrated market.
                </div>
              )}

            </section>
          )}

          {/* DEX MARKET */}

          {hasDexMarket && !hasPumpCurve && (
            <section className="token-section-card">

              <div className="token-section-header">
                <div>
                  <h2>Market information</h2>
                  <p>
                    Decentralized exchange market
                  </p>
                </div>
              </div>

              <div className="token-curve-status">
                <BarChart3 size={18} />
                <strong>DEX market detected</strong>
                <span>{dexName}</span>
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

            </section>
          )}

          {/* TOKEN INFORMATION */}

          <section className="token-section-card">

            <div className="token-section-header">

              <div>
                <h2>Token information</h2>
                <p>
                  Contract and market details
                </p>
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

          {/* ON-CHAIN ACTIVITY */}

          <section className="token-section-card">

            <div className="token-section-header">

              <div>
                <h2>Recent transactions</h2>
                <p>
                  Recent on-chain signatures
                </p>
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
                        {shortenAddress(
                          item.signature
                        )}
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
                No recent transactions available.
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
