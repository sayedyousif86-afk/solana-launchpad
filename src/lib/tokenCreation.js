
import { Keypair, VersionedTransaction } from "@solana/web3.js";

const API_BASE_URL = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");

const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
const MAX_INITIAL_BUY = 100;

function validateUrl(value, label) {
  const input = String(value || "").trim();

  if (!input) return "";

  let parsed;

  try {
    parsed = new URL(input);
  } catch {
    throw new Error(`${label} must be a valid URL.`);
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error(`${label} must start with http:// or https://.`);
  }

  return input;
}

function validateImage(image) {
  if (!image) {
    throw new Error("Please select a token image.");
  }

  if (!(image instanceof File)) {
    throw new Error("The selected image is invalid.");
  }

  const allowedTypes = [
    "image/png",
    "image/jpeg",
    "image/webp",
  ];

  if (!allowedTypes.includes(image.type)) {
    throw new Error("Image must be PNG, JPG, or WEBP.");
  }

  if (image.size > MAX_IMAGE_SIZE) {
    throw new Error("Image size cannot exceed 5 MB.");
  }
}

function validateTokenDetails({
  name,
  symbol,
  description,
  initialBuySol,
  slippage,
  priorityFee,
}) {
  const cleanName = String(name || "").trim();
  const cleanSymbol = String(symbol || "").trim().toUpperCase();
  const cleanDescription = String(description || "").trim();

  if (cleanName.length < 1 || cleanName.length > 32) {
    throw new Error("Token name must be between 1 and 32 characters.");
  }

  if (!/^[A-Z0-9]{1,10}$/.test(cleanSymbol)) {
    throw new Error(
      "Symbol must contain 1–10 uppercase letters or numbers."
    );
  }

  if (cleanDescription.length > 500) {
    throw new Error("Description cannot exceed 500 characters.");
  }

  const buyAmount = Number(initialBuySol);
  const slippageValue = Number(slippage);
  const priorityFeeValue = Number(priorityFee);

  if (
    !Number.isFinite(buyAmount) ||
    buyAmount <= 0 ||
    buyAmount > MAX_INITIAL_BUY
  ) {
    throw new Error(
      "Initial buy must be greater than 0 and no more than 100 SOL."
    );
  }

  if (
    !Number.isFinite(slippageValue) ||
    slippageValue < 1 ||
    slippageValue > 50
  ) {
    throw new Error("Slippage must be between 1% and 50%.");
  }

  if (
    !Number.isFinite(priorityFeeValue) ||
    priorityFeeValue < 0 ||
    priorityFeeValue > 0.1
  ) {
    throw new Error("Priority fee must be between 0 and 0.1 SOL.");
  }

  return {
    name: cleanName,
    symbol: cleanSymbol,
    description: cleanDescription,
    initialBuySol: buyAmount,
    slippage: slippageValue,
    priorityFee: priorityFeeValue,
  };
}

async function readResponse(response) {
  let data;

  try {
    data = await response.json();
  } catch {
    throw new Error("The server returned an invalid response.");
  }

  if (!response.ok) {
    throw new Error(
      data?.error ||
      data?.message ||
      `Server request failed (${response.status}).`
    );
  }

  return data;
}

async function uploadTokenMetadata({
  image,
  name,
  symbol,
  description,
  website,
  twitter,
  telegram,
}) {
  const formData = new FormData();

  formData.append("file", image);
  formData.append("name", name);
  formData.append("symbol", symbol);
  formData.append("description", description);
  formData.append("website", website);
  formData.append("twitter", twitter);
  formData.append("telegram", telegram);

  const response = await fetch(
    `${API_BASE_URL}/api/token/metadata`,
    {
      method: "POST",
      body: formData,
    }
  );

  const data = await readResponse(response);

  if (!data.imageUri || !data.metadataUri) {
    throw new Error("The server did not return valid IPFS metadata.");
  }

  return data;
}

async function buildCreationTransaction({
  publicKey,
  mint,
  tokenMetadata,
  initialBuySol,
  slippage,
  priorityFee,
}) {
  const response = await fetch(
    `${API_BASE_URL}/api/token/build`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        publicKey,
        mint,
        tokenMetadata,
        amount: initialBuySol,
        slippage,
        priorityFee,
      }),
    }
  );

  const data = await readResponse(response);

  const encodedTransaction =
    data.transaction ||
    data.transactionBase64 ||
    data.tx;

  if (
    typeof encodedTransaction !== "string" ||
    !encodedTransaction.length
  ) {
    throw new Error("The server did not return a creation transaction.");
  }

  return encodedTransaction;
}

function decodeTransaction(encoded) {
  try {
    const binary = atob(encoded);
    const bytes = new Uint8Array(binary.length);

    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }

    return VersionedTransaction.deserialize(bytes);
  } catch {
    throw new Error("Unable to decode the token creation transaction.");
  }
}

