
import {
  BaseMessageSignerWalletAdapter,
  WalletReadyState,
  WalletName,
} from "@solana/wallet-adapter-base";

import {
  PublicKey,
  VersionedTransaction,
  Transaction,
} from "@solana/web3.js";

import {
  connectPhantomSafari,
  getPhantomSafariSession,
  signPhantomSafariTransaction,
  disconnectPhantomSafari,
} from "./phantomSafari.js";

export const PhantomSafariWalletName = "Phantom Safari";

export class PhantomSafariAdapter extends BaseMessageSignerWalletAdapter {
  name = PhantomSafariWalletName;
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
    if (this._connecting) return;

    const existing = getPhantomSafariSession();

    if (existing?.publicKey) {
      this._publicKey = existing.publicKey;
      this._connected = true;
      this.emit("connect", this._publicKey);
      return;
    }

    this._connecting = true;

    try {
      connectPhantomSafari();
    } finally {
      this._connecting = false;
    }
  }

  async disconnect() {
    disconnectPhantomSafari();

    this._publicKey = null;
    this._connected = false;

    this.emit("disconnect");
  }

  async sendTransaction(transaction, connection, options = {}) {
    if (!this._connected || !this._publicKey) {
      throw new Error("Connect Phantom first.");
    }

    if (
      !(transaction instanceof Transaction) &&
      !(transaction instanceof VersionedTransaction)
    ) {
      throw new Error("Unsupported Solana transaction.");
    }

    return signPhantomSafariTransaction(
      transaction,
      connection,
      options
    );
  }

  async signTransaction(transaction) {
    if (!this._connected || !this._publicKey) {
      throw new Error("Connect Phantom first.");
    }

    return signPhantomSafariTransaction(transaction);
  }

  async signMessage() {
    throw new Error(
      "Message signing is not implemented for this wallet."
    );
  }

  async autoConnect() {
    const existing = getPhantomSafariSession();

    if (!existing?.publicKey) return;

    this._publicKey = existing.publicKey;
    this._connected = true;

    this.emit("connect", this._publicKey);
  }
}
