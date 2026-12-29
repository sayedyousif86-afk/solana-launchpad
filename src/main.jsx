
import React, { useEffect } from "react";
import ReactDOM from "react-dom/client";

import {
  ConnectionProvider,
  WalletProvider,
} from "@solana/wallet-adapter-react";

import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import { PhantomWalletAdapter } from "@solana/wallet-adapter-wallets";

import {
  handlePhantomSafariCallback,
} from "./lib/phantomSafari.js";

import App from "./App.jsx";
import "./style.css";
import "@solana/wallet-adapter-react-ui/styles.css";

const network = "https://api.mainnet-beta.solana.com";

const wallets = [
  new PhantomWalletAdapter(),
];

function WalletCallbackHandler() {
  useEffect(() => {
    try {
      handlePhantomSafariCallback();
    } catch (error) {
      console.error("Phantom connection callback:", error);
      window.alert(
        error?.message || "Phantom connection failed."
      );
    }
  }, []);

  return null;
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <ConnectionProvider endpoint={network}>
      <WalletProvider wallets={wallets} autoConnect>
        <WalletModalProvider>
          <WalletCallbackHandler />
          <App />
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  </React.StrictMode>
);
