
import React, { useEffect, useMemo, useState } from "react";
import {
  useWallet,
  useConnection,
} from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import {
  Keypair,
  VersionedTransaction,
  PublicKey,
  SystemProgram,
  TransactionMessage,
} from "@solana/web3.js";

import {
  Search, Plus, TrendingUp, Clock3, Flame, Menu, X,
  ArrowUpRight, ArrowDownRight, Rocket, Wallet, ImagePlus,
  ShieldCheck, RefreshCw, AlertCircle,
  LoaderCircle, BarChart3,
} from "lucide-react";

import useMarketData from "./hooks/useMarketData";
import TokenPage from "./components/TokenPage";

const NAV_ITEMS = [
  { id: "trending", label: "Trending", icon: Flame },
  { id: "new", label: "New tokens", icon: Clock3 },
  { id: "graduating", label: "Graduating", icon: Rocket },
  { id: "create", label: "Create token", icon: Plus },
  { id: "portfolio", label: "Portfolio", icon: Wallet },
];

const API_BASE_URL = "https://solana-launchpad.sayedyousif86.workers.dev";
const INITIAL_BUY_SOL = 0.001;
const PRIORITY_FEE_SOL = 0.0005;

const PLATFORM_TREASURY =
  "FrJz8aMQtC3NhVXghz7tsbbauTiM2ocWLb7PiwwCHhLn";

const PLATFORM_CREATION_FEE_USD = 1;

function shortenAddress(address) {
  if (!address) return "Not available";
  return `${address.slice(0, 6)}...${address.slice(-6)}`;
}

function hasNumericValue(value) {
  return value !== null && value !== undefined &&
    value !== "" && Number.isFinite(Number(value));
}

function getNumericValue(...values) {
  for (const value of values) {
    if (value === null || value === undefined || value === "") continue;

    if (typeof value === "object") {
      const nested = value.h24 ?? value.H24 ?? value.usd ??
        value.value ?? value.amount;

      if (nested !== undefined && nested !== null) {
        const number = Number(nested);
        if (Number.isFinite(number)) return number;
      }

      continue;
    }

    const number = Number(value);
    if (Number.isFinite(number)) return number;
  }

  return null;
}

function formatUSD(value) {
  if (!hasNumericValue(value)) return "—";

  const number = Number(value);

  if (number === 0) return "$0";

  if (number < 0.000001) {
    return `$${number.toFixed(10).replace(/0+$/, "").replace(/\.$/, "")}`;
  }

  if (number < 0.01) {
    return `$${number.toFixed(8).replace(/0+$/, "").replace(/\.$/, "")}`;
  }

  if (number < 1) {
    return `$${number.toFixed(6).replace(/0+$/, "").replace(/\.$/, "")}`;
  }

  return number.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  });
}

function formatCompactUSD(value) {
  if (!hasNumericValue(value)) return "—";

  const number = Number(value);

  if (number >= 1_000_000_000) {
    return `$${(number / 1_000_000_000).toFixed(2)}B`;
  }

  if (number >= 1_000_000) {
    return `$${(number / 1_000_000).toFixed(2)}M`;
  }

  if (number >= 1_000) {
    return `$${(number / 1_000).toFixed(2)}K`;
  }

  return formatUSD(number);
}

function formatChange(value) {
  if (!hasNumericValue(value)) return "—";

  const number = Number(value);

  return `${number > 0 ? "+" : ""}${number.toFixed(2)}%`;
}

function formatTokenAmount(value) {
  const number = Number(value);

  if (!Number.isFinite(number)) return "—";
  if (number === 0) return "0";

  if (number >= 1_000_000_000) {
    return `${(number / 1_000_000_000).toFixed(3).replace(/\.?0+$/, "")}B`;
  }

  if (number >= 1_000_000) {
    return `${(number / 1_000_000).toFixed(3).replace(/\.?0+$/, "")}M`;
  }

  if (number >= 1_000) {
    return `${(number / 1_000).toFixed(3).replace(/\.?0+$/, "")}K`;
  }

  return number.toLocaleString("en-US", {
    maximumFractionDigits: 6,
  });
}

async function readCreatorAllocation(connection, mintPublicKey, ownerPublicKey) {
  const [supplyResponse, accountsResponse] = await Promise.all([
    connection.getTokenSupply(mintPublicKey, "confirmed"),
    connection.getParsedTokenAccountsByOwner(
      ownerPublicKey,
      { mint: mintPublicKey },
      "confirmed"
    ),
  ]);

  const supplyAmount = BigInt(supplyResponse.value.amount);
  const decimals = supplyResponse.value.decimals;

  let creatorAmount = 0n;

  for (const account of accountsResponse.value) {
    const amount = account.account.data.parsed.info.tokenAmount.amount;
    creatorAmount += BigInt(amount);
  }

  const divisor = 10 ** decimals;
  const totalSupply = Number(supplyAmount) / divisor;
  const creatorTokens = Number(creatorAmount) / divisor;

  const ownershipPercentage = supplyAmount > 0n
    ? Number((creatorAmount * 1_000_000n) / supplyAmount) / 10_000
    : 0;

  return {
    totalSupply,
    creatorTokens,
    ownershipPercentage,
    decimals,
  };
}

