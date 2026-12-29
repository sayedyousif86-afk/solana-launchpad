
import {
  VersionedTransaction,
  PublicKey,
  SystemProgram,
  TransactionMessage,
} from "@solana/web3.js";

const API_BASE_URL = (
  import.meta.env.VITE_API_URL || ""
).replace(/\/$/, "");

const TRANSACTION_BUILD_TIMEOUT = 20000;
const CONFIRMATION_TIMEOUT = 45000;
const CONFIRMATION_POLL_INTERVAL = 1500;

const PLATFORM_TREASURY = new PublicKey(
  "FrJz8aMQtC3NhVXghz7tsbbauTiM2ocWLb7PiwwCHhLn"
);

const PLATFORM_FEE_BPS = 45;
const PLATFORM_FEE_PERCENT = PLATFORM_FEE_BPS / 100;

function isValidAmount(amount, action, denominatedInSol) {
  if (typeof amount === "number") {
    return Number.isFinite(amount) && amount > 0;
  }

  if (typeof amount === "string") {
    const percentageMatch = amount.match(
      /^(\d{1,3}(?:\.\d{1,2})?)%$/
    );

    if (!percentageMatch) return false;

    const percentage = Number(percentageMatch[1]);

    return (
      action === "sell" &&
      denominatedInSol === false &&
      percentage > 0 &&
      percentage <= 100
    );
  }

  return false;
}

function validateTradeInput({
  publicKey,
  mint,
  action,
  amount,
  denominatedInSol,
  slippage,
  priorityFee,
  pool,
}) {
  if (!publicKey || typeof publicKey.toBase58 !== "function") {
    throw new Error("Connect your Solana wallet first.");
  }

  if (
    typeof mint !== "string" ||
    !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)
  ) {
    throw new Error("Enter a valid token mint address.");
  }

  if (!["buy", "sell"].includes(action)) {
    throw new Error("Invalid trading action.");
  }

  if (!isValidAmount(amount, action, denominatedInSol)) {
    throw new Error(
      "Enter a valid amount. Percentage amounts are only supported for token sells."
    );
  }

  if (typeof denominatedInSol !== "boolean") {
    throw new Error("Invalid trade denomination.");
  }

  if (
    !Number.isFinite(slippage) ||
    slippage < 1 ||
    slippage > 50
  ) {
    throw new Error("Slippage must be between 1% and 50%.");
  }

  if (
    !Number.isFinite(priorityFee) ||
    priorityFee < 0 ||
    priorityFee > 0.1
  ) {
    throw new Error("Priority fee must be between 0 and 0.1 SOL.");
  }

  const allowedPools = [
    "pump",
    "raydium",
    "pump-amm",
    "launchlab",
    "raydium-cpmm",
    "bonk",
    "auto",
  ];

  if (!allowedPools.includes(pool)) {
    throw new Error("Unsupported trading pool.");
  }
}

async function requestTransaction(payload) {
  let response;

  try {
    response = await fetch(
      `${API_BASE_URL}/api/trade/build`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(TRANSACTION_BUILD_TIMEOUT),
      }
    );
  } catch (error) {
    if (
      error?.name === "TimeoutError" ||
      error?.name === "AbortError"
    ) {
      throw new Error(
        "Transaction request timed out. Please try again."
      );
    }

    throw new Error(
      "Unable to contact the trading service. Check your connection."
    );
  }

  let result;

  try {
    result = await response.json();
  } catch {
    throw new Error(
      "The trading service returned an invalid response."
    );
  }

  if (!response.ok || !result.success) {
    throw new Error(
      result.error || "Unable to build the transaction."
    );
  }

  if (
    typeof result.transaction !== "string" ||
    !result.transaction
  ) {
    throw new Error("Transaction data was not returned.");
  }

  return {
    transaction: result.transaction,
    tradeFee: result.tradeFee || null,
  };
}

function decodeTransaction(base64) {
  try {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);

    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }

    if (bytes.length === 0) {
      throw new Error("Empty transaction.");
    }

    return VersionedTransaction.deserialize(bytes);
  } catch {
    throw new Error("The transaction data is invalid.");
  }
}

