
import nacl from "tweetnacl";
import bs58 from "bs58";
import { PublicKey, VersionedTransaction } from "@solana/web3.js";

const SESSION_KEY = "launchpad_phantom_session";
const PENDING_KEY = "launchpad_phantom_pending";

const PHANTOM_URL = "https://phantom.com/ul/v1";

let keyPair = null;
let sharedSecret = null;
let session = null;
let walletPublicKey = null;

function save(key, value) {
  sessionStorage.setItem(key, JSON.stringify(value));
}

function read(key) {
  try {
    return JSON.parse(sessionStorage.getItem(key) || "null");
  } catch {
    return null;
  }
}

function makeRedirect(action) {
  const url = new URL(window.location.origin + "/");
  url.searchParams.set("phantom_action", action);
  return url.toString();
}

function encryptPayload(payload) {
  if (!sharedSecret) {
    throw new Error("Phantom wallet session is unavailable.");
  }

  const nonce = nacl.randomBytes(24);
  const message = new TextEncoder().encode(
    JSON.stringify(payload)
  );

  const encrypted = nacl.box.after(
    message,
    nonce,
    sharedSecret
  );

  return {
    nonce: bs58.encode(nonce),
    payload: bs58.encode(encrypted),
  };
}

function decryptPayload(data, nonce) {
  if (!sharedSecret) {
    throw new Error("Phantom encryption session is unavailable.");
  }

  const decrypted = nacl.box.open.after(
    bs58.decode(data),
    bs58.decode(nonce),
    sharedSecret
  );

  if (!decrypted) {
    throw new Error("Phantom response verification failed.");
  }

  return JSON.parse(
    new TextDecoder().decode(decrypted)
  );
}

function restoreSession() {
  const saved = read(SESSION_KEY);

  if (!saved) return false;

  try {
    keyPair = {
      publicKey: bs58.decode(saved.dappPublicKey),
      secretKey: bs58.decode(saved.dappSecretKey),
    };

    sharedSecret = bs58.decode(saved.sharedSecret);
    session = saved.session;
    walletPublicKey = new PublicKey(saved.publicKey);

    return true;
  } catch {
    disconnectPhantomSafari();
    return false;
  }
}

export function getPhantomSafariSession() {
  if (!walletPublicKey) {
    restoreSession();
  }

  if (!walletPublicKey || !session) return null;

  return {
    publicKey: walletPublicKey,
    session,
  };
}

export function connectPhantomSafari() {
  if (!window.isSecureContext) {
    throw new Error("HTTPS is required.");
  }

  keyPair = nacl.box.keyPair();
  sharedSecret = null;
  session = null;
  walletPublicKey = null;

  save(PENDING_KEY, {
    dappPublicKey: bs58.encode(keyPair.publicKey),
    dappSecretKey: bs58.encode(keyPair.secretKey),
  });

  const params = new URLSearchParams({
    app_url: window.location.origin,
    dapp_encryption_public_key: bs58.encode(
      keyPair.publicKey
    ),
    redirect_link: makeRedirect("connect"),
    cluster: "mainnet-beta",
  });

  window.location.href =
    `${PHANTOM_URL}/connect?${params.toString()}`;
}

export function handlePhantomSafariCallback() {
  const url = new URL(window.location.href);
  const action = url.searchParams.get("phantom_action");

  if (!action) return null;

  const errorMessage =
    url.searchParams.get("errorMessage");

  const errorCode = url.searchParams.get("errorCode");

  if (errorMessage || errorCode) {
    window.history.replaceState({}, "", url.pathname);

    if (action === "connect") {
      sessionStorage.removeItem(PENDING_KEY);
    }

    throw new Error(
      errorMessage || `Phantom rejected the request (${errorCode}).`
    );
  }

  const data = url.searchParams.get("data");
  const nonce = url.searchParams.get("nonce");

  if (!data || !nonce) {
    throw new Error("Phantom returned incomplete callback data.");
  }

  if (action === "connect") {
    const pending = read(PENDING_KEY);

    if (!pending) {
      throw new Error("Pending wallet connection was not found.");
    }

    keyPair = {
      publicKey: bs58.decode(pending.dappPublicKey),
      secretKey: bs58.decode(pending.dappSecretKey),
    };

    const phantomKey = url.searchParams.get(
      "phantom_encryption_public_key"
    );

    if (!phantomKey) {
      throw new Error("Phantom encryption key is missing.");
    }

    sharedSecret = nacl.box.before(
      bs58.decode(phantomKey),
      keyPair.secretKey
    );

    const response = decryptPayload(data, nonce);

    if (!response.public_key || !response.session) {
      throw new Error("Invalid Phantom connection response.");
    }

    walletPublicKey = new PublicKey(response.public_key);
    session = response.session;

    save(SESSION_KEY, {
      publicKey: walletPublicKey.toBase58(),
      session,
      sharedSecret: bs58.encode(sharedSecret),
      dappPublicKey: pending.dappPublicKey,
      dappSecretKey: pending.dappSecretKey,
    });

    sessionStorage.removeItem(PENDING_KEY);
  } else {
    if (!restoreSession()) {
      throw new Error("Wallet session expired. Connect again.");
    }

    const response = decryptPayload(data, nonce);

    window.history.replaceState({}, "", url.pathname);

    return {
      action,
      ...response,
    };
  }

  window.history.replaceState({}, "", url.pathname);

  return {
    action: "connect",
    publicKey: walletPublicKey,
  };
}

export function signPhantomSafariTransaction(transaction) {
  if (!restoreSession()) {
    throw new Error("Connect Phantom before signing.");
  }

  if (!(transaction instanceof VersionedTransaction)) {
    throw new Error("Expected a Solana versioned transaction.");
  }

  const serialized = transaction.serialize();

  const encrypted = encryptPayload({
    transaction: bs58.encode(serialized),
    session,
  });

  const params = new URLSearchParams({
    dapp_encryption_public_key: bs58.encode(
      keyPair.publicKey
    ),
    nonce: encrypted.nonce,
    payload: encrypted.payload,
    redirect_link: makeRedirect("signTransaction"),
  });

  window.location.href =
    `${PHANTOM_URL}/signTransaction?${params.toString()}`;
}

export function disconnectPhantomSafari() {
  sessionStorage.removeItem(SESSION_KEY);
  sessionStorage.removeItem(PENDING_KEY);

  keyPair = null;
  sharedSecret = null;
  session = null;
  walletPublicKey = null;
}
