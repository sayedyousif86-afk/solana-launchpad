
import { VersionedTransaction } from "@solana/web3.js";

const API_BASE_URL = import.meta.env.VITE_API_URL || "";

async function requestTransaction(payload) {
  const response = await fetch(`${API_BASE_URL}/api/trade/build`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  const result = await response.json();

  if (!response.ok || !result.success) {
    throw new Error(result.error || "Unable to build transaction.");
  }

  if (!result.transaction) {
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
  if (!publicKey) {
    throw new Error("Connect your Solana wallet first.");
  }

  if (!mint || !["buy", "sell"].includes(action)) {
    throw new Error("Invalid token or trading action.");
  }

  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("Enter a valid trade amount.");
  }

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

  return decodeTransaction(transactionBase64);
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

  const signature = await wallet.sendTransaction(
    transaction,
    connection
  );

  const confirmation = await connection.confirmTransaction(
    signature,
    "confirmed"
  );

  if (confirmation.value.err) {
    throw new Error("The blockchain transaction failed.");
  }

  return {
    signature,
    explorerUrl: `https://solscan.io/tx/${signature}`,
  };
}
