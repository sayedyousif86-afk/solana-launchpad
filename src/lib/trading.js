
import { VersionedTransaction } from "@solana/web3.js";

const API_BASE_URL = (
  import.meta.env.VITE_API_URL || ""
).replace(/\/$/, "");

const TRANSACTION_BUILD_TIMEOUT = 20000;
const CONFIRMATION_TIMEOUT = 45000;
const CONFIRMATION_POLL_INTERVAL = 1500;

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

  return result.transaction;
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

export async function buildTradeTransaction({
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

  const transactionBase64 = await requestTransaction({
    publicKey: publicKey.toBase58(),
    mint,
    action,
    amount,
    denominatedInSol,
    slippage,
    priorityFee,
    pool,
  });

  const transaction = decodeTransaction(transactionBase64);

  const feePayer = transaction.message.staticAccountKeys?.[0];

  if (!feePayer || !feePayer.equals(publicKey)) {
    throw new Error(
      "Transaction wallet verification failed. No transaction was sent."
    );
  }

  return transaction;
}

async function checkWalletBalance({
  connection,
  publicKey,
  transaction,
  action,
  amount,
}) {
  const [balance, feeResponse] = await Promise.all([
    connection.getBalance(publicKey, "confirmed"),
    connection.getFeeForMessage(
      transaction.message,
      "confirmed"
    ),
  ]);

  // If the RPC cannot estimate the fee, wallet preflight
  // remains responsible for the final balance check.
  const estimatedFee = feeResponse?.value ?? 0;

  const buyAmountLamports =
    action === "buy" && typeof amount === "number"
      ? BigInt(Math.ceil(amount * 1_000_000_000))
      : 0n;

  const requiredLamports =
    buyAmountLamports + BigInt(estimatedFee);

  if (BigInt(balance) < requiredLamports) {
    const available = (balance / 1_000_000_000).toFixed(5);
    const required = (
      Number(requiredLamports) / 1_000_000_000
    ).toFixed(5);

    throw new Error(
      `Insufficient SOL. Available: ${available} SOL. Estimated minimum for this trade and network fee: ${required} SOL. Additional account rent may also be required.`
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
    throw new Error("Connect a compatible Solana wallet first.");
  }

  if (!connection) {
    throw new Error("Solana connection is unavailable.");
  }

  const transaction = await buildTradeTransaction({
    publicKey: wallet.publicKey,
    mint,
    action,
    amount,
    denominatedInSol,
    slippage,
    priorityFee,
    pool,
  });

  await checkWalletBalance({
    connection,
    publicKey: wallet.publicKey,
    transaction,
    action,
    amount,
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
  } catch (error) {
    return {
      signature,
      explorerUrl,
      confirmed: false,
      confirmationStatus: "unknown",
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
    message: confirmation.confirmed
      ? "Transaction confirmed."
      : "Transaction submitted. Confirmation is still pending. Check Solscan before trying again.",
  };
}
