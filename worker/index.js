
const PUMPPORTAL_LOCAL_URL =
  "https://pumpportal.fun/api/trade-local";

const PINATA_UPLOAD_URL =
  "https://uploads.pinata.cloud/v3/files";

const ALLOWED_POOLS = new Set([
  "pump",
  "raydium",
  "pump-amm",
  "launchlab",
  "raydium-cpmm",
  "bonk",
  "auto",
]);

const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
const MAX_REQUEST_SIZE = 7 * 1024 * 1024;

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
    Vary: "Origin",
  };

  if (origin && origin === env.APP_ORIGIN) {
    headers["Access-Control-Allow-Origin"] = env.APP_ORIGIN;
    headers["Access-Control-Allow-Methods"] =
      "GET, POST, OPTIONS";
    headers["Access-Control-Allow-Headers"] =
      "Content-Type";
  }

  return headers;
}

function json(data, status, headers) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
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

async function uploadToPinata(file, filename, env) {
  if (!env.PINATA_JWT) {
    throw new Error("PINATA_NOT_CONFIGURED");
  }

  const form = new FormData();

  form.append("network", "public");
  form.append("file", file, filename);

  const response = await fetch(PINATA_UPLOAD_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.PINATA_JWT}`,
    },
    body: form,
    signal: AbortSignal.timeout(30000),
  });

  if (!response.ok) {
    throw new Error("PINATA_UPLOAD_FAILED");
  }

  const result = await response.json();
  const cid = result?.data?.cid;

  if (
    typeof cid !== "string" ||
    !/^[a-zA-Z0-9]+$/.test(cid)
  ) {
    throw new Error("INVALID_PINATA_RESPONSE");
  }

  return cid;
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

async function uploadTokenMetadata(request, env, headers) {
  if (!env.PINATA_JWT) {
    return json(
      { error: "Token image storage is not configured yet." },
      503,
      headers
    );
  }

  const contentLength = Number(
    request.headers.get("Content-Length") || 0
  );

  if (contentLength > MAX_REQUEST_SIZE) {
    return json(
      { error: "Upload exceeds the allowed size." },
      413,
      headers
    );
  }

  let form;

  try {
    form = await request.formData();
  } catch {
    return json(
      { error: "Invalid multipart upload." },
      400,
      headers
    );
  }

  const name = String(form.get("name") || "").trim();
  const symbol = String(form.get("symbol") || "")
    .trim()
    .toUpperCase();

  const description = String(
    form.get("description") || ""
  ).trim();

  const image = form.get("file");

  if (
    !name ||
    name.length > 32 ||
    !/^[A-Z0-9]{1,10}$/.test(symbol)
  ) {
    return json(
      { error: "Invalid token name or symbol." },
      400,
      headers
    );
  }

  if (description.length > 500) {
    return json(
      { error: "Description cannot exceed 500 characters." },
      400,
      headers
    );
  }

  if (
    !image ||
    typeof image.size !== "number" ||
    image.size <= 0 ||
    image.size > MAX_IMAGE_SIZE
  ) {
    return json(
      { error: "Choose an image smaller than 5 MB." },
      400,
      headers
    );
  }

  const allowedTypes = new Set([
    "image/png",
    "image/jpeg",
    "image/webp",
  ]);

  if (!allowedTypes.has(image.type)) {
    return json(
      { error: "Only PNG, JPG and WEBP images are supported." },
      400,
      headers
    );
  }

  try {
    const imageCid = await uploadToPinata(
      image,
      image.name || "token-image",
      env
    );

    const imageUri = `https://ipfs.io/ipfs/${imageCid}`;

    const metadata = {
      name,
      symbol,
      description,
      image: imageUri,
      showName: true,
      createdOn: "Solana Launchpad",
      website: cleanOptionalUrl(form.get("website")),
      twitter: cleanOptionalUrl(form.get("twitter")),
      telegram: cleanOptionalUrl(form.get("telegram")),
    };

    const metadataFile = new File(
      [JSON.stringify(metadata)],
      `${symbol.toLowerCase()}-metadata.json`,
      { type: "application/json" }
    );

    const metadataCid = await uploadToPinata(
      metadataFile,
      metadataFile.name,
      env
    );

    return json(
      {
        success: true,
        imageUri,
        metadataUri: `https://ipfs.io/ipfs/${metadataCid}`,
        name,
        symbol,
      },
      200,
      headers
    );
  } catch (error) {
    const message =
      error.message === "PINATA_NOT_CONFIGURED"
        ? "Token storage is not configured."
        : "Unable to upload token metadata. Please try again.";

    return json(
      { error: message },
      502,
      headers
    );
  }
}

async function buildTokenCreation(request, headers) {
  let body;

  try {
    body = await request.json();
  } catch {
    return json(
      { error: "Invalid JSON request." },
      400,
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
    typeof metadata.uri !== "string" ||
    !metadata.name.trim() ||
    !/^[A-Z0-9]{1,10}$/.test(metadata.symbol) ||
    !metadata.uri.startsWith("https://ipfs.io/ipfs/")
  ) {
    return json(
      { error: "Invalid token metadata." },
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
      { error: "Initial buy must be greater than 0 and no more than 100 SOL." },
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
          error: "The provider could not build the creation transaction.",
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
      transaction.byteLength > 10000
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
      { error: "Unable to contact the token creation provider." },
      502,
      headers
    );
  }
}

async function buildTrade(request, headers) {
  let body;

  try {
    body = await request.json();
  } catch {
    return json(
      { error: "Invalid JSON request." },
      400,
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
          error: "The provider could not build the trade transaction.",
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
      transaction.byteLength > 10000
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
      { error: "Unable to contact the trading provider." },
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
      return uploadTokenMetadata(request, env, headers);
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