/*
 * Adds the creation fee to the same transaction as token creation.
 * The fee quote comes from the Worker and must contain a valid
 * positive lamport amount.
 */
async function addCreationFeeToTransaction({
  transaction,
  connection,
  walletPublicKey,
  mintPublicKey,
  creationFee,
}) {
  if (!creationFee || typeof creationFee !== "object") {
    throw new Error(
      "The Worker did not return a valid token creation fee quote. No transaction was submitted."
    );
  }

  const treasury = new PublicKey(PLATFORM_TREASURY);

  if (
    creationFee.treasury &&
    creationFee.treasury !== PLATFORM_TREASURY
  ) {
    throw new Error(
      "The creation fee treasury does not match the configured PumpingHub treasury."
    );
  }

  const feeValue =
    creationFee.amountLamports ??
    creationFee.lamports ??
    creationFee.feeLamports;

  const feeLamports = Number(feeValue);

  if (
    !Number.isSafeInteger(feeLamports) ||
    feeLamports <= 0
  ) {
    throw new Error(
      "The Worker returned an invalid creation fee amount. No transaction was submitted."
    );
  }

  if (
    creationFee.amountUsd !== undefined &&
    Math.abs(Number(creationFee.amountUsd) - PLATFORM_CREATION_FEE_USD) > 0.001
  ) {
    throw new Error(
      "The creation fee quote is not the configured $1 USD-equivalent fee."
    );
  }

  const originalRequiredSigners =
    transaction.message.staticAccountKeys.slice(
      0,
      transaction.message.header.numRequiredSignatures
    );

  const unexpectedSigner = originalRequiredSigners.find(
    (key) =>
      !key.equals(walletPublicKey) &&
      !key.equals(mintPublicKey)
  );

  if (unexpectedSigner) {
    throw new Error(
      "The launch transaction requires an unexpected signer. It was not modified or submitted."
    );
  }

  const lookupTables = [];

  for (const lookup of transaction.message.addressTableLookups || []) {
    const response = await connection.getAddressLookupTable(
      lookup.accountKey,
      { commitment: "confirmed" }
    );

    if (!response.value) {
      throw new Error(
        "Could not resolve a transaction address lookup table. Please try again."
      );
    }

    lookupTables.push(response.value);
  }

  const message = TransactionMessage.decompile(
    transaction.message,
    {
      addressLookupTableAccounts: lookupTables,
    }
  );

  message.instructions.push(
    SystemProgram.transfer({
      fromPubkey: walletPublicKey,
      toPubkey: treasury,
      lamports: feeLamports,
    })
  );

  const updatedMessage = message.compileToV0Message(lookupTables);
  const updatedTransaction = new VersionedTransaction(updatedMessage);

  const updatedRequiredSigners =
    updatedTransaction.message.staticAccountKeys.slice(
      0,
      updatedTransaction.message.header.numRequiredSignatures
    );

  const walletIsRequired = updatedRequiredSigners.some(
    (key) => key.equals(walletPublicKey)
  );

  const mintIsRequired = updatedRequiredSigners.some(
    (key) => key.equals(mintPublicKey)
  );

  if (!walletIsRequired || !mintIsRequired) {
    throw new Error(
      "Updated launch transaction signer verification failed. Nothing was submitted."
    );
  }

  return {
    transaction: updatedTransaction,
    feeLamports,
    feeSol: feeLamports / 1_000_000_000,
  };
}

function normalizeToken(token, status = "Market data") {
  if (!token) return null;

  const address = token.mint || token.address || token.tokenAddress ||
    token.baseToken?.address || "";

  const name = token.name || token.baseToken?.name || "Unknown token";
  const symbol = token.symbol || token.baseToken?.symbol || "TOKEN";

  const price = getNumericValue(
    token.price,
    token.priceUsd,
    token.priceUsdValue
  );

  const marketCap = getNumericValue(
    token.marketCap,
    token.fdv,
    token.fullyDilutedValuation
  );

  const volume = getNumericValue(
    token.volume,
    token.volume24h,
    token.volume?.h24,
    token.volume?.H24
  );

  const change = getNumericValue(
    token.priceChange24h,
    token.change,
    token.priceChange?.h24,
    token.priceChange?.H24
  );

  const image = token.image || token.imageUrl || token.icon ||
    token.info?.imageUrl || token.baseToken?.image ||
    token.baseToken?.info?.imageUrl || "";

  const liquidity = getNumericValue(
    token.liquidity,
    token.liquidityUsd,
    token.liquidity?.usd
  );

  return {
    ...token,
    address,
    mint: address,
    name,
    symbol,
    image,
    price,
    marketCap,
    volume,
    change,
    priceChange24h: change,
    liquidity,
    url: token.url || token.dexUrl || "",
    status,
    description: token.description ||
      "Live market information from available market data.",
  };
}

function hasTokenImage(token) {
  return typeof token?.image === "string" &&
    token.image.trim().length > 0;
}

