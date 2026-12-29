
const PUMPPORTAL_LOCAL_URL =
  "https://pumpportal.fun/api/trade-local";

const ALLOWED_POOLS = new Set([
  "pump",
  "raydium",
  "pump-amm",
  "launchlab",
  "raydium-cpmm",
  "bonk",
  "auto",
]);

const MAX_JSON_SIZE = 64 * 1024;
const MAX_TRANSACTION_SIZE = 10000;

function isValidPublicKey(value) {
  return (
    typeof value === "string" &&
    /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value)
  );
}

function headersFor(origin, env) {
  const headers = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Vary": "Origin",
  };

  if (origin && origin === env.APP_ORIGIN) {
    headers["Access-Control-Allow-Origin"] = env.APP_ORIGIN;
    headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Content-Type";
  }

  return headers;
}

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers,
  });
}

function encodeBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";

  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(
      ...bytes.subarray(i, i + 0x8000)
    );
  }

  return btoa(binary);
}

async function readJson(request) {
  const contentLength = Number(
    request.headers.get("Content-Length") || 0
  );

  if (contentLength > MAX_JSON_SIZE) {
    throw new Error("REQUEST_TOO_LARGE");
  }

  const text = await request.text();

  if (text.length > MAX_JSON_SIZE) {
    throw new Error("REQUEST_TOO_LARGE");
  }

  try {
    return JSON.parse(text);
  } catch {
    throw new Error("INVALID_JSON");
  }
}

function validateTrade(body) {
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body)
  ) {
    return "Invalid request body.";
  }

  if (!isValidPublicKey(body.publicKey)) {
    return "A valid wallet public key is required.";
  }

  if (!isValidPublicKey(body.mint)) {
    return "A valid token mint address is required.";
  }

  if (!["buy", "sell"].includes(body.action)) {
    return "Action must be buy or sell.";
  }

  const percentage =
    typeof body.amount === "string" &&
    /^\d{1,3}(\.\d{1,2})?%$/.test(body.amount);

  if (percentage) {
    const value = Number(body.amount.slice(0, -1));

    if (
      body.action !== "sell" ||
      body.denominatedInSol !== false ||
      value <= 0 ||
      value > 100
    ) {
      return "Invalid percentage sell amount.";
    }
  } else if (
    typeof body.amount !== "number" ||
    !Number.isFinite(body.amount) ||
    body.amount <= 0
  ) {
    return "Amount must be positive.";
  }

  if (typeof body.denominatedInSol !== "boolean") {
    return "Invalid trade denomination.";
  }

  const slippage = Number(body.slippage ?? 10);
  const priorityFee = Number(body.priorityFee ?? 0.00001);
  const pool = body.pool ?? "auto";

  if (
    !Number.isFinite(slippage) ||
    slippage < 1 ||
    slippage > 50
  ) {
    return "Slippage must be between 1 and 50.";
  }

  if (
    !Number.isFinite(priorityFee) ||
    priorityFee < 0 ||
    priorityFee > 0.1
  ) {
    return "Invalid priority fee.";
  }

  if (!ALLOWED_POOLS.has(pool)) {
    return "Unsupported trading pool.";
  }

  return null;
}

function cleanOptionalUrl(value) {
  if (!value || typeof value !== "string") return "";

  try {
    const url = new URL(value);

    if (
      url.protocol !== "https:" &&
      url.protocol !== "http:"
    ) {
      return "";
    }

    return url.toString();
  } catch {
    return "";
  }
}

function isValidMetadataUri(value) {
  if (typeof value !== "string" || value.length > 1000) {
    return false;
  }

  try {
    const url = new URL(value);
    return url.protocol === "https:";
  } catch {
    return false;
  }
}

/*
 * Free permanent image and metadata hosting is not configured.
 * Do not pretend an uploaded image has been stored.
 */
async function uploadTokenMetadata(headers) {
  return json(
    {
      success: false,
      code: "TOKEN_STORAGE_UNAVAILABLE",
      error:
        "Token image and metadata hosting is not configured. No image was uploaded. A permanent metadata URL is required before token creation.",
    },
    503,
    headers
  );
}

