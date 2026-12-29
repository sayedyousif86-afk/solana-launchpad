
import React, { useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import {
  Rocket,
  ImagePlus,
  LoaderCircle,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Copy,
  ShieldCheck,
} from "lucide-react";
import { createToken } from "../lib/tokenCreation";

export default function CreateToken() {
  const wallet = useWallet();
  const { connection } = useConnection();

  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState("");
  const [description, setDescription] = useState("");
  const [website, setWebsite] = useState("");
  const [twitter, setTwitter] = useState("");
  const [telegram, setTelegram] = useState("");
  const [image, setImage] = useState(null);

  const [initialBuySol, setInitialBuySol] = useState("");
  const [slippage, setSlippage] = useState("10");
  const [priorityFee, setPriorityFee] = useState("0.001");

  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  function handleImage(event) {
    const file = event.target.files?.[0];

    if (!file) return;

    const allowedTypes = [
      "image/png",
      "image/jpeg",
      "image/webp",
    ];

    if (!allowedTypes.includes(file.type)) {
      setError("Choose a PNG, JPG or WEBP image.");
      setImage(null);
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setError("Image size cannot exceed 5 MB.");
      setImage(null);
      return;
    }

    setError("");
    setImage(file);
  }

  async function handleSubmit(event) {
    event.preventDefault();

    if (creating) return;

    if (!wallet.connected || !wallet.publicKey) {
      setError("Connect your Solana wallet first.");
      return;
    }

    if (!image) {
      setError("Please select a token image.");
      return;
    }

    const buyAmount = Number(initialBuySol);

    if (!Number.isFinite(buyAmount) || buyAmount <= 0) {
      setError("Enter a valid initial buy amount in SOL.");
      return;
    }

    const confirmed = window.confirm(
      `You are about to launch ${name || "your token"} ($${symbol || "TOKEN"}).\n\n` +
      `Initial buy: ${buyAmount} SOL\n\n` +
      "This is a real mainnet transaction. You will spend the initial buy amount plus applicable network and trading fees. Your wallet will ask you to review and approve the transaction.\n\n" +
      "Continue?"
    );

    if (!confirmed) return;

    setCreating(true);
    setError("");
    setResult(null);

    try {
      const creation = await createToken({
        wallet,
        connection,
        name,
        symbol,
        description,
        image,
        website,
        twitter,
        telegram,
        initialBuySol: buyAmount,
        slippage: Number(slippage),
        priorityFee: Number(priorityFee),
      });

      setResult(creation);
    } catch (err) {
      setError(err?.message || "Token creation failed.");

      if (err?.signature) {
        setResult({
          mint: err.mint || "",
          signature: err.signature,
          explorerUrl:
            err.explorerUrl ||
            `https://solscan.io/tx/${err.signature}`,
          confirmed: false,
          confirmationStatus: "submitted",
          message:
            "The transaction was submitted, but confirmation could not be verified. Check the transaction before trying again.",
        });
      }
    } finally {
      setCreating(false);
    }
  }

  async function copyAddress(value) {
    if (!value) return;

    try {
      await navigator.clipboard.writeText(value);
    } catch {
      setError("Unable to copy. Please select and copy the address manually.");
    }
  }

  return (
    <div className="create-layout">
      <div className="create-form-panel">
        <div className="section-heading">
          <div className="eyebrow">Launch a project</div>
          <h1>Create a token</h1>
          <p>
            Create and launch your token on the Solana network.
          </p>
        </div>

        {!wallet.connected && (
          <div className="empty-state">
            <ShieldCheck size={30} />
            <h3>Connect your wallet</h3>
            <p>
              Connect Phantom or another supported Solana wallet
              before creating a token.
            </p>
          </div>
        )}

        {error && (
          <div className="empty-state" role="alert">
            <AlertCircle size={25} />
            <h3>Unable to complete launch</h3>
            <p>{error}</p>
          </div>
        )}

        {result && (
          <div className="empty-state">
            {result.confirmed ? (
              <CheckCircle2 size={32} />
            ) : (
              <AlertCircle size={32} />
            )}

            <h3>
              {result.confirmed
                ? "Token created successfully"
                : "Transaction submitted"}
            </h3>

            <p>{result.message}</p>

            {result.mint && (
              <div className="form-result-address">
                <strong>Token mint address</strong>
                <p>{result.mint}</p>
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => copyAddress(result.mint)}
                >
                  <Copy size={15} />
                  Copy mint address
                </button>
              </div>
            )}

            {result.signature && (
              <a
                className="secondary-button"
                href={result.explorerUrl}
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink size={15} />
                View transaction
              </a>
            )}

            <p>
              Status: {result.confirmationStatus}
            </p>
          </div>
        )}

        <form className="create-form" onSubmit={handleSubmit}>
          <label>
            Token name
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Example: Moon Mission"
              maxLength={32}
              required
              disabled={creating}
            />
          </label>

          <label>
            Token symbol
            <input
              value={symbol}
              onChange={(event) =>
                setSymbol(
                  event.target.value
                    .toUpperCase()
                    .replace(/[^A-Z0-9]/g, "")
                )
              }
              placeholder="MOON"
              maxLength={10}
              required
              disabled={creating}
            />
          </label>

          <label>
            Description
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Describe your project..."
              rows={4}
              maxLength={500}
              disabled={creating}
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
                disabled={creating}
              />
            </div>
          </label>

          <div className="form-divider" />
          <div className="form-subheading">Social links</div>

          <label>
            Website
            <input
              type="url"
              value={website}
              onChange={(event) => setWebsite(event.target.value)}
              placeholder="https://yourwebsite.com"
              disabled={creating}
            />
          </label>

          <label>
            X / Twitter
            <input
              type="url"
              value={twitter}
              onChange={(event) => setTwitter(event.target.value)}
              placeholder="https://x.com/yourproject"
              disabled={creating}
            />
          </label>

          <label>
            Telegram
            <input
              type="url"
              value={telegram}
              onChange={(event) => setTelegram(event.target.value)}
              placeholder="https://t.me/yourproject"
              disabled={creating}
            />
          </label>

          <div className="form-divider" />
          <div className="form-subheading">Launch settings</div>

          <label>
            Initial buy amount (SOL)
            <input
              type="number"
              min="0.000001"
              max="100"
              step="0.000001"
              value={initialBuySol}
              onChange={(event) => setInitialBuySol(event.target.value)}
              placeholder="Enter SOL amount"
              required
              disabled={creating}
            />
            <small>
              This amount is spent as part of the launch transaction.
            </small>
          </label>

          <label>
            Slippage (%)
            <input
              type="number"
              min="1"
              max="50"
              step="1"
              value={slippage}
              onChange={(event) => setSlippage(event.target.value)}
              required
              disabled={creating}
            />
          </label>

          <label>
            Priority fee (SOL)
            <input
              type="number"
              min="0"
              max="0.1"
              step="0.0001"
              value={priorityFee}
              onChange={(event) => setPriorityFee(event.target.value)}
              required
              disabled={creating}
            />
          </label>

          <div className="form-note">
            Token creation uses Solana mainnet. Your wallet must
            approve the transaction. The initial buy, network fees
            and applicable trading fees are real costs.
          </div>

          <button
            className="primary-button full-button"
            type="submit"
            disabled={creating || !wallet.connected}
          >
            {creating ? (
              <>
                <LoaderCircle size={17} className="loading-icon" />
                Creating token...
              </>
            ) : (
              <>
                <Rocket size={17} />
                Create token
              </>
            )}
          </button>
        </form>
      </div>

      <div className="launch-info-panel">
        <div className="launch-info-icon">
          <Rocket size={28} />
        </div>

        <h2>Your project starts here.</h2>

        <p>
          Give your token an identity, upload its image and
          connect your community.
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
            <strong>IPFS metadata</strong>
            <p>Your image and metadata are uploaded before launch.</p>
          </div>
        </div>

        <div className="launch-step">
          <span>03</span>
          <div>
            <strong>Wallet approval</strong>
            <p>Your wallet signs the transaction locally.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
