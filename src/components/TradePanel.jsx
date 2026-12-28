
import { useState } from "react";
import { ExternalLink, Loader2, ArrowDownUp } from "lucide-react";
import useTrading from "../hooks/useTrading";

export default function TradePanel({ mint }) {
  const [action, setAction] = useState("buy");
  const [amount, setAmount] = useState("");
  const [slippage, setSlippage] = useState("10");
  const [message, setMessage] = useState("");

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

    if (!connected) {
      setMessage("Connect your wallet before trading.");
      return;
    }

    if (!mint) {
      setMessage("This token does not have a valid mint address.");
      return;
    }

    const numericAmount = Number(amount);

    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setMessage("Enter a valid amount.");
      return;
    }

    try {
      await trade({
        mint,
        action,
        amount: numericAmount,
        denominatedInSol: isBuy,
        slippage: Number(slippage),
        priorityFee: 0.00001,
        pool: "auto",
      });

      setMessage("Transaction confirmed on Solana.");
      setAmount("");
    } catch (err) {
      setMessage(err?.message || "Transaction failed.");
    }
  }

  return (
    <section className="trade-panel">
      <div className="trade-panel-header">
        <div>
          <h3>Trade token</h3>
          <p>Transactions require wallet approval.</p>
        </div>
        <ArrowDownUp size={20} />
      </div>

      <div className="trade-tabs">
        <button
          type="button"
          className={isBuy ? "active buy-tab" : ""}
          onClick={() => {
            setAction("buy");
            setMessage("");
          }}
        >
          Buy
        </button>

        <button
          type="button"
          className={!isBuy ? "active sell-tab" : ""}
          onClick={() => {
            setAction("sell");
            setMessage("");
          }}
        >
          Sell
        </button>
      </div>

      <form onSubmit={handleTrade}>
        <label className="trade-label">
          {isBuy ? "Amount in SOL" : "Amount in tokens"}
        </label>

        <div className="trade-amount-input">
          <input
            type="number"
            min="0"
            step="any"
            placeholder="0.00"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            disabled={loading}
          />
          <span>{isBuy ? "SOL" : "TOKEN"}</span>
        </div>

        <label className="trade-label" htmlFor="trade-slippage">
          Slippage tolerance
        </label>

        <select
          id="trade-slippage"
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
          className={`trade-submit ${isBuy ? "buy-submit" : "sell-submit"}`}
          disabled={loading || !mint}
        >
          {loading ? (
            <>
              <Loader2 className="spin" size={18} />
              Preparing transaction...
            </>
          ) : (
            `${isBuy ? "Buy" : "Sell"} token`
          )}
        </button>
      </form>

      {!connected && (
        <p className="trade-notice">
          Connect your Phantom wallet to continue.
        </p>
      )}

      {message && (
        <p className="trade-message" role="status">
          {message}
        </p>
      )}

      {error && (
        <p className="trade-error" role="alert">
          {error}
        </p>
      )}

      {lastTrade?.signature && (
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
        Review the transaction in your wallet before signing.
        Network fees and slippage may apply.
      </p>
    </section>
  );
}
