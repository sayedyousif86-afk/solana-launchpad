
const API = "https://api.dexscreener.com";
const PUMP_API = "https://frontend-api-v3.pump.fun";

async function fetchJSON(url) {
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`Market data request failed (${response.status}).`);
  }

  return response.json();
}

function toNumberOrNull(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function selectSolanaPairs(pairs = []) {
  return pairs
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

function normalizePair(pair) {
  return {
    chainId: pair.chainId,
    dexId: pair.dexId || null,
    pairAddress: pair.pairAddress || null,
    mint: pair.baseToken?.address || null,
    name: pair.baseToken?.name || "Unknown token",
    symbol: pair.baseToken?.symbol || "TOKEN",
    image: pair.info?.imageUrl || null,
    price: toNumberOrNull(pair.priceUsd),
    marketCap: toNumberOrNull(pair.marketCap ?? pair.fdv),
    volume: toNumberOrNull(pair.volume?.h24),
    liquidity: toNumberOrNull(pair.liquidity?.usd),
    priceChange24h: toNumberOrNull(pair.priceChange?.h24),
    buys24h: toNumberOrNull(pair.txns?.h24?.buys),
    sells24h: toNumberOrNull(pair.txns?.h24?.sells),
    pairCreatedAt: pair.pairCreatedAt || null,
    url: pair.url || null,
  };
}

function selectBestPairPerMint(pairs = []) {
  const bestPairs = new Map();

  for (const pair of pairs) {
    if (!pair || typeof pair.mint !== "string" || !pair.mint) {
      continue;
    }

    const existing = bestPairs.get(pair.mint);
    const liquidity = toNumberOrNull(pair.liquidity) || 0;
    const existingLiquidity =
      toNumberOrNull(existing?.liquidity) || 0;

    if (!existing || liquidity > existingLiquidity) {
      bestPairs.set(pair.mint, pair);
    }
  }

  return bestPairs;
}

function uniqueTokens(items = []) {
  const seen = new Set();

  return items.filter((item) => {
    if (!item?.mint || seen.has(item.mint)) {
      return false;
    }

    seen.add(item.mint);
    return true;
  });
}

function normalizePumpToken(item) {
  return {
    mint: item.mint || item.tokenAddress || null,
    name: item.name || "Solana token",
    symbol: item.symbol || "TOKEN",
    image:
      item.image_uri ||
      item.imageUri ||
      item.image ||
      item.icon ||
      null,
    description: item.description || "",
    url: item.twitter
      ? item.twitter
      : item.website || null,
    marketCap: toNumberOrNull(
      item.usd_market_cap ?? item.market_cap_usd
    ),
    status: "Pump.fun King of the Hill",
    createdTimestamp:
      item.created_timestamp || item.createdTimestamp || null,
  };
}

// Secondary image lookup using DexScreener's latest token profiles.
async function getProfileImageMap() {
  const imageMap = new Map();

  try {
    const data = await fetchJSON(
      `${API}/token-profiles/latest/v1`
    );

    const profiles = Array.isArray(data) ? data : [];

    for (const profile of profiles) {
      if (
        profile?.chainId === "solana" &&
        profile.tokenAddress &&
        profile.icon
      ) {
        imageMap.set(profile.tokenAddress, profile.icon);
      }
    }
  } catch (error) {
    console.warn(
      "Unable to load secondary token images:",
      error
    );
  }

  return imageMap;
}

async function enrichTokenProfiles(items = []) {
  const validItems = uniqueTokens(
    items.filter(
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

  const missingImageItems = validItems.filter(
    (item) => !item.image
  );

  let profileImages = new Map();

  if (missingImageItems.length > 0) {
    profileImages = await getProfileImageMap();
  }

  return validItems.map((item) => {
    const pair = bestPairs.get(item.mint);
    const profileImage =
      profileImages.get(item.mint) || null;

    const image =
      pair?.image ||
      profileImage ||
      item.image ||
      null;

    if (!pair) {
      return {
        ...item,
        name: item.name || "Solana token",
        symbol: item.symbol || "TOKEN",
        image,
        price: null,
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

      name: pair.name || item.name || "Solana token",
      symbol: pair.symbol || item.symbol || "TOKEN",
      image,

      description: item.description || "",
      url: pair.url || item.url || null,
      pairAddress: pair.pairAddress,
    };
  });
}

export async function searchTokens(query) {
  const value = String(query || "").trim();

  if (!value) return [];

  const data = await fetchJSON(
    `${API}/latest/dex/search?q=${encodeURIComponent(value)}`
  );

  const normalizedPairs = selectSolanaPairs(
    data.pairs || []
  ).map(normalizePair);

  return Array.from(
    selectBestPairPerMint(normalizedPairs).values()
  );
}

export async function getTokenMarkets(mint) {
  if (!mint || typeof mint !== "string") {
    throw new Error("A token mint address is required.");
  }

  const data = await fetchJSON(
    `${API}/token-pairs/v1/solana/${encodeURIComponent(mint)}`
  );

  const normalizedPairs = selectSolanaPairs(
    Array.isArray(data) ? data : []
  ).map(normalizePair);

  return normalizedPairs;
}

export async function getTokenMarket(mint) {
  const markets = await getTokenMarkets(mint);
  return markets[0] || null;
}

export async function getLatestProfiles() {
  const data = await fetchJSON(
    `${API}/token-profiles/latest/v1`
  );

  const profiles = (Array.isArray(data) ? data : [])
    .filter(
      (item) =>
        item.chainId === "solana" &&
        item.tokenAddress
    )
    .map((item) => ({
      mint: item.tokenAddress,
      name: "Solana token",
      symbol: "TOKEN",
      image: item.icon || null,
      description: item.description || "",
      url: item.url || null,
      links: item.links || [],
      status: "Latest profile",
    }));

  return enrichTokenProfiles(profiles);
}

export async function getLatestBoostedTokens() {
  const data = await fetchJSON(
    `${API}/token-boosts/latest/v1`
  );

  const tokens = (Array.isArray(data) ? data : [])
    .filter(
      (item) =>
        item.chainId === "solana" &&
        item.tokenAddress
    )
    .map((item) => ({
      mint: item.tokenAddress,
      name: "Solana token",
      symbol: "TOKEN",
      image: item.icon || null,
      description: item.description || "",
      boostAmount: Number(item.amount) || 0,
      totalBoostAmount: Number(item.totalAmount) || 0,
      url: item.url || null,
      status: "Latest boosted",
    }));

  return enrichTokenProfiles(tokens);
}

// Trending source: Pump.fun King of the Hill.
// DexScreener is still used to enrich prices and market information.
export async function getTopBoostedTokens() {
  const data = await fetchJSON(
    `${PUMP_API}/coins/king-of-the-hill?includeNsfw=false`
  );

  const pumpTokens = Array.isArray(data)
    ? data
    : data
      ? [data]
      : [];

  const tokens = pumpTokens
    .map(normalizePumpToken)
    .filter((item) => item.mint);

  return enrichTokenProfiles(tokens);
}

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

  const data = await fetchJSON(
    `${API}/tokens/v1/solana/${validMints
      .map(encodeURIComponent)
      .join(",")}`
  );

  const normalizedPairs = selectSolanaPairs(
    Array.isArray(data) ? data : []
  ).map(normalizePair);

  return Array.from(
    selectBestPairPerMint(normalizedPairs).values()
  );
}