function Logo() {
  return (
    <div className="brand">
      <div className="brand-mark">
        <img src="/pumpinghub-logo.png" alt="PumpingHub" />
      </div>
      <span>PumpingHub</span>
    </div>
  );
}

function SectionTitle({ eyebrow, title, description }) {
  return (
    <div className="section-heading">
      {eyebrow && <div className="eyebrow">{eyebrow}</div>}
      <h1>{title}</h1>
      {description && <p>{description}</p>}
    </div>
  );
}

function TokenAvatar({ token, size = 48 }) {
  const [imageFailed, setImageFailed] = useState(false);
  const image = token?.image;

  useEffect(() => setImageFailed(false), [image]);

  const initial = (token?.symbol || token?.name || "?")
    .trim()
    .slice(0, 1)
    .toUpperCase();

  return (
    <div
      className="token-avatar"
      style={{
        width: size,
        height: size,
        minWidth: size,
        minHeight: size,
        position: "relative",
        overflow: "hidden",
        display: "grid",
        placeItems: "center",
        flexShrink: 0,
        borderRadius: "50%",
        background: "linear-gradient(145deg, #263b35, #111a19)",
        color: "#a7f3d0",
        fontWeight: 800,
      }}
    >
      {image && !imageFailed ? (
        <img
          key={image}
          src={image}
          alt={`${token?.name || "Token"} logo`}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setImageFailed(true)}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            display: "block",
          }}
        />
      ) : (
        <span style={{ fontSize: size * 0.42 }}>{initial}</span>
      )}
    </div>
  );
}

function TokenCard({ token, onSelect }) {
  const hasChange = hasNumericValue(token.change);
  const positive = hasChange && Number(token.change) >= 0;

  const hasGraduationProgress =
    token.graduationProgress !== undefined &&
    Number.isFinite(Number(token.graduationProgress));

  const graduationProgress = hasGraduationProgress
    ? Math.min(100, Math.max(0, Number(token.graduationProgress)))
    : 0;

  return (
    <button
      className="token-card"
      onClick={() => onSelect(token)}
      type="button"
    >
      <div className="token-card-top">
        <TokenAvatar token={token} />

        <div className="token-identity">
          <strong>{token.name}</strong>
          <span>${token.symbol}</span>
        </div>

        {hasChange && (
          <span className={`change ${positive ? "positive" : "negative"}`}>
            {positive
              ? <ArrowUpRight size={14} />
              : <ArrowDownRight size={14} />}
            {formatChange(token.change)}
          </span>
        )}
      </div>

      <p className="token-description">{token.description}</p>

      {hasGraduationProgress && (
        <div className="token-card-graduation">
          <div className="token-card-graduation-header">
            <span>
              {token.graduated
                ? "Graduated"
                : "Bonding curve progress"}
            </span>
            <strong>{graduationProgress.toFixed(1)}%</strong>
          </div>

          <div
            className="token-card-graduation-track"
            role="progressbar"
            aria-label="Bonding curve progress"
            aria-valuenow={graduationProgress}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="token-card-graduation-fill"
              style={{ width: `${graduationProgress}%` }}
            />
          </div>
        </div>
      )}

      <div className="token-card-stats">
        <div>
          <span>Market cap</span>
          <strong>{formatCompactUSD(token.marketCap)}</strong>
        </div>
        <div>
          <span>24h volume</span>
          <strong>{formatCompactUSD(token.volume)}</strong>
        </div>
        <div>
          <span>Liquidity</span>
          <strong>{formatCompactUSD(token.liquidity)}</strong>
        </div>
      </div>

      <div className="token-card-footer">
        <span className="token-status">{token.status}</span>
        <span className="view-token">
          View token <ArrowUpRight size={14} />
        </span>
      </div>
    </button>
  );
}

