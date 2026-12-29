import React from "react";
import ReactDOM from "react-dom/client";
import {
  ConnectionProvider,
  WalletProvider,
} from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import {
  PhantomWalletAdapter,
  SolflareWalletAdapter,
  CoinbaseWalletAdapter,
  TorusWalletAdapter,
  MathWalletAdapter,
  TokenPocketWalletAdapter,
  TrustWalletAdapter,
  LedgerWalletAdapter,
} from "@solana/wallet-adapter-wallets";

import App from "./App.jsx";
import "./style.css";
import "@solana/wallet-adapter-react-ui/styles.css";

const network =
  "https://mainnet.helius-rpc.com/?api-key=73b8b680-e067-4043-b9e7-d359233daf94";

const wallets = [
  new PhantomWalletAdapter(),
  new SolflareWalletAdapter(),
  new CoinbaseWalletAdapter(),
  new TorusWalletAdapter(),
  new MathWalletAdapter(),
  new TokenPocketWalletAdapter(),
  new TrustWalletAdapter(),
  new LedgerWalletAdapter(),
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
