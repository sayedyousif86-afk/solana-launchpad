
const API = "https://api.dexscreener.com";
const GECKO_API = "https://api.geckoterminal.com/api/v2";

const REQUEST_TIMEOUT = 12000;
const DEFAULT_CACHE_TIME = 8000;
const CHART_CACHE_TIME = 55000;

const requestCache = new Map();
const inFlightRequests = new Map();

/* ---------------------------------------
   REQUEST ENGINE
--------------------------------------- */

async function fetchJSON(url, options = {}) {
  const cacheTime = options.cacheTime ?? DEFAULT_CACHE_TIME;
  const now = Date.now();

  const cached = requestCache.get(url);

  if (cached && now - cached.timestamp < cacheTime) {
    return cached.data;
  }

  if (inFlightRequests.has(url)) {
    return inFlightRequests.get(url);
  }

  const request = (async () => {
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      REQUEST_TIMEOUT
    );

    try {
      const response = await fetch(url, {
        signal: controller.signal,
        headers: {
          Accept: "application/json",
          ...(options.headers || {}),
        },
      });

      if (!response.ok) {
        throw new Error(
          `Market data request failed (${response.status}).`
        );
      }

      const data = await response.json();

      requestCache.set(url, {
        data,
        timestamp: Date.now(),
      });

      return data;
    } catch (error) {
      // Use previously received data if the API temporarily fails.
      if (cached) {
        console.warn(
          "Using cached market data:",
          error.message
        );

        return cached.data;
      }

      throw error;
    } finally {
      clearTimeout(timeout);
      inFlightRequests.delete(url);
    }
  })();

  inFlightRequests.set(url, request);

  return request;
}

/* ---------------------------------------
   HELPERS
--------------------------------------- */

function toNumberOrNull(value) {
  if (
    value === null ||
    value === undefined ||
    value === ""
  ) {
    return null;
  }

  const number = Number(value);

  return Number.isFinite(number) ? number : null;
}

function safeArray(value) {
  return Array.isArray(value) ? value : [];
}

function selectSolanaPairs(pairs = []) {
  return safeArray(pairs)
    .filter(
      (pair) =>
        pair?.chainId === "solana" &&
        typeof pair.baseToken?.address === "string" &&
        pair.baseToken.address.length > 0
    )
    .sort(
      (a, b) =>
        (toNumberOrNull(b.liquidity?.usd) || 0) -
        (toNumberOrNull(a.liquidity?.usd) || 0)
    );
}

function uniqueTokens(items = []) {
  const seen = new Set();

  return safeArray(items).filter((item) => {
    if (!item?.mint || seen.has(item.mint)) {
      return false;
    }

    seen.add(item.mint);
    return true;
  });
}

function selectBestPairPerMint(pairs = []) {
  const bestPairs = new Map();

  for (const pair of pairs) {
    if (!pair?.mint) continue;

    const existing = bestPairs.get(pair.mint);

    const liquidity =
      toNumberOrNull(pair.liquidity) || 0;

    const existingLiquidity =
      toNumberOrNull(existing?.liquidity) || 0;

    if (!existing || liquidity > existingLiquidity) {
      bestPairs.set(pair.mint, pair);
    }
  }

  return bestPairs;
}

/* ---------------------------------------
   NORMALIZE DEXSCREENER PAIRS
--------------------------------------- */