function validateTradeFee(tradeFee, action) {
  if (!tradeFee) {
    throw new Error(
      "The trading service did not return platform fee details. No transaction was sent."
    );
  }

  if (
    tradeFee.action !== action ||
    tradeFee.feeBps !== PLATFORM_FEE_BPS ||
    tradeFee.treasury !== PLATFORM_TREASURY.toBase58()
  ) {
    throw new Error(
      "Platform fee verification failed. No transaction was sent."
    );
  }

  return {
    feeBps: PLATFORM_FEE_BPS,
    feePercent: PLATFORM_FEE_PERCENT,
    treasury: PLATFORM_TREASURY.toBase58(),
  };
}

async function addBuyPlatformFee({
  connection,
  transaction,
  publicKey,
  amount,
  denominatedInSol,
}) {
  if (!denominatedInSol || typeof amount !== "number") {
    throw new Error(
      "The 0.45% platform fee requires a SOL-denominated buy amount. No transaction was sent."
    );
  }

  const amountLamports = BigInt(
    Math.ceil(amount * 1_000_000_000)
  );

  const feeLamports =
    (amountLamports * BigInt(PLATFORM_FEE_BPS) + 9999n) /
    10000n;

  if (feeLamports <= 0n) {
    throw new Error("Invalid platform fee calculation.");
  }

  const lookupTableAccounts = [];

  for (const lookup of transaction.message.addressTableLookups || []) {
    const response = await connection.getAddressLookupTable(
      lookup.accountKey,
      { commitment: "confirmed" }
    );

    if (!response?.value) {
      throw new Error(
        "Unable to verify transaction address lookup tables. No transaction was sent."
      );
    }

    lookupTableAccounts.push(response.value);
  }

  let message;

  try {
    message = TransactionMessage.decompile(
      transaction.message,
      {
        addressLookupTableAccounts: lookupTableAccounts,
      }
    );
  } catch {
    throw new Error(
      "Unable to safely prepare the platform fee instruction. No transaction was sent."
    );
  }

  if (!message.payerKey.equals(publicKey)) {
    throw new Error(
      "Transaction wallet verification failed. No transaction was sent."
    );
  }

  const feeInstruction = SystemProgram.transfer({
    fromPubkey: publicKey,
    toPubkey: PLATFORM_TREASURY,
    lamports: feeLamports,
  });

  message.instructions.push(feeInstruction);

  const updatedMessage = message.compileToV0Message(
    lookupTableAccounts
  );

  const updatedTransaction = new VersionedTransaction(
    updatedMessage
  );

  updatedTransaction.signatures = transaction.signatures;

  return {
    transaction: updatedTransaction,
    feeLamports,
  };
}

export async function buildTradeTransaction({
  connection,
  publicKey,
  mint,
  action,
  amount,
  denominatedInSol = true,
  slippage = 10,
  priorityFee = 0.00001,
  pool = "auto",
}) {
  validateTradeInput({
    publicKey,
    mint,
    action,
    amount,
    denominatedInSol,
    slippage,
    priorityFee,
    pool,
  });

  const result = await requestTransaction({
    publicKey: publicKey.toBase58(),
    mint,
    action,
    amount,
    denominatedInSol,
    slippage,
    priorityFee,
    pool,
  });

  const verifiedFee = validateTradeFee(
    result.tradeFee,
    action
  );

  const transaction = decodeTransaction(
    result.transaction
  );

  const feePayer = transaction.message.staticAccountKeys?.[0];

  if (!feePayer || !feePayer.equals(publicKey)) {
    throw new Error(
      "Transaction wallet verification failed. No transaction was sent."
    );
  }

  if (action === "sell") {
    throw new Error(
      "Sell trading is temporarily unavailable until the platform fee can be calculated from verified actual SOL proceeds and collected atomically. No transaction was sent."
    );
  }

  const feeResult = await addBuyPlatformFee({
    connection,
    transaction,
    publicKey,
    amount,
    denominatedInSol,
  });

  return {
    transaction: feeResult.transaction,
    platformFee: {
      ...verifiedFee,
      lamports: feeResult.feeLamports.toString(),
      sol: (
        Number(feeResult.feeLamports) / 1_000_000_000
      ).toFixed(9),
    },
  };
}

