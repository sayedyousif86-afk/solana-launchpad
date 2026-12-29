
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import {
  useConnection,
  useWallet,
} from "@solana/wallet-adapter-react";

import { executeTrade } from "../lib/trading";

export default function useTrading() {
  const { connection } = useConnection();
  const wallet = useWallet();

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [lastTrade, setLastTrade] = useState(null);

  const tradeInProgress = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
    };
  }, []);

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
      if (tradeInProgress.current) {
        throw new Error(
          "A trade is already being processed. Please wait."
        );
      }

      if (!wallet.connected || !wallet.publicKey) {
        const message = "Connect your Solana wallet first.";

        if (mounted.current) {
          setError(message);
        }

        throw new Error(message);
      }

      if (!connection) {
        const message = "Solana connection is unavailable.";

        if (mounted.current) {
          setError(message);
        }

        throw new Error(message);
      }

      if (typeof wallet.sendTransaction !== "function") {
        const message =
          "Your connected wallet does not support transaction signing.";

        if (mounted.current) {
          setError(message);
        }

        throw new Error(message);
      }

      tradeInProgress.current = true;

      if (mounted.current) {
        setLoading(true);
        setError("");
        setLastTrade(null);
      }

      const walletAddress = wallet.publicKey.toBase58();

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

        const currentWalletAddress =
          wallet.publicKey?.toBase58();

        const tradeRecord = {
          ...result,
          action,
          mint,
          amount,
          walletAddress,
          createdAt: new Date().toISOString(),
        };

        if (mounted.current) {
          setLastTrade(tradeRecord);
        }

        if (currentWalletAddress !== walletAddress) {
          throw new Error(
            "Your wallet changed while the trade was processing. Check the transaction on Solscan before trying again."
          );
        }

        return tradeRecord;
      } catch (err) {
        const message =
          err?.message || "Trade failed.";

        if (mounted.current) {
          setError(message);
        }

        throw err;
      } finally {
        tradeInProgress.current = false;

        if (mounted.current) {
          setLoading(false);
        }
      }
    },
    [wallet, connection]
  );

  const clearTradeState = useCallback(() => {
    if (tradeInProgress.current) return;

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
