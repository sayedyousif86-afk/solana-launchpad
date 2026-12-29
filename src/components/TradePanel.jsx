
import { useState } from "react";
import {
  ExternalLink,
  Loader2,
  ArrowDownUp,
  AlertCircle,
  CheckCircle2,
  Clock3,
  Wallet,
} from "lucide-react";
import useTrading from "../hooks/useTrading";

export default function TradePanel({ mint }) {
  const [action, setAction] = useState("buy");
  const [amount, setAmount] = useState("");
  const [slippage, setSlippage] = useState("10");
  const [message, setMessage] = useState("");
  const [tradeStatus, setTradeStatus] = useState("");

  const {
    trade,
    loading,
    error,
    lastTrade,
    connected,
  } = useTrading();

  const isBuy = action === "buy";

  async function handleTrade(event) {
    event.preventDefault();

    setMessage("");
    setTradeStatus("");

    if (!connected) {
      setMessage("Connect your Solana wallet first.");
      setTradeStatus("error");
      return;
    }

    if (!mint) {
      setMessage("Token mint address is missing.");
      setTradeStatus("error");
      return;
    }

    const numericAmount = Number(amount);
    const numericSlippage = Number(slippage);

    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setMessage("Enter a valid amount greater than zero.");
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
        amount: numericAmount,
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
            "Transaction submitted, but confirmation has not been verified. Check the transaction status before retrying."
        );
        setTradeStatus("pending");
      }
    } catch (err) {
      setMessage(
        err?.message || "The transaction could not be completed."
      );
      setTradeStatus("error");
    }
  }

  return (
    <section className="trade-panel">
      <div className="trade-panel-header">
        <div>
          <h2>Trade token</h2>
          <p>Swap directly on Solana</p>
        </div>
        <ArrowDownUp size={20} />
      </div>

      <div className="trade-tabs">
        <button
          type="button"
          className={isBuy ? "active buy-tab" : "buy-tab"}
          onClick={() => {
            setAction("buy");
            setMessage("");
            setTradeStatus("");
          }}
          disabled={loading}
        >
          Buy
        </button>

        <button
          type="button"
          className={!isBuy ? "active sell-tab" : "sell-tab"}
          onClick={() => {
            setAction("sell");
            setMessage("");
            setTradeStatus("");
          }}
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
            type="number"
            min="0"
            step="any"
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
        </select>

        <button
          type="submit"
          className={`trade-submit-button ${
            isBuy ? "buy-button" : "sell-button"
          }`}
          disabled={loading || !mint}
        >
          {loading ? (
            <>
              <Loader2 size={17} className="spin" />
              Processing transaction...
            </>
          ) : (
            `${isBuy ? "Buy" : "Sell"} token`
          )}
        </button>
      </form>

      <div
        className={`trade-wallet-status ${
          connected ? "connected" : "disconnected"
        }`}
      >
        <Wallet size={16} />
        <span>
          {connected
            ? "Wallet connected"
            : "Connect your wallet to start trading."}
        </span>
      </div>

      {message && (
        <div className={`trade-message ${tradeStatus}`} role="status">
          {tradeStatus === "success" && <CheckCircle2 size={17} />}
          {tradeStatus === "pending" && <Clock3 size={17} />}
          {tradeStatus === "error" && <AlertCircle size={17} />}
          <span>{message}</span>
        </div>
      )}

      {error && !message && (
        <div className="trade-error" role="alert">
          <AlertCircle size={16} />
          {error}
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
        Review every transaction in your wallet before approving it.
        Trading involves risk, and slippage may affect the final price.
      </p>
    </section>
  );
}