function normalizePair(pair) {
  const createdAt = pair.pairCreatedAt || null;

  return {
    chainId: pair.chainId,
    dexId: pair.dexId || null,
    pairAddress: pair.pairAddress || null,

    mint: pair.baseToken?.address || null,

    name: pair.baseToken?.name || "Unknown token",
    symbol: pair.baseToken?.symbol || "TOKEN",

    quoteToken: {
      name: pair.quoteToken?.name || null,
      symbol: pair.quoteToken?.symbol || null,
      address: pair.quoteToken?.address || null,
    },

    image: pair.info?.imageUrl || null,

    price: toNumberOrNull(pair.priceUsd),
    priceNative: toNumberOrNull(pair.priceNative),

    marketCap: toNumberOrNull(
      pair.marketCap ?? pair.fdv
    ),

    fdv: toNumberOrNull(pair.fdv),

    volume: toNumberOrNull(pair.volume?.h24),
    volume5m: toNumberOrNull(pair.volume?.m5),
    volume1h: toNumberOrNull(pair.volume?.h1),
    volume6h: toNumberOrNull(pair.volume?.h6),
    volume24h: toNumberOrNull(pair.volume?.h24),

    liquidity: toNumberOrNull(pair.liquidity?.usd),

    priceChange5m: toNumberOrNull(
      pair.priceChange?.m5
    ),

    priceChange1h: toNumberOrNull(
      pair.priceChange?.h1
    ),

    priceChange6h: toNumberOrNull(
      pair.priceChange?.h6
    ),

    priceChange24h: toNumberOrNull(
      pair.priceChange?.h24
    ),

    buys5m: toNumberOrNull(pair.txns?.m5?.buys),
    sells5m: toNumberOrNull(pair.txns?.m5?.sells),

    buys1h: toNumberOrNull(pair.txns?.h1?.buys),
    sells1h: toNumberOrNull(pair.txns?.h1?.sells),

    buys24h: toNumberOrNull(pair.txns?.h24?.buys),
    sells24h: toNumberOrNull(pair.txns?.h24?.sells),

    pairCreatedAt: createdAt,

    pairAgeHours: createdAt
      ? Math.max(0, (Date.now() - createdAt) / 3600000)
      : null,

    websites: safeArray(pair.info?.websites),
    socials: safeArray(pair.info?.socials),

    url: pair.url || null,
  };
}

/* ---------------------------------------
   TOKEN PAIR LOOKUPS
--------------------------------------- */

export async function getTokenPairs(mints) {
  if (!Array.isArray(mints) || mints.length === 0) {
    return [];
  }

  const validMints = [
    ...new Set(
      mints.filter(
        (mint) =>
          typeof mint === "string" &&
          mint.trim()
      )
    ),
  ].slice(0, 30);

  if (!validMints.length) return [];

  const url =
    `${API}/tokens/v1/solana/` +
    validMints.map(encodeURIComponent).join(",");

  const data = await fetchJSON(url);

  const normalized = selectSolanaPairs(
    safeArray(data)
  ).map(normalizePair);

  return Array.from(
    selectBestPairPerMint(normalized).values()
  );
}

export async function getTokenMarkets(mint) {
  if (!mint || typeof mint !== "string") {
    throw new Error(
      "A token mint address is required."
    );
  }

  const url =
    `${API}/token-pairs/v1/solana/` +
    encodeURIComponent(mint);

  const data = await fetchJSON(url);

  return selectSolanaPairs(
    safeArray(data)
  ).map(normalizePair);
}

export async function getTokenMarket(mint) {
  const markets = await getTokenMarkets(mint);

  return markets[0] || null;
}

/* ---------------------------------------
   TOKEN SEARCH
--------------------------------------- */

export async function searchTokens(query) {
  const value = String(query || "").trim();

  if (!value) return [];

  const url =
    `${API}/latest/dex/search?q=` +
    encodeURIComponent(value);

  const data = await fetchJSON(url);

  const pairs = selectSolanaPairs(
    data?.pairs || []
  ).map(normalizePair);

  return Array.from(
    selectBestPairPerMint(pairs).values()
  );
}

/* ---------------------------------------
   TOKEN PROFILE IMAGES
--------------------------------------- */