async function checkWalletBalance({
  connection,
  publicKey,
  transaction,
  action,
  amount,
  platformFeeLamports,
}) {
  const [balance, feeResponse] = await Promise.all([
    connection.getBalance(publicKey, "confirmed"),
    connection.getFeeForMessage(
      transaction.message,
      "confirmed"
    ),
  ]);

  const estimatedFee = feeResponse?.value ?? 0;

  const buyAmountLamports =
    action === "buy" && typeof amount === "number"
      ? BigInt(Math.ceil(amount * 1_000_000_000))
      : 0n;

  const platformFee =
    platformFeeLamports || 0n;

  const requiredLamports =
    buyAmountLamports +
    BigInt(estimatedFee) +
    platformFee;

  if (BigInt(balance) < requiredLamports) {
    const available = (
      balance / 1_000_000_000
    ).toFixed(5);

    const required = (
      Number(requiredLamports) / 1_000_000_000
    ).toFixed(5);

    throw new Error(
      `Insufficient SOL. Available: ${available} SOL. Estimated minimum including the platform fee and network fee: ${required} SOL. Additional account rent may also be required.`
    );
  }
}

function sleep(milliseconds) {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

async function waitForConfirmation(connection, signature) {
  const startedAt = Date.now();

  while (Date.now() - startedAt < CONFIRMATION_TIMEOUT) {
    const response = await connection.getSignatureStatuses(
      [signature],
      {
        searchTransactionHistory: true,
      }
    );

    const status = response.value[0];

    if (status) {
      if (status.err) {
        return {
          confirmed: false,
          failed: true,
          confirmationStatus: "failed",
          error: JSON.stringify(status.err),
        };
      }

      if (
        status.confirmationStatus === "confirmed" ||
        status.confirmationStatus === "finalized" ||
        status.confirmations === null
      ) {
        return {
          confirmed: true,
          failed: false,
          confirmationStatus:
            status.confirmationStatus || "finalized",
        };
      }
    }

    await sleep(CONFIRMATION_POLL_INTERVAL);
  }

  return {
    confirmed: false,
    failed: false,
    confirmationStatus: "pending",
  };
}

export async function executeTrade({
  wallet,
  connection,
  mint,
  action,
  amount,
  denominatedInSol = true,
  slippage = 10,
  priorityFee = 0.00001,
  pool = "auto",
}) {
  if (!wallet?.publicKey || !wallet?.sendTransaction) {
    throw new Error(
      "Connect a compatible Solana wallet first."
    );
  }

  if (!connection) {
    throw new Error("Solana connection is unavailable.");
  }

  const built = await buildTradeTransaction({
    connection,
    publicKey: wallet.publicKey,
    mint,
    action,
    amount,
    denominatedInSol,
    slippage,
    priorityFee,
    pool,
  });

  const transaction = built.transaction;

  await checkWalletBalance({
    connection,
    publicKey: wallet.publicKey,
    transaction,
    action,
    amount,
    platformFeeLamports: BigInt(
      built.platformFee.lamports
    ),
  });

  let signature;

  try {
    signature = await wallet.sendTransaction(
      transaction,
      connection,
      {
        preflightCommitment: "confirmed",
        maxRetries: 3,
      }
    );
  } catch (error) {
    throw new Error(
      error?.message ||
      "Your wallet could not submit the transaction."
    );
  }

  if (!signature) {
    throw new Error(
      "The wallet did not return a transaction signature."
    );
  }

  const explorerUrl =
    `https://solscan.io/tx/${signature}`;

  let confirmation;

  try {
    confirmation = await waitForConfirmation(
      connection,
      signature
    );
  } catch {
    return {
      signature,
      explorerUrl,
      confirmed: false,
      confirmationStatus: "unknown",
      platformFee: built.platformFee,
      message:
        "The transaction was submitted, but its status could not be checked. Check Solscan before trying again.",
    };
  }

  if (confirmation.failed) {
    throw new Error(
      `Transaction failed on Solana. ${confirmation.error} Check the transaction on Solscan: ${explorerUrl}`
    );
  }

  return {
    signature,
    explorerUrl,
    confirmed: confirmation.confirmed,
    confirmationStatus: confirmation.confirmationStatus,
    platformFee: built.platformFee,
    message: confirmation.confirmed
      ? "Transaction confirmed. The platform fee was included in the transaction."
      : "Transaction submitted. Confirmation is still pending. Check Solscan before trying again.",
  };
}
