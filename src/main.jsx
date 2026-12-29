
import React from "react";
import ReactDOM from "react-dom/client";

import {
  ConnectionProvider,
  WalletProvider,
} from "@solana/wallet-adapter-react";

import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import { PhantomWalletAdapter } from "@solana/wallet-adapter-wallets";

import { PhantomSafariAdapter } from "./lib/PhantomSafariAdapter.js";
import { handlePhantomSafariCallback } from "./lib/phantomSafari.js";

import App from "./App.jsx";

import "./style.css";
import "@solana/wallet-adapter-react-ui/styles.css";

const network = "https://api.mainnet-beta.solana.com";

try {
  handlePhantomSafariCallback();
} catch (error) {
  console.error("Phantom callback error:", error);
}

const wallets = [
  new PhantomWalletAdapter(),
  new PhantomSafariAdapter(),
];

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <ConnectionProvider endpoint={network}>
      <WalletProvider wallets={wallets} autoConnect>
        <WalletModalProvider>
          <App />
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  </React.StrictMode>
);
