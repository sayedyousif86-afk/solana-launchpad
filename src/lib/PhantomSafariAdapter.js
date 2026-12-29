
import {
  BaseMessageSignerWalletAdapter,
  WalletReadyState,
} from "@solana/wallet-adapter-base";

import { PublicKey } from "@solana/web3.js";

import {
  connectPhantomSafari,
  getPhantomSafariSession,
  disconnectPhantomSafari,
} from "./phantomSafari.js";

export class PhantomSafariAdapter extends BaseMessageSignerWalletAdapter {
  name = "Phantom Safari";
  url = "https://phantom.com/";
  icon = "https://phantom.com/img/phantom-logo.svg";

  supportedTransactionVersions = new Set(["legacy", 0]);

  _publicKey = null;
  _connecting = false;
  _connected = false;

  get publicKey() {
    return this._publicKey;
  }

  get connecting() {
    return this._connecting;
  }

  get connected() {
    return this._connected;
  }

  get readyState() {
    return WalletReadyState.Installed;
  }

  async connect() {
    if (this._connecting || this._connected) return;

    this._connecting = true;

    try {
      const session = getPhantomSafariSession();

      if (session?.publicKey) {
        this._publicKey = session.publicKey instanceof PublicKey
          ? session.publicKey
          : new PublicKey(session.publicKey);

        this._connected = true;
        this.emit("connect", this._publicKey);
        return;
      }

      connectPhantomSafari();
    } catch (error) {
      this._connecting = false;
      throw error;
    }
  }

  async autoConnect() {
    const session = getPhantomSafariSession();

    if (!session?.publicKey) return;

    this._publicKey = session.publicKey instanceof PublicKey
      ? session.publicKey
      : new PublicKey(session.publicKey);

    this._connected = true;
    this.emit("connect", this._publicKey);
  }

  async disconnect() {
    disconnectPhantomSafari();

    this._publicKey = null;
    this._connected = false;
    this._connecting = false;

    this.emit("disconnect");
  }

  async signTransaction() {
    throw new Error(
      "Phantom Safari transaction signing is not enabled yet."
    );
  }

  async signAllTransactions() {
    throw new Error(
      "Phantom Safari transaction signing is not enabled yet."
    );
  }

  async signMessage() {
    throw new Error(
      "Phantom Safari message signing is not enabled yet."
    );
  }

  async sendTransaction() {
    throw new Error(
      "Trading is disabled until Safari transaction recovery is integrated."
    );
  }
}
