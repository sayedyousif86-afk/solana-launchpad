
import nacl from "tweetnacl";
import bs58 from "bs58";
import { PublicKey } from "@solana/web3.js";

const STORAGE_KEY = "launchpad_phantom_safari";
const PENDING_KEY = "launchpad_phantom_pending";
const PHANTOM_CONNECT_URL =
  "https://phantom.com/ul/v1/connect";

function saveSession(session) {
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
}

export function getPhantomSafariSession() {
  try {
    const value = sessionStorage.getItem(STORAGE_KEY);
    if (!value) return null;

    const session = JSON.parse(value);

    if (
      !session.publicKey ||
      !session.session ||
      !session.sharedSecret
    ) {
      return null;
    }

    return {
      ...session,
      publicKey: new PublicKey(session.publicKey),
    };
  } catch {
    return null;
  }
}

export function connectPhantomSafari() {
  if (!window.isSecureContext) {
    throw new Error("A secure HTTPS connection is required.");
  }

  const keyPair = nacl.box.keyPair();

  const redirectUrl = new URL(window.location.origin + "/");
  redirectUrl.searchParams.set("phantom_callback", "1");

  sessionStorage.setItem(
    PENDING_KEY,
    JSON.stringify({
      secretKey: bs58.encode(keyPair.secretKey),
    })
  );

  const params = new URLSearchParams({
    app_url: window.location.origin,
    dapp_encryption_public_key: bs58.encode(
      keyPair.publicKey
    ),
    redirect_link: redirectUrl.toString(),
    cluster: "mainnet-beta",
  });

  window.location.href =
    `${PHANTOM_CONNECT_URL}?${params.toString()}`;
}

export function handlePhantomSafariCallback() {
  const url = new URL(window.location.href);

  if (url.searchParams.get("phantom_callback") !== "1") {
    return null;
  }

  const errorMessage = url.searchParams.get("errorMessage");

  if (errorMessage) {
    sessionStorage.removeItem(PENDING_KEY);
    window.history.replaceState({}, "", url.pathname);
    throw new Error(errorMessage);
  }

  const pendingValue = sessionStorage.getItem(PENDING_KEY);

  if (!pendingValue) {
    throw new Error(
      "The pending Phantom connection was not found. Please connect again."
    );
  }

  const pending = JSON.parse(pendingValue);

  const phantomPublicKey = url.searchParams.get(
    "phantom_encryption_public_key"
  );

  const nonce = url.searchParams.get("nonce");
  const encryptedData = url.searchParams.get("data");

  if (!phantomPublicKey || !nonce || !encryptedData) {
    throw new Error("Phantom returned incomplete connection data.");
  }

  const sharedSecret = nacl.box.before(
    bs58.decode(phantomPublicKey),
    bs58.decode(pending.secretKey)
  );

  const decrypted = nacl.box.open.after(
    bs58.decode(encryptedData),
    bs58.decode(nonce),
    sharedSecret
  );

  if (!decrypted) {
    throw new Error("Unable to verify Phantom's response.");
  }

  const response = JSON.parse(
    new TextDecoder().decode(decrypted)
  );

  if (!response.public_key || !response.session) {
    throw new Error("Phantom returned an invalid wallet session.");
  }

  const publicKey = new PublicKey(response.public_key);

  saveSession({
    publicKey: publicKey.toBase58(),
    session: response.session,
    sharedSecret: bs58.encode(sharedSecret),
    phantomEncryptionPublicKey: phantomPublicKey,
  });

  sessionStorage.removeItem(PENDING_KEY);

  window.history.replaceState({}, "", url.pathname);

  return publicKey;
}

export function disconnectPhantomSafari() {
  sessionStorage.removeItem(STORAGE_KEY);
  sessionStorage.removeItem(PENDING_KEY);
}