function TokenTable({ tokens, onSelect }) {
  return (
    <div className="table-wrapper">
      <table className="token-table">
        <thead>
          <tr>
            <th>Token</th>
            <th>Price</th>
            <th>Market cap</th>
            <th>Volume</th>
            <th>24h</th>
            <th>Liquidity</th>
          </tr>
        </thead>

        <tbody>
          {tokens.map((token, index) => {
            const hasChange = hasNumericValue(token.change);
            const positive = hasChange && Number(token.change) >= 0;

            return (
              <tr
                key={token.address || `${token.symbol}-${index}`}
                onClick={() => onSelect(token)}
              >
                <td>
                  <div className="table-token">
                    <TokenAvatar token={token} size={36} />
                    <div>
                      <strong>{token.name}</strong>
                      <span>${token.symbol}</span>
                    </div>
                  </div>
                </td>

                <td>{formatUSD(token.price)}</td>
                <td>{formatCompactUSD(token.marketCap)}</td>
                <td>{formatCompactUSD(token.volume)}</td>

                <td className={
                  hasChange ? positive ? "positive" : "negative" : ""
                }>
                  {formatChange(token.change)}
                </td>

                <td>{formatCompactUSD(token.liquidity)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function LoadingState({ message = "Loading market data..." }) {
  return (
    <div className="empty-state">
      <LoaderCircle size={34} className="loading-icon" />
      <h3>{message}</h3>
      <p>Please wait while the market data loads.</p>
    </div>
  );
}

function ErrorState({ message, onRetry }) {
  return (
    <div className="empty-state">
      <AlertCircle size={34} />
      <h3>Market data unavailable</h3>
      <p>{message}</p>

      <button
        className="secondary-button"
        onClick={onRetry}
        type="button"
      >
        <RefreshCw size={16} /> Try again
      </button>
    </div>
  );
}

async function readApiResponse(response, fallbackMessage) {
  const text = await response.text();
  let data;

  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(
      `${fallbackMessage} The server returned an invalid response.`
    );
  }

  if (!response.ok || data.success === false) {
    throw new Error(
      data.error || data.message || fallbackMessage
    );
  }

  return data;
}

function CreateToken() {
  const { publicKey, connected, sendTransaction } = useWallet();
  const { connection } = useConnection();

  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState("");
  const [description, setDescription] = useState("");
  const [website, setWebsite] = useState("");
  const [twitter, setTwitter] = useState("");
  const [telegram, setTelegram] = useState("");
  const [image, setImage] = useState(null);

  const [message, setMessage] = useState("");
  const [launching, setLaunching] = useState(false);
  const [uploadedData, setUploadedData] = useState(null);
  const [launchResult, setLaunchResult] = useState(null);
  const [allocation, setAllocation] = useState(null);
  const [allocationLoading, setAllocationLoading] = useState(false);

  function resetResult() {
    setUploadedData(null);
    setLaunchResult(null);
    setAllocation(null);
    setMessage("");
  }

  function handleImage(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    const allowedTypes = [
      "image/png",
      "image/jpeg",
      "image/webp",
    ];

    if (!allowedTypes.includes(file.type)) {
      setMessage("Only PNG, JPG and WEBP images are supported.");
      setImage(null);
      setUploadedData(null);
      setLaunchResult(null);
      setAllocation(null);
      event.target.value = "";
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setMessage("The image must be smaller than 5 MB.");
      setImage(null);
      setUploadedData(null);
      setLaunchResult(null);
      setAllocation(null);
      event.target.value = "";
      return;
    }

    setImage(file);
    resetResult();
  }

  async function handleSubmit(event) {
    event.preventDefault();

    if (launching) return;

    if (!connected || !publicKey) {
      setMessage("Connect your Solana wallet first.");
      return;
    }

    if (!name.trim() || !symbol.trim()) {
      setMessage("Enter a token name and symbol.");
      return;
    }

    const cleanSymbol = symbol.trim().toUpperCase();

    if (!/^[A-Z0-9]{1,10}$/.test(cleanSymbol)) {
      setMessage("Symbol must contain 1–10 letters or numbers.");
      return;
    }

    if (!image) {
      setMessage("Choose a token image.");
      return;
    }

    if (description.trim().length > 500) {
      setMessage("Description cannot exceed 500 characters.");
      return;
    }

    setLaunching(true);
    setMessage("Uploading token image and metadata...");
    setUploadedData(null);
    setLaunchResult(null);
    setAllocation(null);

    let mintKeypair = null;

    try {
      const formData = new FormData();

      formData.append("name", name.trim());
      formData.append("symbol", cleanSymbol);
      formData.append("description", description.trim());
      formData.append("website", website.trim());
      formData.append("twitter", twitter.trim());
      formData.append("telegram", telegram.trim());
      formData.append("image", image);

      const uploadResponse = await fetch(
        `${API_BASE_URL}/api/token/metadata`,
        {
          method: "POST",
          body: formData,
        }
      );

      const uploadResult = await readApiResponse(
        uploadResponse,
        "Token metadata upload failed."
      );

      if (!uploadResult.uri || !uploadResult.imageUrl) {
        throw new Error(
          "R2 did not return the image and metadata URLs."
        );
      }

      setUploadedData(uploadResult);
      setMessage("Preparing Solana token creation transaction...");

      mintKeypair = Keypair.generate();

      const buildResponse = await fetch(
        `${API_BASE_URL}/api/token/build`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            publicKey: publicKey.toBase58(),
            mint: mintKeypair.publicKey.toBase58(),
            name: name.trim(),
            symbol: cleanSymbol,
            uri: uploadResult.uri,
            amount: INITIAL_BUY_SOL,
            denominatedInSol: "true",
            slippage: 10,
            priorityFee: PRIORITY_FEE_SOL,
            pool: "pump",
          }),
        }
      );

      const buildResult = await readApiResponse(
        buildResponse,
        "Could not build the token launch transaction."
      );

      if (!buildResult.transaction) {
        throw new Error(
          "The Worker did not return a launch transaction."
        );
      }

      let binaryTransaction;

      try {
        const binary = atob(buildResult.transaction);

        binaryTransaction = Uint8Array.from(
          binary,
          (character) => character.charCodeAt(0)
        );
      } catch {
        throw new Error(
          "The launch provider returned invalid transaction data."
        );
      }

      const originalTransaction = VersionedTransaction.deserialize(
        binaryTransaction
      );

      const feeResult = await addCreationFeeToTransaction({
        transaction: originalTransaction,
        connection,
        walletPublicKey: publicKey,
        mintPublicKey: mintKeypair.publicKey,
        creationFee: buildResult.creationFee,
      });

      const transaction = feeResult.transaction;

      // Sign the modified transaction with the newly generated mint keypair.
      // The connected Solana wallet signs it through sendTransaction.
      transaction.sign([mintKeypair]);

      setMessage(
        `Review in your wallet: $${PLATFORM_CREATION_FEE_USD.toFixed(2)} USD-equivalent PumpingHub creation fee (${feeResult.feeSol.toFixed(9)} SOL), plus the initial buy, priority fee and network costs.`
      );

      const signature = await sendTransaction(
        transaction,
        connection,
        {
          preflightCommitment: "confirmed",
          skipPreflight: false,
          maxRetries: 3,
        }
      );

      setMessage(
        "Transaction submitted. Waiting for Solana confirmation..."
      );

      const confirmation = await connection.confirmTransaction(
        signature,
        "confirmed"
      );

      if (confirmation.value?.err) {
        throw new Error(
          `Solana reported a transaction failure: ${JSON.stringify(
            confirmation.value.err
          )}. Check the transaction on Solscan.`
        );
      }

      const mintAddress = mintKeypair.publicKey.toBase58();

      setLaunchResult({
        mint: mintAddress,
        signature,
        solscan: `https://solscan.io/token/${mintAddress}`,
        transactionUrl: `https://solscan.io/tx/${signature}`,
        creationFeeSol: feeResult.feeSol,
      });

      setMessage(
        "Token successfully created on Solana mainnet. The creation fee was included in the confirmed transaction."
      );

      setAllocationLoading(true);

      try {
        const allocationData = await readCreatorAllocation(
          connection,
          mintKeypair.publicKey,
          publicKey
        );

        setAllocation(allocationData);
      } catch (allocationError) {
        console.error(
          "Could not read creator allocation:",
          allocationError
        );

        setAllocation({
          error: "Allocation data is not available yet. Refresh the page or check the token on-chain.",
        });
      } finally {
        setAllocationLoading(false);
      }
    } catch (error) {
      const errorMessage =
        error?.message || "Token launch failed.";

      if (
        errorMessage.toLowerCase().includes("user rejected") ||
        errorMessage.toLowerCase().includes("rejected the request")
      ) {
        setMessage(
          "Wallet approval was cancelled. No launch was submitted."
        );
      } else {
        setMessage(errorMessage);
      }
    } finally {
      if (mintKeypair) {
        mintKeypair.secretKey.fill(0);
        mintKeypair = null;
      }

      setLaunching(false);
    }
  }

  return (
    <div className="create-layout">
      <div className="create-form-panel">
        <SectionTitle
          eyebrow="Launch a project"
          title="Create a token"
          description="Upload your token identity and launch it on Solana."
        />

        <div className="storage-warning">
          <ShieldCheck size={19} />
          <div>
            <strong>Token hosting configured</strong>
            <p>
              Token images and metadata are stored in Cloudflare R2
              and served through HTTPS.
            </p>
          </div>
        </div>

        <form className="create-form" onSubmit={handleSubmit}>
          <label>
            Token name
            <input
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                resetResult();
              }}
              placeholder="Example: Moon Mission"
              maxLength={32}
              required
            />
          </label>

          <label>
            Token symbol
            <input
              value={symbol}
              onChange={(event) => {
                setSymbol(
                  event.target.value
                    .toUpperCase()
                    .replace(/[^A-Z0-9]/g, "")
                );
                resetResult();
              }}
              placeholder="MOON"
              maxLength={10}
              required
            />
          </label>

          <label>
            Description
            <textarea
              value={description}
              onChange={(event) => {
                setDescription(event.target.value);
                resetResult();
              }}
              placeholder="Describe your project..."
              rows={4}
              maxLength={500}
            />
          </label>

          <label>
            Token image
            <div className="upload-box">
              <ImagePlus size={24} />
              <span>
                {image ? image.name : "Choose an image"}
              </span>
              <small>PNG, JPG or WEBP — maximum 5 MB</small>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleImage}
              />
            </div>
          </label>

          <div className="form-divider" />
          <div className="form-subheading">Social links</div>

          <label>
            Website
            <input
              value={website}
              onChange={(event) => {
                setWebsite(event.target.value);
                resetResult();
              }}
              placeholder="https://yourwebsite.com"
            />
          </label>

          <label>
            X / Twitter
            <input
              value={twitter}
              onChange={(event) => {
                setTwitter(event.target.value);
                resetResult();
              }}
              placeholder="https://x.com/yourproject"
            />
          </label>

          <label>
            Telegram
            <input
              value={telegram}
              onChange={(event) => {
                setTelegram(event.target.value);
                resetResult();
              }}
              placeholder="https://t.me/yourproject"
            />
          </label>

          <div className="storage-warning creation-fee-notice">
            <ShieldCheck size={19} />
            <div>
              <strong>PumpingHub creation fee: $1 USD-equivalent</strong>
              <p>
                The fee is converted to SOL using the current Worker quote
                and transferred to the PumpingHub treasury in the same
                transaction as token creation. Initial buy, priority and
                Solana network costs are additional.
              </p>
            </div>
          </div>

          {message && (
            <div className="create-message" role="status">
              {launchResult
                ? <ShieldCheck size={17} />
                : <AlertCircle size={17} />}
              <span>{message}</span>
            </div>
          )}

          <button
            className="primary-button full-button"
            type="submit"
            disabled={launching || !connected}
          >
            {launching ? (
              <>
                <LoaderCircle
                  size={17}
                  className="loading-icon"
                />
                Launching token...
              </>
            ) : (
              <>
                <Rocket size={17} />
                Create token on Solana
              </>
            )}
          </button>

          {!connected && (
            <p className="form-note">
              Connect your Solana wallet before launching.
            </p>
          )}

          <p className="form-note">
            Initial buy: {INITIAL_BUY_SOL} SOL.
            Priority fee: {PRIORITY_FEE_SOL} SOL.
            Creation fee: $1 USD-equivalent in SOL.
            Network fees and any additional on-chain costs are extra.
            Review the transaction and total cost in your wallet before approving.
          </p>

          {uploadedData && (
            <div className="storage-warning">
              <ShieldCheck size={19} />
              <div>
                <strong>Metadata uploaded to R2</strong>
                <p>
                  <a
                    href={uploadedData.imageUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Open token image
                  </a>
                </p>
                <p>
                  <a
                    href={uploadedData.uri}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Open token metadata
                  </a>
                </p>
              </div>
            </div>
          )}

          {launchResult && (
            <>
              <div className="storage-warning">
                <ShieldCheck size={19} />
                <div>
                  <strong>Token created successfully</strong>
                  <p>Token address:</p>
                  <code>{launchResult.mint}</code>
                  <p>
                    <a
                      href={launchResult.solscan}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      View token on Solscan
                    </a>
                  </p>
                  <p>
                    <a
                      href={launchResult.transactionUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      View launch transaction
                    </a>
                  </p>
                  <p>
                    PumpingHub creation fee:
                    {" "}
                    {launchResult.creationFeeSol.toFixed(9)} SOL
                  </p>
                </div>
              </div>

              <div className="allocation-panel">
                <div className="form-subheading">
                  Your token allocation
                </div>

                {allocationLoading ? (
                  <div className="allocation-loading">
                    <LoaderCircle
                      size={18}
                      className="loading-icon"
                    />
                    Reading your on-chain token allocation...
                  </div>
                ) : allocation?.error ? (
                  <p className="form-note">{allocation.error}</p>
                ) : allocation ? (
                  <div className="allocation-grid">
                    <div className="allocation-stat">
                      <span>Total token supply</span>
                      <strong>
                        {formatTokenAmount(allocation.totalSupply)}
                      </strong>
                    </div>

                    <div className="allocation-stat">
                      <span>Your wallet tokens</span>
                      <strong>
                        {formatTokenAmount(allocation.creatorTokens)}
                      </strong>
                    </div>

                    <div className="allocation-stat">
                      <span>Your ownership</span>
                      <strong>
                        {allocation.ownershipPercentage.toFixed(4)}%
                      </strong>
                    </div>

                    <div className="allocation-stat">
                      <span>Initial buy</span>
                      <strong>{INITIAL_BUY_SOL} SOL</strong>
                    </div>
                  </div>
                ) : null}

                <p className="form-note">
                  Your wallet allocation is calculated from the token
                  balance currently held by your connected wallet.
                  It can change if you buy, sell or transfer tokens.
                </p>
              </div>
            </>
          )}
        </form>
      </div>

      <div className="launch-info-panel">
        <div className="launch-info-icon">
          <Rocket size={28} />
        </div>

        <h2>Your project starts here.</h2>

        <p>
          Prepare your token identity, upload its metadata and
          approve the launch transaction through your connected wallet.
        </p>

        <div className="launch-step">
          <span>01</span>
          <div>
            <strong>Token details</strong>
            <p>Name, symbol and description.</p>
          </div>
        </div>

        <div className="launch-step">
          <span>02</span>
          <div>
            <strong>Project identity</strong>
            <p>Image and social links stored in R2.</p>
          </div>
        </div>

        <div className="launch-step">
          <span>03</span>
          <div>
            <strong>Launch on Solana</strong>
            <p>Mint keypair and wallet transaction approval.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const { publicKey, connected } = useWallet();

  const {
    tokens: searchResults,
    latestProfiles,
    latestBoosted,
    topBoosted,
    graduatingTokens: verifiedGraduatingTokens,
    graduationLoading,
    loading,
    searching,
    error,
    search: searchMarket,
    clearSearch,
    refresh,
  } = useMarketData();

  const [activePage, setActivePage] = useState("trending");
  const [selectedToken, setSelectedToken] = useState(null);
  const [search, setSearch] = useState("");
  const [mobileMenu, setMobileMenu] = useState(false);

  useEffect(() => {
    const query = search.trim();

    if (!query) {
      clearSearch();
      return;
    }

    const timer = setTimeout(
      () => searchMarket(query),
      450
    );

    return () => clearTimeout(timer);
  }, [search, searchMarket, clearSearch]);

  const trendingTokens = useMemo(
    () => (topBoosted || [])
      .map((token) => normalizeToken(token, "Top boosted"))
      .filter((token) => token?.address && hasTokenImage(token)),
    [topBoosted]
  );

  const newTokens = useMemo(
    () => (latestBoosted || [])
      .map((token) => normalizeToken(token, "Latest boosted"))
      .filter((token) => token?.address && hasTokenImage(token)),
    [latestBoosted]
  );

  const profileTokens = useMemo(
    () => (latestProfiles || [])
      .map((token) => normalizeToken(token, "Latest profile"))
      .filter((token) => token?.address),
    [latestProfiles]
  );

  const searchedTokens = useMemo(
    () => (searchResults || [])
      .map((token) => normalizeToken(token, "Search result"))
      .filter((token) => token?.address && hasTokenImage(token)),
    [searchResults]
  );

  const graduatingDisplayTokens = useMemo(
    () =>
      (verifiedGraduatingTokens || [])
        .map((token) =>
          normalizeToken(
            token,
            token.graduated
              ? "Graduated"
              : `Approaching graduation · ${Number(
                  token.graduationProgress
                ).toFixed(1)}%`
          )
        )
        .filter((token) => token?.address && hasTokenImage(token)),
    [verifiedGraduatingTokens]
  );

  const currentTokens = useMemo(() => {
    if (search.trim()) return searchedTokens;
    if (activePage === "new") return newTokens;
    if (activePage === "graduating") return graduatingDisplayTokens;
    return trendingTokens;
  }, [
    search,
    searchedTokens,
    activePage,
    newTokens,
    trendingTokens,
    graduatingDisplayTokens,
  ]);

  function navigate(page) {
    setActivePage(page);
    setSelectedToken(null);
    setMobileMenu(false);
  }

  function openToken(token) {
    if (!token?.mint && !token?.address) return;

    setSelectedToken(token);
    setMobileMenu(false);
  }

  function renderDiscoveryPage() {
    if (selectedToken) {
      return (
        <TokenPage
          token={selectedToken}
          onBack={() => setSelectedToken(null)}
        />
      );
    }

    if (activePage === "create") {
      return <CreateToken />;
    }

    if (activePage === "portfolio") {
      return (
        <div className="page-content">
          <SectionTitle
            eyebrow="Your wallet"
            title="Portfolio"
            description="Your token holdings and wallet activity will appear here."
          />

          {!connected ? (
            <div className="empty-state">
              <Wallet size={36} />
              <h3>Connect your wallet</h3>
              <p>
                Connect a Solana wallet to view your portfolio.
              </p>
            </div>
          ) : (
            <div className="empty-state">
              <ShieldCheck size={36} />
              <h3>Wallet connected</h3>
              <p>{shortenAddress(publicKey?.toBase58())}</p>
              <p>Portfolio balances are not connected yet.</p>
            </div>
          )}
        </div>
      );
    }

    const isSearching = Boolean(search.trim());

    const heading = isSearching
      ? {
          eyebrow: "Market search",
          title: "Search results",
          description: `Results for "${search.trim()}".`,
        }
      : activePage === "new"
        ? {
            eyebrow: "Recently boosted",
            title: "Latest tokens",
            description: "Explore recently boosted token profiles.",
          }
        : activePage === "graduating"
          ? {
              eyebrow: "Verified on-chain progress",
              title: "Graduating tokens",
              description:
                "Pump.fun tokens with verified bonding curves approaching completion or already graduated.",
            }
          : null;

    const displayTokens = isSearching
      ? searchedTokens
      : currentTokens;

    const isInitialLoading = (
      activePage === "graduating"
        ? graduationLoading
        : loading
    ) && !isSearching && displayTokens.length === 0;

    return (
      <div className="page-content">
        {heading && <SectionTitle {...heading} />}

        {!isSearching && (
          <div className="discovery-tabs">
            {[
              { id: "trending", label: "Trending", icon: Flame },
              { id: "new", label: "Latest", icon: Clock3 },
              { id: "graduating", label: "Graduating", icon: TrendingUp },
            ].map((item) => {
              const Icon = item.icon;

              return (
                <button
                  key={item.id}
                  className={
                    activePage === item.id ? "active" : ""
                  }
                  onClick={() => navigate(item.id)}
                  type="button"
                >
                  <Icon size={16} />
                  {item.label}
                </button>
              );
            })}
          </div>
        )}

        {isSearching && searching && (
          <div className="market-status">
            <LoaderCircle size={15} />
            Searching tokens...
          </div>
        )}

        {!isSearching && (
          <div className="market-toolbar">
            <span>
              {displayTokens.length} results
              {activePage === "graduating"
                ? " with verified Pump.fun curves"
                : " with images"}
            </span>

            <button
              className="secondary-button market-refresh-button"
              onClick={refresh}
              type="button"
              disabled={loading || graduationLoading}
            >
              <RefreshCw size={15} />
              Refresh
            </button>
          </div>
        )}

        {isInitialLoading ? (
          <LoadingState
            message={
              activePage === "graduating"
                ? "Checking on-chain bonding curves..."
                : "Loading market data..."
            }
          />
        ) : error && displayTokens.length === 0 && !isSearching ? (
          <ErrorState
            message={error}
            onRetry={refresh}
          />
        ) : displayTokens.length > 0 ? (
          <>
            <div className="token-grid">
              {displayTokens.map((token, index) => (
                <TokenCard
                  key={
                    token.address ||
                    `${token.symbol}-${index}`
                  }
                  token={token}
                  onSelect={openToken}
                />
              ))}
            </div>

            <div className="all-tokens-heading">
              <div>
                <h2>All tokens</h2>
                <p>
                  {activePage === "graduating"
                    ? "Tokens with verified on-chain bonding curve progress"
                    : "Tokens with available logos and market data"}
                </p>
              </div>
              <span>{displayTokens.length} results</span>
            </div>

            <TokenTable
              tokens={displayTokens}
              onSelect={openToken}
            />
          </>
        ) : (
          <div className="empty-state">
            {isSearching
              ? <Search size={30} />
              : activePage === "graduating"
                ? <Rocket size={30} />
                : <BarChart3 size={30} />}

            <h3>
              {isSearching
                ? "No matching tokens with images"
                : activePage === "graduating"
                  ? graduationLoading
                    ? "Checking on-chain bonding curves..."
                    : "No verified graduating tokens found"
                  : "No tokens with images available"}
            </h3>

            <p>
              {isSearching
                ? "Try another token name, symbol or mint address."
                : activePage === "graduating"
                  ? "No verified Pump.fun curves currently meet the 70% graduation threshold. The tracker checks tokens from the latest and top-boosted feeds."
                  : "Tokens without available logo images are hidden from this list."}
            </p>
          </div>
        )}

        {!isSearching &&
          activePage === "trending" &&
          profileTokens.length > 0 && (
            <>
              <div className="all-tokens-heading">
                <div>
                  <h2>Latest token profiles</h2>
                  <p>
                    Recently updated token profile listings
                  </p>
                </div>
                <span>{profileTokens.length} results</span>
              </div>

              <div className="token-grid">
                {profileTokens.slice(0, 6).map((token, index) => (
                  <TokenCard
                    key={
                      token.address ||
                      `profile-${index}`
                    }
                    token={token}
                    onSelect={openToken}
                  />
                ))}
              </div>
            </>
          )}
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <button
          className="mobile-menu-button"
          onClick={() => setMobileMenu(!mobileMenu)}
          aria-label="Toggle menu"
          type="button"
        >
          {mobileMenu
            ? <X size={21} />
            : <Menu size={21} />}
        </button>

        <Logo />

        <div className="topbar-search">
          <Search size={17} />

          <input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setSelectedToken(null);
            }}
            placeholder="Search tokens..."
          />

          {search ? (
            <button
              type="button"
              onClick={() => setSearch("")}
              aria-label="Clear search"
            >
              <X size={15} />
            </button>
          ) : (
            <span>⌘ K</span>
          )}
        </div>

        <div className="topbar-actions">
          <WalletMultiButton
            className="wallet-button"
            labels={{
              "no-wallet": "CONNECT WALLET",
              "has-wallet": "WALLET CONNECTED",
              connecting: "CONNECTING...",
            }}
          />
        </div>
      </header>

      <div className="main-layout">
        <aside
          className={`sidebar ${
            mobileMenu ? "mobile-open" : ""
          }`}
        >
          <div className="sidebar-label">MENU</div>

          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;

            return (
              <button
                key={item.id}
                className={`nav-item ${
                  activePage === item.id ? "active" : ""
                }`}
                onClick={() => navigate(item.id)}
                type="button"
              >
                <Icon size={19} />
                <span>{item.label}</span>
              </button>
            );
          })}

          <div className="sidebar-divider" />

          <div className="sidebar-label">NETWORK</div>

          <div className="network-card">
            <div className="network-status">
              <span />
              Solana Mainnet
            </div>
            <small>Network selection</small>
          </div>

          <div className="sidebar-bottom">
            <div className="sidebar-bottom-icon">
              <ShieldCheck size={18} />
            </div>

            <div>
              <strong>Wallet-first</strong>
              <span>Your keys stay with you.</span>
            </div>
          </div>
        </aside>

        <main className="content">
          {renderDiscoveryPage()}

          <footer className="app-footer">
            <div className="footer-brand">
              <img
                src="/pumpinghub-logo.png"
                alt="PumpingHub"
                className="footer-logo"
              />
              <span>PumpingHub</span>
            </div>
            <span>Built on Solana</span>
            <span>Wallet-first access</span>
          </footer>
        </main>
      </div>
    </div>
  );
}