async function getProfileImageMap() {
  const imageMap = new Map();

  try {
    const data = await fetchJSON(
      `${API}/token-profiles/latest/v1`
    );

    for (const profile of safeArray(data)) {
      if (
        profile?.chainId === "solana" &&
        profile.tokenAddress &&
        profile.icon
      ) {
        imageMap.set(
          profile.tokenAddress,
          profile.icon
        );
      }
    }
  } catch (error) {
    console.warn(
      "Unable to load token profile images:",
      error
    );
  }

  return imageMap;
}

/* ---------------------------------------
   ENRICH DISCOVERY TOKENS
--------------------------------------- */

async function enrichTokenProfiles(items = []) {
  const validItems = uniqueTokens(
    safeArray(items).filter(
      (item) =>
        item &&
        typeof item.mint === "string" &&
        item.mint.trim()
    )
  );

  if (!validItems.length) return [];

  const uniqueMints = validItems
    .map((item) => item.mint)
    .slice(0, 30);

  let bestPairs = new Map();

  try {
    const pairs = await getTokenPairs(uniqueMints);

    bestPairs = selectBestPairPerMint(pairs);
  } catch (error) {
    console.warn(
      "Unable to enrich token market information:",
      error
    );
  }

  const needsImages = validItems.some(
    (item) => !item.image
  );

  const profileImages = needsImages
    ? await getProfileImageMap()
    : new Map();

  return validItems.map((item) => {
    const pair = bestPairs.get(item.mint);

    const profileImage =
      profileImages.get(item.mint) || null;

    const image =
      pair?.image ||
      item.image ||
      profileImage ||
      null;

    if (!pair) {
      return {
        ...item,
        name: item.name || "Solana token",
        symbol: item.symbol || "TOKEN",
        image,
        price: null,
        marketCap: null,
        volume: null,
        liquidity: null,
        priceChange24h: null,
        buys24h: null,
        sells24h: null,
        pairAddress: null,
      };
    }

    return {
      ...pair,
      ...item,

      name:
        pair.name ||
        item.name ||
        "Solana token",

      symbol:
        pair.symbol ||
        item.symbol ||
        "TOKEN",

      image,

      description: item.description || "",

      price: pair.price,
      priceNative: pair.priceNative,
      marketCap: pair.marketCap,
      fdv: pair.fdv,
      volume: pair.volume,
      volume5m: pair.volume5m,
      volume1h: pair.volume1h,
      volume6h: pair.volume6h,
      volume24h: pair.volume24h,
      liquidity: pair.liquidity,

      priceChange5m: pair.priceChange5m,
      priceChange1h: pair.priceChange1h,
      priceChange6h: pair.priceChange6h,
      priceChange24h: pair.priceChange24h,

      buys5m: pair.buys5m,
      sells5m: pair.sells5m,
      buys1h: pair.buys1h,
      sells1h: pair.sells1h,
      buys24h: pair.buys24h,
      sells24h: pair.sells24h,

      pairAddress: pair.pairAddress,
      pairCreatedAt: pair.pairCreatedAt,
      pairAgeHours: pair.pairAgeHours,

      websites: pair.websites,
      socials: pair.socials,

      url: pair.url || item.url || null,
    };
  });
}

/* ---------------------------------------
   LATEST TOKEN PROFILES
--------------------------------------- */

export async function getLatestProfiles() {
  const data = await fetchJSON(
    `${API}/token-profiles/latest/v1`
  );

  const profiles = safeArray(data)
    .filter(
      (item) =>
        item?.chainId === "solana" &&
        item.tokenAddress
    )
    .map((item) => ({
      mint: item.tokenAddress,
      name: "Solana token",
      symbol: "TOKEN",
      image: item.icon || null,
      header: item.header || null,
      description: item.description || "",
      url: item.url || null,
      links: safeArray(item.links),
      status: "Latest profile",
    }));

  return enrichTokenProfiles(profiles);
}

/* ---------------------------------------
   LATEST BOOSTED TOKENS
--------------------------------------- */

