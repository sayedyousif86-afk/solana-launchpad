
import { useMemo, useState } from "react";
import {
  ExternalLink,
  Loader2,
  ArrowDownUp,
  AlertCircle,
  CheckCircle2,
  Clock3,
  Wallet,
} from "lucide-react";
import { useWallet } from "@solana/wallet-adapter-react";
import useTrading from "../hooks/useTrading";

const PLATFORM_FEE_BPS = 45;
const PLATFORM_FEE_PERCENT = PLATFORM_FEE_BPS / 100;
const PLATFORM_TREASURY =
  "FrJz8aMQtC3NhVXghz7tsbbauTiM2ocWLb7PiwwCHhLn";

// Sell fee collection is not yet safely implemented in trading.js.
const SELL_TRADING_ENABLED = false;

function formatSol(value) {
  if (!Number.isFinite(value)) return "0.000000";
  return value.toFixed(6);
}

function getReadableError(error) {
  const message = error?.message || "";

  if (
    /insufficient funds|insufficient lamports|not enough sol|insufficient balance/i.test(
      message
    )
  ) {
    return "Insufficient SOL. Add enough SOL to cover the trade, platform fee, network fees and any required account costs.";
  }

  if (
    /user rejected|user declined|rejected the request/i.test(
      message
    )
  ) {
    return "Transaction was cancelled in your wallet.";
  }

  if (/blockhash not found|block height exceeded/i.test(message)) {
    return "The transaction expired before confirmation. Refresh and try again.";
  }

  return message || "The transaction could not be completed.";
}