function validateTransactionSigners(transaction, walletPublicKey, mintPublicKey) {
  const message = transaction.message;
  const requiredSignatures = message.header.numRequiredSignatures;
  const signerKeys = message.staticAccountKeys.slice(
    0,
    requiredSignatures
  );

  if (!message.staticAccountKeys[0]?.equals(walletPublicKey)) {
    throw new Error(
      "Transaction security check failed: your wallet is not the fee payer."
    );
  }

  const walletIsRequiredSigner = signerKeys.some((key) =>
    key.equals(walletPublicKey)
  );

  if (!walletIsRequiredSigner) {
    throw new Error(
      "Transaction security check failed: your wallet signature is missing."
    );
  }

  const mintIsRequiredSigner = signerKeys.some((key) =>
    key.equals(mintPublicKey)
  );

  if (!mintIsRequiredSigner) {
    throw new Error(
      "Transaction security check failed: the token mint signature is missing."
    );
  }
}

function wait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function monitorTransaction(connection, signature) {
  const startedAt = Date.now();
  const timeoutMs = 60000;

  while (Date.now() - startedAt < timeoutMs) {
    const result = await connection.getSignatureStatuses(
      [signature],
      {
        searchTransactionHistory: true,
      }
    );

    const status = result?.value?.[0];

    if (status?.err) {
      throw new Error(
        `Token creation transaction failed: ${JSON.stringify(status.err)}`
      );
    }

    if (
      status?.confirmationStatus === "confirmed" ||
      status?.confirmationStatus === "finalized"
    ) {
      return {
        confirmed: true,
        confirmationStatus: status.confirmationStatus,
      };
    }

    await wait(2000);
  }

  return {
    confirmed: false,
    confirmationStatus: "pending",
  };
}

export async function createToken({
  wallet,
  connection,
  name,
  symbol,
  description,
  image,
  website = "",
  twitter = "",
  telegram = "",
  initialBuySol,
  slippage = 10,
  priorityFee = 0.001,
}) {
  if (!wallet?.publicKey || !wallet?.sendTransaction) {
    throw new Error("Connect your Solana wallet first.");
  }

  if (!connection) {
    throw new Error("Solana connection is unavailable.");
  }

  validateImage(image);

  const details = validateTokenDetails({
    name,
    symbol,
    description,
    initialBuySol,
    slippage,
    priorityFee,
  });

  const cleanWebsite = validateUrl(website, "Website");
  const cleanTwitter = validateUrl(twitter, "Twitter");
  const cleanTelegram = validateUrl(telegram, "Telegram");

  // Generate the mint keypair locally.
  // Its private key is never sent to the backend.
  const mintKeypair = Keypair.generate();
  const mintAddress = mintKeypair.publicKey.toBase58();

  // Step 1: Upload image and metadata to IPFS.
  const metadata = await uploadTokenMetadata({
    image,
    name: details.name,
    symbol: details.symbol,
    description: details.description,
    website: cleanWebsite,
    twitter: cleanTwitter,
    telegram: cleanTelegram,
  });

  // Step 2: Build the unsigned creation transaction.
  const tokenMetadata = {
    name: details.name,
    symbol: details.symbol,
    uri: metadata.metadataUri,
  };

  const encodedTransaction = await buildCreationTransaction({
    publicKey: wallet.publicKey.toBase58(),
    mint: mintAddress,
    tokenMetadata,
    initialBuySol: details.initialBuySol,
    slippage: details.slippage,
    priorityFee: details.priorityFee,
  });

  // Step 3: Decode and verify the transaction before signing.
  const transaction = decodeTransaction(encodedTransaction);

  validateTransactionSigners(
    transaction,
    wallet.publicKey,
    mintKeypair.publicKey
  );

  // Step 4: Sign the mint account locally.
  transaction.sign([mintKeypair]);

  // Step 5: Ask the connected wallet to sign and submit.
  // The wallet displays the transaction for user approval.
  const signature = await wallet.sendTransaction(
    transaction,
    connection,
    {
      preflightCommitment: "confirmed",
      maxRetries: 3,
    }
  );

  if (!signature) {
    throw new Error("The wallet did not return a transaction signature.");
  }

  const explorerUrl =
    `https://solscan.io/tx/${signature}`;

  // Step 6: Monitor confirmation without resubmitting.
  let confirmation;

  try {
    confirmation = await monitorTransaction(
      connection,
      signature
    );
  } catch (error) {
    error.signature = signature;
    error.mint = mintAddress;
    error.explorerUrl = explorerUrl;
    throw error;
  }

  return {
    mint: mintAddress,
    signature,
    explorerUrl,
    confirmed: confirmation.confirmed,
    confirmationStatus: confirmation.confirmationStatus,
    metadataUri: metadata.metadataUri,
    imageUri: metadata.imageUri,
    message: confirmation.confirmed
      ? "Your token was created successfully."
      : "Transaction submitted. Confirmation is still pending.",
  };
}

