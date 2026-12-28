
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

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Content-Type": "application/json",
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: corsHeaders,
  });
}

function isValidPublicKey(value) {
  return (
    typeof value === "string" &&
    /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value)
  );
}

function encodeBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";

  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }

  return btoa(binary);
}

function validateTrade(body) {
  if (!body || typeof body !== "object") {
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

  if (typeof body.amount !== "number" || !Number.isFinite(body.amount) || body.amount <= 0) {
    return "Amount must be a positive number.";
  }

  if (typeof body.denominatedInSol !== "boolean") {
    return "denominatedInSol must be true or false.";
  }

  const slippage = Number(body.slippage ?? 10);

  if (!Number.isFinite(slippage) || slippage < 1 || slippage > 50) {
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
  async fetch(request) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: corsHeaders,
      });
    }

    if (request.method === "GET" && url.pathname === "/api/health") {
      return json({
        status: "ok",
        service: "Solana Launchpad API",
      });
    }

    if (request.method !== "POST" || url.pathname !== "/api/trade/build") {
      return json({ error: "Route not found." }, 404);
    }

    let body;

    try {
      body = await request.json();
    } catch {
      return json({ error: "Request must contain valid JSON." }, 400);
    }

    const validationError = validateTrade(body);

    if (validationError) {
      return json({ error: validationError }, 400);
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
      });

      if (!response.ok) {
        const errorText = await response.text();

        return json(
          {
            error: "PumpPortal could not build the transaction.",
            details: errorText.slice(0, 500),
          },
          502
        );
      }

      const transaction = await response.arrayBuffer();

      if (!transaction || transaction.byteLength === 0) {
        return json(
          { error: "PumpPortal returned an empty transaction." },
          502
        );
      }

      return json({
        success: true,
        transaction: encodeBase64(transaction),
        message: "Unsigned transaction created. Wallet signature required.",
      });
    } catch {
      return json(
        { error: "Unable to connect to the transaction provider." },
        502
      );
    }
  },
};