export default function TradePanel({
  mint,
  graduated = false,
}) {
  const [action, setAction] = useState("buy");
  const [amount, setAmount] = useState("");
  const [slippage, setSlippage] = useState("10");
  const [message, setMessage] = useState("");
  const [tradeStatus, setTradeStatus] = useState("");

  const { publicKey } = useWallet();

  const {
    trade,
    loading,
    error,
    lastTrade,
    connected,
  } = useTrading();

  const isBuy = action === "buy";
  const isPercentage =
    /^\d{1,3}(?:\.\d{1,2})?%$/.test(amount);

  const numericAmount = Number(amount);

  const estimatedPlatformFee = useMemo(() => {
    if (!isBuy || !amount || isPercentage) return 0;

    if (
      !Number.isFinite(numericAmount) ||
      numericAmount <= 0
    ) {
      return 0;
    }

    // Match the lamport rounding used by trading.js.
    const amountLamports = BigInt(
      Math.ceil(numericAmount * 1_000_000_000)
    );

    const feeLamports =
      (amountLamports * BigInt(PLATFORM_FEE_BPS) + 9999n) /
      10000n;

    return Number(feeLamports) / 1_000_000_000;
  }, [amount, isBuy, isPercentage, numericAmount]);

  const estimatedTotal = isBuy
    ? numericAmount + estimatedPlatformFee
    : 0;

  async function handleTrade(event) {
    event.preventDefault();

    if (loading) return;

    setMessage("");
    setTradeStatus("");

    if (!connected || !publicKey) {
      setMessage("Connect your Solana wallet first.");
      setTradeStatus("error");
      return;
    }

    if (!mint) {
      setMessage("Token mint address is missing.");
      setTradeStatus("error");
      return;
    }

    if (!isBuy && !SELL_TRADING_ENABLED) {
      setMessage(
        "Sell trading is temporarily unavailable while secure collection of the platform fee is being completed."
      );
      setTradeStatus("error");
      return;
    }

    const numericSlippage = Number(slippage);

    if (isBuy || !isPercentage) {
      if (
        !Number.isFinite(numericAmount) ||
        numericAmount <= 0
      ) {
        setMessage("Enter a valid amount greater than zero.");
        setTradeStatus("error");
        return;
      }
    }

    if (
      !isBuy &&
      isPercentage &&
      (Number(amount.slice(0, -1)) <= 0 ||
        Number(amount.slice(0, -1)) > 100)
    ) {
      setMessage("Sell percentage must be between 1% and 100%.");
      setTradeStatus("error");
      return;
    }

    if (
      !Number.isFinite(numericSlippage) ||
      numericSlippage < 1 ||
      numericSlippage > 50
    ) {
      setMessage("Slippage must be between 1% and 50%.");
      setTradeStatus("error");
      return;
    }

    try {
      const result = await trade({
        mint,
        action,
        amount: isPercentage ? amount : numericAmount,
        denominatedInSol: isBuy,
        slippage: numericSlippage,
        priorityFee: 0.00001,
        pool: "auto",
      });

      if (result?.confirmed === true) {
        setMessage("Transaction confirmed on Solana.");
        setTradeStatus("success");
        setAmount("");
      } else {
        setMessage(
          result?.message ||
            "Transaction submitted, but confirmation has not been verified. Check Solscan before retrying."
        );
        setTradeStatus("pending");
      }
    } catch (err) {
      setMessage(getReadableError(err));
      setTradeStatus("error");
    }
  }

  function changeAction(nextAction) {
    if (loading) return;

    setAction(nextAction);
    setAmount("");
    setMessage("");
    setTradeStatus("");
  }

  function choosePercentage(percentage) {
    if (loading || isBuy) return;

    setAmount(`${percentage}%`);
    setMessage("");
    setTradeStatus("");
  }

  return (
    <section className="trade-panel">
      <div className="trade-panel-header">
        <div>
          <h2>Trade token</h2>
          <p>
            {graduated
              ? "Trade through the available migrated market"
              : "Swap directly on Solana"}
          </p>
        </div>

        <ArrowDownUp size={20} />
      </div>

      {graduated && (
        <div className="trade-message pending" role="status">
          <CheckCircle2 size={17} />
          <span>
            This token has graduated. Trading uses automatic
            pool selection and may route through its migrated market.
          </span>
        </div>
      )}

      <div className="trade-tabs">
        <button
          type="button"
          className={isBuy ? "active buy-tab" : "buy-tab"}
          onClick={() => changeAction("buy")}
          disabled={loading}
        >
          Buy
        </button>

        <button
          type="button"
          className={!isBuy ? "active sell-tab" : "sell-tab"}
          onClick={() => changeAction("sell")}
          disabled={loading}
        >
          Sell
        </button>
      </div>

      <form onSubmit={handleTrade} className="trade-form">
        <div className="trade-field-heading">
          <label htmlFor="trade-amount">
            {isBuy ? "You pay" : "Amount to sell"}
          </label>
          <span>{isBuy ? "SOL" : "TOKEN"}</span>
        </div>

        <div className="trade-amount-input">
          <input
            id="trade-amount"
            type="text"
            inputMode="decimal"
            placeholder="0.00"
            value={amount}
            onChange={(event) => {
              setAmount(event.target.value);
              setMessage("");
              setTradeStatus("");
            }}
            disabled={loading}
            required
          />
          <span>{isBuy ? "SOL" : "TOKEN"}</span>
        </div>

        {!isBuy && (
          <div className="trade-percentage-controls">
            {[25, 50, 75, 100].map((percentage) => (
              <button
                key={percentage}
                type="button"
                className={
                  amount === `${percentage}%` ? "active" : ""
                }
                onClick={() => choosePercentage(percentage)}
                disabled={loading}
              >
                {percentage}%
              </button>
            ))}
          </div>
        )}

        {isBuy && (
          <div className="trade-fee-breakdown">
            <div className="trade-fee-row">
              <span>Trade amount</span>
              <strong>
                {formatSol(
                  Number.isFinite(numericAmount)
                    ? numericAmount
                    : 0
                )}{" "}
                SOL
              </strong>
            </div>

            <div className="trade-fee-row">
              <span>
                PumpingHub platform fee ({PLATFORM_FEE_PERCENT}%)
              </span>
              <strong>
                {formatSol(estimatedPlatformFee)} SOL
              </strong>
            </div>

            <div className="trade-fee-row trade-fee-total">
              <span>Estimated total</span>
              <strong>
                {formatSol(
                  Number.isFinite(estimatedTotal)
                    ? estimatedTotal
                    : 0
                )}{" "}
                SOL
              </strong>
            </div>

            <p className="trade-fee-note">
              The platform fee is included as a separate SOL
              transfer to the PumpingHub treasury in your buy
              transaction. Network fees and any third-party
              trading fees are separate.
            </p>
          </div>
        )}

        {!isBuy && (
          <div className="trade-message pending" role="status">
            <AlertCircle size={17} />
            <span>
              Sell trading is temporarily unavailable while
              secure, transaction-based platform fee collection
              is being implemented.
            </span>
          </div>
        )}

        <div className="trade-field-heading trade-slippage-heading">
          <label htmlFor="trade-slippage">
            Slippage tolerance
          </label>
        </div>

        <select
          id="trade-slippage"
          className="trade-slippage-select"
          value={slippage}
          onChange={(event) => setSlippage(event.target.value)}
          disabled={loading}
        >
          <option value="5">5%</option>
          <option value="10">10%</option>
          <option value="15">15%</option>
          <option value="20">20%</option>
          <option value="30">30%</option>
          <option value="50">50%</option>
        </select>

        <div
          className={`trade-wallet-status ${
            connected ? "connected" : "disconnected"
          }`}
        >
          <Wallet size={17} />
          <span>
            {connected
              ? `Wallet connected: ${publicKey
                  .toBase58()
                  .slice(0, 5)}...${publicKey
                  .toBase58()
                  .slice(-5)}`
              : "Wallet not connected"}
          </span>
        </div>

        <button
          type="submit"
          className={`trade-submit-button ${
            isBuy ? "buy-button" : "sell-button"
          }`}
          disabled={
            loading ||
            !mint ||
            !connected ||
            (!isBuy && !SELL_TRADING_ENABLED)
          }
        >
          {loading ? (
            <>
              <Loader2 size={18} className="spin" />
              Processing transaction...
            </>
          ) : !connected ? (
            "Connect wallet to trade"
          ) : !isBuy && !SELL_TRADING_ENABLED ? (
            "Sell temporarily unavailable"
          ) : (
            `${isBuy ? "Buy" : "Sell"} token`
          )}
        </button>
      </form>

      {message && (
        <div
          className={`trade-message ${tradeStatus}`}
          role="status"
        >
          {tradeStatus === "success" && (
            <CheckCircle2 size={17} />
          )}
          {tradeStatus === "pending" && (
            <Clock3 size={17} />
          )}
          {tradeStatus === "error" && (
            <AlertCircle size={17} />
          )}
          <span>{message}</span>
        </div>
      )}

      {error && !message && (
        <div className="trade-error" role="alert">
          <AlertCircle size={16} />
          {getReadableError({ message: error })}
        </div>
      )}

      {lastTrade?.explorerUrl && (
        <a
          className="trade-explorer-link"
          href={lastTrade.explorerUrl}
          target="_blank"
          rel="noreferrer"
        >
          View transaction on Solscan
          <ExternalLink size={14} />
        </a>
      )}

      <p className="trade-disclaimer">
        Review every transaction in your wallet before approving
        it. The platform fee is 0.45% on buys. Network and
        third-party fees may apply separately. Trading involves
        risk, and slippage may affect the final price. Never retry
        a pending transaction until you have checked its status.
      </p>
    </section>
  );
}
