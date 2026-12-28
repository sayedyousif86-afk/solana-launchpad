
import { useCallback, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { executeTrade } from "../lib/trading";

export default function useTrading() {
  const { connection } = useConnection();
  const wallet = useWallet();

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [lastTrade, setLastTrade] = useState(null);

  const trade = useCallback(
    async ({
      mint,
      action,
      amount,
      denominatedInSol = true,
      slippage = 10,
      priorityFee = 0.00001,
      pool = "auto",
    }) => {
      setError("");
      setLastTrade(null);

      if (!wallet.connected || !wallet.publicKey) {
        const message = "Connect your Solana wallet first.";
        setError(message);
        throw new Error(message);
      }

      setLoading(true);

      try {
        const result = await executeTrade({
          wallet,
          connection,
          mint,
          action,
          amount,
          denominatedInSol,
          slippage,
          priorityFee,
          pool,
        });

        setLastTrade({
          ...result,
          action,
          mint,
          amount,
          createdAt: new Date().toISOString(),
        });

        return result;
      } catch (err) {
        const message = err?.message || "Trade failed.";
        setError(message);
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [wallet, connection]
  );

  const clearTradeState = useCallback(() => {
    setError("");
    setLastTrade(null);
  }, []);

  return {
    trade,
    loading,
    error,
    lastTrade,
    connected: wallet.connected,
    publicKey: wallet.publicKey,
    clearTradeState,
  };
}