async function buildTokenCreation(request, headers) {
  let body;

  try {
    body = await readJson(request);
  } catch (error) {
    const status =
      error.message === "REQUEST_TOO_LARGE" ? 413 : 400;

    return json(
      {
        error:
          error.message === "REQUEST_TOO_LARGE"
            ? "Request exceeds the allowed size."
            : "Invalid JSON request.",
      },
      status,
      headers
    );
  }

  if (
    !body ||
    !isValidPublicKey(body.publicKey) ||
    !isValidPublicKey(body.mint)
  ) {
    return json(
      { error: "Invalid wallet or mint address." },
      400,
      headers
    );
  }

  const metadata = body.tokenMetadata;

  if (
    !metadata ||
    typeof metadata.name !== "string" ||
    typeof metadata.symbol !== "string" ||
    !metadata.name.trim() ||
    metadata.name.trim().length > 32 ||
    !/^[A-Z0-9]{1,10}$/.test(metadata.symbol) ||
    !isValidMetadataUri(metadata.uri)
  ) {
    return json(
      {
        error:
          "Valid token name, symbol and permanent HTTPS metadata URI are required.",
      },
      400,
      headers
    );
  }

  const amount = Number(body.amount);

  if (
    !Number.isFinite(amount) ||
    amount <= 0 ||
    amount > 100
  ) {
    return json(
      {
        error:
          "Initial buy must be greater than 0 and no more than 100 SOL.",
      },
      400,
      headers
    );
  }

  const slippage = Number(body.slippage ?? 10);
  const priorityFee = Number(body.priorityFee ?? 0.00001);

  if (
    !Number.isFinite(slippage) ||
    slippage < 1 ||
    slippage > 50 ||
    !Number.isFinite(priorityFee) ||
    priorityFee < 0 ||
    priorityFee > 0.1
  ) {
    return json(
      { error: "Invalid launch transaction settings." },
      400,
      headers
    );
  }

  const payload = {
    publicKey: body.publicKey,
    action: "create",
    tokenMetadata: {
      name: metadata.name.trim(),
      symbol: metadata.symbol,
      uri: metadata.uri,
    },
    mint: body.mint,
    denominatedInSol: "true",
    amount,
    slippage,
    priorityFee,
    pool: "pump",
  };

  try {
    const response = await fetch(PUMPPORTAL_LOCAL_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(20000),
    });

    if (!response.ok) {
      return json(
        {
          error:
            "The provider could not build the creation transaction.",
          providerStatus: response.status,
        },
        502,
        headers
      );
    }

    const transaction = await response.arrayBuffer();

    if (
      !transaction ||
      transaction.byteLength === 0 ||
      transaction.byteLength > MAX_TRANSACTION_SIZE
    ) {
      return json(
        { error: "Invalid transaction returned by provider." },
        502,
        headers
      );
    }

    return json(
      {
        success: true,
        transaction: encodeBase64(transaction),
        mint: body.mint,
      },
      200,
      headers
    );
  } catch {
    return json(
      {
        error:
          "Unable to contact the token creation provider.",
      },
      502,
      headers
    );
  }
}

async function buildTrade(request, headers) {
  let body;

  try {
    body = await readJson(request);
  } catch (error) {
    const status =
      error.message === "REQUEST_TOO_LARGE" ? 413 : 400;

    return json(
      {
        error:
          error.message === "REQUEST_TOO_LARGE"
            ? "Request exceeds the allowed size."
            : "Invalid JSON request.",
      },
      status,
      headers
    );
  }

  const validationError = validateTrade(body);

  if (validationError) {
    return json(
      { error: validationError },
      400,
      headers
    );
  }

  const payload = {
    publicKey: body.publicKey,
    action: body.action,
    mint: body.mint,
    amount: body.amount,
    denominatedInSol: String(body.denominatedInSol),
    slippage: Number(body.slippage ?? 10),
    priorityFee: Number(body.priorityFee ?? 0.00001),
    pool: body.pool ?? "auto",
  };

  try {
    const response = await fetch(PUMPPORTAL_LOCAL_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      return json(
        {
          error:
            "The provider could not build the trade transaction.",
          providerStatus: response.status,
        },
        502,
        headers
      );
    }

    const transaction = await response.arrayBuffer();

    if (
      !transaction ||
      transaction.byteLength === 0 ||
      transaction.byteLength > MAX_TRANSACTION_SIZE
    ) {
      return json(
        { error: "Invalid transaction returned by provider." },
        502,
        headers
      );
    }

    return json(
      {
        success: true,
        transaction: encodeBase64(transaction),
      },
      200,
      headers
    );
  } catch {
    return json(
      {
        error: "Unable to contact the trading provider.",
      },
      502,
      headers
    );
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");
    const headers = headersFor(origin, env);

    if (
      origin &&
      (!env.APP_ORIGIN || origin !== env.APP_ORIGIN)
    ) {
      return json(
        { error: "Website origin not authorized." },
        403,
        headers
      );
    }

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers,
      });
    }

    if (
      request.method === "GET" &&
      url.pathname === "/api/health"
    ) {
      return json(
        {
          status: "ok",
          service: "Solana Launchpad API",
          trading: "available",
          tokenImageStorage: "not-configured",
        },
        200,
        headers
      );
    }

    if (request.method !== "POST") {
      return json(
        { error: "Method not allowed." },
        405,
        headers
      );
    }

    if (url.pathname === "/api/token/metadata") {
      return uploadTokenMetadata(headers);
    }

    if (url.pathname === "/api/token/build") {
      return buildTokenCreation(request, headers);
    }

    if (url.pathname === "/api/trade/build") {
      return buildTrade(request, headers);
    }

    return json(
      { error: "Route not found." },
      404,
      headers
    );
  },
};
