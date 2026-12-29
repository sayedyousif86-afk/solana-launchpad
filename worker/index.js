
const PUMPPORTAL_LOCAL_URL = "https://pumpportal.fun/api/trade-local";

const ALLOWED_POOLS = new Set([
  "pump",
  "raydium",
  "pump-amm",
  "launchlab",
  "raydium-cpmm",
  "bonk",
  "auto",
]);

const BASE58_ALPHABET =
  "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

function isValidPublicKey(value) {
  if (
    typeof value !== "string" ||
    !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value)
  ) {
    return false;
  }

  try {
    let decoded = 0n;

    for (const character of value) {
      const digit = BASE58_ALPHABET.indexOf(character);

      if (digit < 0) return false;

      decoded = decoded * 58n + BigInt(digit);
    }

    let byteLength = 0;

    while (decoded > 0n) {
      decoded >>= 8n;
      byteLength++;
    }

    for (const character of value) {
      if (character !== "1") break;
      byteLength++;
    }

    return byteLength === 32;
  } catch {
    return false;
  }
}

function getHeaders(origin, env) {
  const headers = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Vary": "Origin",
  };

  if (origin && env.APP_ORIGIN && origin === env.APP_ORIGIN) {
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

function validateTrade(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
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

  const isPercentage =
    typeof body.amount === "string" &&
    /^\d{1,3}(\.\d{1,2})?%$/.test(body.amount);

  if (isPercentage) {
    const percentage = Number(body.amount.slice(0, -1));

    if (
      body.action !== "sell" ||
      body.denominatedInSol !== false ||
      percentage <= 0 ||
      percentage > 100
    ) {
      return "Percentage amounts are only supported for token sells, from 1% to 100%.";
    }
  } else {
    if (
      typeof body.amount !== "number" ||
      !Number.isFinite(body.amount) ||
      body.amount <= 0
    ) {
      return "Amount must be a positive number or a valid sell percentage.";
    }
  }

  if (typeof body.denominatedInSol !== "boolean") {
    return "denominatedInSol must be true or false.";
  }

  const slippage = Number(body.slippage ?? 10);

  if (
    !Number.isFinite(slippage) ||
    slippage < 1 ||
    slippage > 50
  ) {
    return "Slippage must be between 1 and 50 percent.";
  }

  const priorityFee = Number(body.priorityFee ?? 0.00001);

  if (
    !Number.isFinite(priorityFee) ||
    priorityFee < 0 ||
    priorityFee > 0.1
  ) {
    return "Priority fee must be between 0 and 0.1 SOL.";
  }

  const pool = body.pool ?? "auto";

  if (!ALLOWED_POOLS.has(pool)) {
    return "Unsupported trading pool.";
  }

  return null;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");
    const headers = getHeaders(origin, env);

    // Browser requests must come from the configured frontend.
    if (origin && (!env.APP_ORIGIN || origin !== env.APP_ORIGIN)) {
      return json(
        { error: "This website is not authorized to use the API." },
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

    if (
      request.method !== "POST" ||
      url.pathname !== "/api/trade/build"
    ) {
      return json(
        { error: "Route not found." },
        404,
        headers
      );
    }

    const contentLength = Number(
      request.headers.get("Content-Length") || 0
    );

    if (contentLength > 10000) {
      return json(
        { error: "Request is too large." },
        413,
        headers
      );
    }

    let body;

    try {
      const rawBody = await request.text();

      if (rawBody.length > 10000) {
        return json(
          { error: "Request is too large." },
          413,
          headers
        );
      }

      body = JSON.parse(rawBody);
    } catch {
      return json(
        { error: "Request must contain valid JSON." },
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
        const errorText = await response.text();

        return json(
          {
            error: "PumpPortal could not build the transaction.",
            providerStatus: response.status,
            details: errorText.slice(0, 300),
          },
          502,
          headers
        );
      }

      // PumpPortal returns serialized transaction bytes.
      const transaction = await response.arrayBuffer();

      if (
        !transaction ||
        transaction.byteLength === 0 ||
        transaction.byteLength > 10000
      ) {
        return json(
          { error: "PumpPortal returned an invalid transaction." },
          502,
          headers
        );
      }

      const bytes = new Uint8Array(transaction);
      let binary = "";

      for (let i = 0; i < bytes.length; i += 0x8000) {
        binary += String.fromCharCode(
          ...bytes.subarray(i, i + 0x8000)
        );
      }

      return json(
        {
          success: true,
          transaction: btoa(binary),
          message:
            "Unsigned transaction created. Your wallet must approve and sign it.",
        },
        200,
        headers
      );
    } catch {
      return json(
        {
          error: "Unable to connect to the transaction provider or the request timed out.",
        },
        502,
        headers
      );
    }
  },
};
