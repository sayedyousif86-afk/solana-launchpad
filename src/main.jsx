
import React from "react";
import ReactDOM from "react-dom/client";

import {
  ConnectionProvider,
  WalletProvider,
} from "@solana/wallet-adapter-react";

import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";

import App from "./App.jsx";
import "./style.css";
import "@solana/wallet-adapter-react-ui/styles.css";

// Solana Mainnet RPC
const network =
  "https://mainnet.helius-rpc.com/?api-key=73b8b680-e067-4043-b9e7-d359233daf94";

// Empty array enables automatic discovery of compatible
// Wallet Standard wallets, instead of registering Phantom only.
const wallets = [];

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