export async function getLatestBoostedTokens() {
  const data = await fetchJSON(
    `${API}/token-boosts/latest/v1`
  );

  const tokens = safeArray(data)
    .filter(
      (item) =>
        item?.chainId === "solana" &&
        item.tokenAddress
    )
    .map((item) => ({
      mint: item.tokenAddress,
      name: "Solana token",
      symbol: "TOKEN",
      image: item.icon || null,
      header: item.header || null,
      description: item.description || "",
      boostAmount: Number(item.amount) || 0,
      totalBoostAmount:
        Number(item.totalAmount) || 0,
      links: safeArray(item.links),
      url: item.url || null,
      status: "Latest boosted",
    }));

  return enrichTokenProfiles(tokens);
}

/* ---------------------------------------
   TOP BOOSTED TOKENS
--------------------------------------- */

export async function getTopBoostedTokens() {
  const data = await fetchJSON(
    `${API}/token-boosts/top/v1`
  );

  const tokens = safeArray(data)
    .filter(
      (item) =>
        item?.chainId === "solana" &&
        item.tokenAddress
    )
    .map((item) => ({
      mint: item.tokenAddress,
      name: "Solana token",
      symbol: "TOKEN",
      image: item.icon || null,
      header: item.header || null,
      description: item.description || "",
      boostAmount: Number(item.amount) || 0,
      totalBoostAmount:
        Number(item.totalAmount) || 0,
      links: safeArray(item.links),
      url: item.url || null,
      status: "Trending",
    }));

  return enrichTokenProfiles(tokens);
}

/* ---------------------------------------
   GECKOTERMINAL CHART DATA
--------------------------------------- */

// Returns OHLCV candles for a token's most liquid pair.
// Candle format: { time, open, high, low, close, volume }

export async function getTokenChart(
  mint,
  timeframe = "hour",
  limit = 100
) {
  if (!mint || typeof mint !== "string") {
    throw new Error(
      "A token mint address is required."
    );
  }

  const supportedTimeframes = {
    minute: 1,
    hour: 1,
    day: 1,
  };

  if (!Object.prototype.hasOwnProperty.call(
    supportedTimeframes,
    timeframe
  )) {
    throw new Error(
      "Timeframe must be minute, hour, or day."
    );
  }

  const safeLimit = Math.min(
    1000,
    Math.max(10, Number(limit) || 100)
  );

  const market = await getTokenMarket(mint);

  if (!market?.pairAddress) {
    throw new Error(
      "No trading pool is available for this token yet."
    );
  }

  const url = new URL(
    `${GECKO_API}/networks/solana/pools/${encodeURIComponent(
      market.pairAddress
    )}/ohlcv/${timeframe}`
  );

  url.searchParams.set(
    "aggregate",
    String(supportedTimeframes[timeframe])
  );

  url.searchParams.set("limit", String(safeLimit));
  url.searchParams.set("currency", "usd");
  url.searchParams.set("token", "base");

  const data = await fetchJSON(url.toString(), {
    cacheTime: CHART_CACHE_TIME,
    headers: {
      Accept: "application/json;version=20230203",
    },
  });

  const rows =
    data?.data?.attributes?.ohlcv_list || [];

  return rows
    .map((row) => ({
      time: Number(row[0]),
      open: Number(row[1]),
      high: Number(row[2]),
      low: Number(row[3]),
      close: Number(row[4]),
      volume: Number(row[5]),
    }))
    .filter(
      (candle) =>
        Number.isFinite(candle.time) &&
        Number.isFinite(candle.open) &&
        Number.isFinite(candle.high) &&
        Number.isFinite(candle.low) &&
        Number.isFinite(candle.close)
    )
    .sort((a, b) => a.time - b.time);
}

/* ---------------------------------------
   CACHE CONTROL
--------------------------------------- */

export function clearMarketDataCache() {
  requestCache.clear();
}

export function getMarketDataCacheSize() {
  return requestCache.size;
}
