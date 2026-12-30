
const PUMPPORTAL_LOCAL_URL =
  "https://pumpportal.fun/api/trade-local";

// Public website: used for CORS and launchpad metadata.
const APP_ORIGIN = "https://pumpinghub.fun";

// Worker URL: used for API-hosted R2 images and metadata.
const WORKER_ORIGIN =
  "https://solana-launchpad.sayedyousif86.workers.dev";

const PLATFORM_TREASURY =
  "FrJz8aMQtC3NhVXghz7tsbbauTiM2ocWLb7PiwwCHhLn";

// Platform fees.
const PLATFORM_CREATION_FEE_USD = 1;
const PLATFORM_BUY_FEE_BPS = 45;
const PLATFORM_SELL_FEE_BPS = 0;

const PLATFORM_TRADING_FEE_PERCENT = 0.45;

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
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
const MAX_UPLOAD_SIZE = 6 * 1024 * 1024;

function isValidPublicKey(value) {
  return (
    typeof value === "string" &&
    /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value)
  );
}

function headersFor(origin) {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    Vary: "Origin",
  };

  if (origin === APP_ORIGIN) {
    headers["Access-Control-Allow-Origin"] = APP_ORIGIN;
    headers["Access-Control-Allow-Methods"] =
      "GET, POST, OPTIONS";
    headers["Access-Control-Allow-Headers"] =
      "Content-Type";
    headers["Access-Control-Max-Age"] = "86400";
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

function getTradingFee(action) {
  const isBuy = action === "buy";

  return {
    action,
    feeBps: isBuy
      ? PLATFORM_BUY_FEE_BPS
      : PLATFORM_SELL_FEE_BPS,
    feePercent: isBuy
      ? PLATFORM_TRADING_FEE_PERCENT
      : 0,
    treasury: PLATFORM_TREASURY,
    currency: "SOL",
    collection: "frontend_transaction",
  };
}

// Calculates the US$1 creation fee using the current SOL/USD price.
async function getCreationFeeQuote() {
  const response = await fetch(
    "https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd",
    {
      method: "GET",
      headers: {
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(10000),
    }
  );

  if (!response.ok) {
    throw new Error("SOL_PRICE_UNAVAILABLE");
  }

  const data = await response.json();
  const solUsd = Number(data?.solana?.usd);

  if (!Number.isFinite(solUsd) || solUsd <= 0) {
    throw new Error("INVALID_SOL_PRICE");
  }

  const feeLamports = Math.ceil(
    (PLATFORM_CREATION_FEE_USD / solUsd) *
      1_000_000_000
  );

  if (
    !Number.isSafeInteger(feeLamports) ||
    feeLamports <= 0
  ) {
    throw new Error("INVALID_CREATION_FEE");
  }

  return {
    feeUsd: PLATFORM_CREATION_FEE_USD,
    feeLamports,
    feeSol: (
      feeLamports / 1_000_000_000
    ).toFixed(9),
    solUsd,
    treasury: PLATFORM_TREASURY,
    quotedAt: new Date().toISOString(),
  };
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

  if (typeof body.denominatedInSol !== "boolean") {
    return "Invalid trade denomination.";
  }

  const percentage =
    typeof body.amount === "string" &&
    /^\d{1,3}(\.\d{1,2})?%$/.test(body.amount);

  if (percentage) {
    const value = Number(
      body.amount.slice(0, -1)
    );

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

  const slippage = Number(body.slippage ?? 10);
  const priorityFee = Number(
    body.priorityFee ?? 0.00001
  );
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

  if (
    typeof pool !== "string" ||
    !ALLOWED_POOLS.has(pool)
  ) {
    return "Unsupported trading pool.";
  }

  return null;
}

function isValidMetadataUri(value) {
  if (
    typeof value !== "string" ||
    value.length > 1000
  ) {
    return false;
  }

  try {
    const url = new URL(value);
    return url.protocol === "https:";
  } catch {
    return false;
  }
}

function validOptionalUrl(value) {
  if (!value) return null;

  if (
    typeof value !== "string" ||
    value.length > 500
  ) {
    throw new Error("INVALID_SOCIAL_URL");
  }

  try {
    const url = new URL(value);

    if (url.protocol !== "https:") {
      throw new Error("INVALID_SOCIAL_URL");
    }

    return url.toString();
  } catch {
    throw new Error("INVALID_SOCIAL_URL");
  }
}

function assetResponse(object) {
  const headers = new Headers({
    "Cache-Control":
      "public, max-age=31536000, immutable",
    "Access-Control-Allow-Origin": "*",
    "X-Content-Type-Options": "nosniff",
    "Cross-Origin-Resource-Policy": "cross-origin",
  });

  object.writeHttpMetadata(headers);

  headers.set(
    "Content-Type",
    object.httpMetadata?.contentType ||
      "application/octet-stream"
  );

  if (object.httpEtag) {
    headers.set("ETag", object.httpEtag);
  }

  return new Response(object.body, {
    status: 200,
    headers,
  });
}

async function getTokenAsset(url, env) {
  if (!env.TOKEN_ASSETS) {
    return new Response("Storage unavailable.", {
      status: 503,
    });
  }

  const key = url.pathname.slice(
    "/token-assets/".length
  );

  if (
    !/^[0-9a-f-]{36}\.(png|jpg|webp|json)$/.test(key)
  ) {
    return new Response("Not found.", {
      status: 404,
    });
  }

  try {
    const object = await env.TOKEN_ASSETS.get(key);

    if (!object) {
      return new Response("Not found.", {
        status: 404,
      });
    }

    return assetResponse(object);
  } catch (error) {
    console.error("R2 read error:", error);

    return new Response("Storage unavailable.", {
      status: 503,
    });
  }
}

async function uploadTokenMetadata(
  request,
  env,
  headers
) {
  if (!env.TOKEN_ASSETS) {
    return json(
      {
        success: false,
        error:
          "R2 storage binding TOKEN_ASSETS is missing.",
      },
      503,
      headers
    );
  }

  const contentLength = Number(
    request.headers.get("Content-Length") || 0
  );

  if (contentLength > MAX_UPLOAD_SIZE) {
    return json(
      {
        success: false,
        error: "Upload exceeds the 5 MB image limit.",
      },
      413,
      headers
    );
  }

  let form;

  try {
    form = await request.formData();
  } catch {
    return json(
      {
        success: false,
        error: "Invalid multipart upload.",
      },
      400,
      headers
    );
  }

  const file = form.get("image");
  const name = String(
    form.get("name") || ""
  ).trim();
  const symbol = String(
    form.get("symbol") || ""
  ).trim().toUpperCase();
  const description = String(
    form.get("description") || ""
  ).trim();

  if (
    !file ||
    typeof file.arrayBuffer !== "function" ||
    typeof file.size !== "number"
  ) {
    return json(
      {
        success: false,
        error: "A token image is required.",
      },
      400,
      headers
    );
  }

  if (
    file.size <= 0 ||
    file.size > MAX_IMAGE_SIZE
  ) {
    return json(
      {
        success: false,
        error:
          "Image must be between 1 byte and 5 MB.",
      },
      413,
      headers
    );
  }

  const imageTypes = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/webp": "webp",
  };

  const extension = imageTypes[file.type];

  if (!extension) {
    return json(
      {
        success: false,
        error:
          "Only PNG, JPEG and WEBP images are allowed.",
      },
      400,
      headers
    );
  }

  if (!name || name.length > 32) {
    return json(
      {
        success: false,
        error:
          "Token name must be between 1 and 32 characters.",
      },
      400,
      headers
    );
  }

  if (!/^[A-Z0-9]{1,10}$/.test(symbol)) {
    return json(
      {
        success: false,
        error:
          "Symbol must be 1–10 uppercase letters or numbers.",
      },
      400,
      headers
    );
  }

  if (description.length > 500) {
    return json(
      {
        success: false,
        error:
          "Description cannot exceed 500 characters.",
      },
      400,
      headers
    );
  }

  let website;
  let twitter;
  let telegram;

  try {
    website =
      validOptionalUrl(form.get("website")) ||
      `${APP_ORIGIN}/`;

    twitter = validOptionalUrl(
      form.get("twitter")
    );

    telegram = validOptionalUrl(
      form.get("telegram")
    );
  } catch {
    return json(
      {
        success: false,
        error:
          "Social links must be valid HTTPS URLs.",
      },
      400,
      headers
    );
  }

  const id = crypto.randomUUID();
  const imageKey = `${id}.${extension}`;
  const metadataKey = `${id}.json`;

  // Keep R2 assets on the Worker domain.
  const imageUrl =
    `${WORKER_ORIGIN}/token-assets/${imageKey}`;

  const metadataUrl =
    `${WORKER_ORIGIN}/token-assets/${metadataKey}`;

  const metadata = {
    name,
    symbol,
    description,
    image: imageUrl,
    extensions: {
      website,
      launchpad: `${APP_ORIGIN}/`,
      ...(twitter && { twitter }),
      ...(telegram && { telegram }),
    },
  };

  try {
    const imageBuffer = await file.arrayBuffer();

    await env.TOKEN_ASSETS.put(
      imageKey,
      imageBuffer,
      {
        httpMetadata: {
          contentType: file.type,
          cacheControl:
            "public, max-age=31536000, immutable",
        },
      }
    );

    await env.TOKEN_ASSETS.put(
      metadataKey,
      JSON.stringify(metadata),
      {
        httpMetadata: {
          contentType:
            "application/json; charset=utf-8",
          cacheControl:
            "public, max-age=31536000, immutable",
        },
      }
    );

    return json(
      {
        success: true,
        imageUrl,
        uri: metadataUrl,
        metadata,
      },
      200,
      headers
    );
  } catch (error) {
    console.error("R2 upload error:", error);

    return json(
      {
        success: false,
        error:
          "Could not save token files to R2.",
      },
      500,
      headers
    );
  }
}

async function buildTokenCreation(
  request,
  headers
) {
  let body;

  try {
    body = await readJson(request);
  } catch (error) {
    const status =
      error.message === "REQUEST_TOO_LARGE"
        ? 413
        : 400;

    return json(
      {
        success: false,
        error:
          status === 413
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
      {
        success: false,
        error:
          "A valid wallet public key and token mint public address are required.",
      },
      400,
      headers
    );
  }

  const metadata = body.tokenMetadata || {
    name: body.name,
    symbol: body.symbol,
    uri: body.uri,
  };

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
        success: false,
        error:
          "Valid token name, symbol and HTTPS metadata URI are required.",
      },
      400,
      headers
    );
  }

  const amount = Number(body.amount ?? 0);
  const slippage = Number(body.slippage ?? 10);
  const priorityFee = Number(
    body.priorityFee ?? 0.0005
  );

  if (
    !Number.isFinite(amount) ||
    amount <= 0 ||
    amount > 100
  ) {
    return json(
      {
        success: false,
        error:
          "Initial buy must be greater than 0 and no more than 100 SOL.",
      },
      400,
      headers
    );
  }

  if (
    !Number.isFinite(slippage) ||
    slippage < 1 ||
    slippage > 50 ||
    !Number.isFinite(priorityFee) ||
    priorityFee < 0 ||
    priorityFee > 0.1
  ) {
    return json(
      {
        success: false,
        error: "Invalid launch transaction settings.",
      },
      400,
      headers
    );
  }

  let creationFee;

  try {
    creationFee = await getCreationFeeQuote();
  } catch (error) {
    console.error(
      "Creation fee quote failed:",
      error
    );

    return json(
      {
        success: false,
        error:
          "The SOL creation fee could not be calculated. Please try again shortly.",
      },
      503,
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
    const response = await fetch(
      PUMPPORTAL_LOCAL_URL,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(20000),
      }
    );

    if (!response.ok) {
      const providerMessage =
        await response.text().catch(() => "");

      console.error(
        "PumpPortal create error:",
        response.status,
        providerMessage
      );

      return json(
        {
          success: false,
          error:
            "PumpPortal could not build the token creation transaction.",
          providerStatus: response.status,
          providerMessage:
            providerMessage.slice(0, 500),
        },
        502,
        headers
      );
    }

    const transaction =
      await response.arrayBuffer();

    if (
      transaction.byteLength === 0 ||
      transaction.byteLength > MAX_TRANSACTION_SIZE
    ) {
      return json(
        {
          success: false,
          error:
            "Invalid transaction returned by PumpPortal.",
        },
        502,
        headers
      );
    }

    return json(
      {
        success: true,
        transaction: encodeBase64(transaction),
        creationFee,
      },
      200,
      headers
    );
  } catch (error) {
    console.error(
      "PumpPortal create request failed:",
      error
    );

    return json(
      {
        success: false,
        error:
          "Unable to contact PumpPortal. Please try again.",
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
      error.message === "REQUEST_TOO_LARGE"
        ? 413
        : 400;

    return json(
      {
        success: false,
        error:
          status === 413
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
      {
        success: false,
        error: validationError,
      },
      400,
      headers
    );
  }

  const payload = {
    publicKey: body.publicKey,
    action: body.action,
    mint: body.mint,
    amount: body.amount,
    denominatedInSol: String(
      body.denominatedInSol
    ),
    slippage: Number(body.slippage ?? 10),
    priorityFee: Number(
      body.priorityFee ?? 0.00001
    ),
    pool: body.pool ?? "auto",
  };

  try {
    const response = await fetch(
      PUMPPORTAL_LOCAL_URL,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(15000),
      }
    );

    if (!response.ok) {
      const providerMessage =
        await response.text().catch(() => "");

      console.error(
        "PumpPortal trade error:",
        response.status,
        providerMessage
      );

      return json(
        {
          success: false,
          error:
            "PumpPortal could not build the trade transaction.",
          providerStatus: response.status,
          providerMessage:
            providerMessage.slice(0, 500),
        },
        502,
        headers
      );
    }

    const transaction =
      await response.arrayBuffer();

    if (
      transaction.byteLength === 0 ||
      transaction.byteLength > MAX_TRANSACTION_SIZE
    ) {
      return json(
        {
          success: false,
          error:
            "Invalid transaction returned by PumpPortal.",
        },
        502,
        headers
      );
    }

    return json(
      {
        success: true,
        transaction: encodeBase64(transaction),

        // Frontend must add the fee transfer
        // to the same signed transaction.
        // PumpingHub charges only on buys.
        tradeFee: getTradingFee(body.action),
      },
      200,
      headers
    );
  } catch (error) {
    console.error(
      "PumpPortal trade request failed:",
      error
    );

    return json(
      {
        success: false,
        error:
          "Unable to contact PumpPortal. Please try again.",
      },
      502,
      headers
    );
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (
      request.method === "GET" &&
      url.pathname.startsWith("/token-assets/")
    ) {
      return getTokenAsset(url, env);
    }

    const origin =
      request.headers.get("Origin");

    const headers = headersFor(origin);

    if (origin && origin !== APP_ORIGIN) {
      return json(
        {
          success: false,
          error: "Website origin not authorized.",
        },
        403,
        headers
      );
    }

    if (request.method === "OPTIONS") {
      if (origin !== APP_ORIGIN) {
        return new Response(null, {
          status: 403,
          headers,
        });
      }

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
          service: "PumpingHub API",
          website: `${APP_ORIGIN}/`,
          trading: "available",
          tokenImageStorage: env.TOKEN_ASSETS
            ? "configured"
            : "not-configured",
          fees: {
            creation: {
              amountUsd:
                PLATFORM_CREATION_FEE_USD,
              currency: "SOL",
            },
            buy: {
              feeBps: PLATFORM_BUY_FEE_BPS,
              feePercent:
                PLATFORM_TRADING_FEE_PERCENT,
            },
            sell: {
              feeBps: PLATFORM_SELL_FEE_BPS,
              feePercent: 0,
            },
            treasury: PLATFORM_TREASURY,
          },
        },
        200,
        headers
      );
    }

    if (request.method !== "POST") {
      return json(
        {
          success: false,
          error: "Method not allowed.",
        },
        405,
        headers
      );
    }

    if (url.pathname === "/api/token/metadata") {
      return uploadTokenMetadata(
        request,
        env,
        headers
      );
    }

    if (url.pathname === "/api/token/build") {
      return buildTokenCreation(
        request,
        headers
      );
    }

    if (url.pathname === "/api/trade/build") {
      return buildTrade(
        request,
        headers
      );
    }

    return json(
      {
        success: false,
        error: "Route not found.",
      },
      404,
      headers
    );
  },
};
