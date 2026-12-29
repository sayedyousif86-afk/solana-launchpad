
const API = "https://api.dexscreener.com";

async function fetchJSON(url) {
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`Market data request failed (${response.status}).`);
  }

  return response.json();
}

function selectSolanaPairs(pairs = []) {
  return pairs
    .filter(
      (pair) =>
        pair.chainId === "solana" &&
        pair.baseToken?.address
    )
    .sort(
      (a, b) =>
        (Number(b.liquidity?.usd) || 0) -
        (Number(a.liquidity?.usd) || 0)
    );
}

function normalizePair(pair) {
  return {
    chainId: pair.chainId,
    dexId: pair.dexId,
    pairAddress: pair.pairAddress,
    mint: pair.baseToken?.address,
    name: pair.baseToken?.name || "Unknown token",
    symbol: pair.baseToken?.symbol || "TOKEN",
    image: pair.info?.imageUrl || null,
    price: Number(pair.priceUsd) || 0,
    marketCap: Number(pair.marketCap ?? pair.fdv) || 0,
    volume: Number(pair.volume?.h24) || 0,
    liquidity: Number(pair.liquidity?.usd) || 0,
    priceChange24h: Number(pair.priceChange?.h24) || 0,
    buys24h: Number(pair.txns?.h24?.buys) || 0,
    sells24h: Number(pair.txns?.h24?.sells) || 0,
    pairCreatedAt: pair.pairCreatedAt || null,
    url: pair.url || null,
  };
}

function selectBestPairPerMint(pairs = []) {
  const bestPairs = new Map();

  for (const pair of selectSolanaPairs(pairs)) {
    const mint = pair.baseToken.address;
    const existing = bestPairs.get(mint);

    const liquidity = Number(pair.liquidity?.usd) || 0;
    const existingLiquidity = Number(existing?.liquidity?.usd) || 0;

    if (!existing || liquidity > existingLiquidity) {
      bestPairs.set(mint, pair);
    }
  }

  return bestPairs;
}

async function enrichTokenProfiles(items = []) {
  const validItems = items.filter(
    (item) =>
      item &&
      typeof item.mint === "string" &&
      item.mint.trim()
  );

  if (!validItems.length) return [];

  const uniqueMints = [
    ...new Set(validItems.map((item) => item.mint)),
  ].slice(0, 30);

  let bestPairs = new Map();

  try {
    const pairs = await getTokenPairs(uniqueMints);
    bestPairs = selectBestPairPerMint(pairs);
  } catch (error) {
    console.warn("Unable to enrich token market information:", error);
  }

  return validItems.map((item) => {
    const pair = bestPairs.get(item.mint);

    if (!pair) {
      return {
        ...item,
        name: item.name || "Solana token",
        symbol: item.symbol || "TOKEN",
        image: item.image || null,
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
      image:
        item.image ||
        pair.image ||
        null,
      description:
        item.description ||
        pair.description ||
        "",
      url:
        pair.url ||
        item.url ||
        null,
    };
  });
}

export async function searchTokens(query) {
  const value = String(query || "").trim();

  if (!value) return [];

  const data = await fetchJSON(
    `${API}/latest/dex/search?q=${encodeURIComponent(value)}`
  );

  return selectSolanaPairs(data.pairs || []).map(normalizePair);
}

export async function getTokenMarkets(mint) {
  if (!mint || typeof mint !== "string") {
    throw new Error("A token mint address is required.");
  }

  const data = await fetchJSON(
    `${API}/token-pairs/v1/solana/${encodeURIComponent(mint)}`
  );

  return selectSolanaPairs(data || []).map(normalizePair);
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
      name: item.description || "Solana token",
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
      name: item.description || "Solana token",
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

export async function getTopBoostedTokens() {
  const data = await fetchJSON(
    `${API}/token-boosts/top/v1`
  );

  const tokens = (Array.isArray(data) ? data : [])
    .filter(
      (item) =>
        item.chainId === "solana" &&
        item.tokenAddress
    )
    .map((item) => ({
      mint: item.tokenAddress,
      name: item.description || "Solana token",
      symbol: "TOKEN",
      image: item.icon || null,
      description: item.description || "",
      boostAmount: Number(item.amount) || 0,
      totalBoostAmount: Number(item.totalAmount) || 0,
      url: item.url || null,
      status: "Top boosted",
    }));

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

  return selectSolanaPairs(data || []).map(normalizePair);
}
