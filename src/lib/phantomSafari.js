
import nacl from "tweetnacl";
import bs58 from "bs58";
import { Connection, PublicKey } from "@solana/web3.js";

const SESSION_KEY = "launchpad_phantom_safari";
const PENDING_KEY = "launchpad_phantom_pending";
const RESULT_KEY = "launchpad_phantom_result";
const ERROR_KEY = "launchpad_phantom_error";

const PHANTOM_CONNECT_URL = "https://phantom.com/ul/v1/connect";
const PHANTOM_SIGN_URL = "https://phantom.com/ul/v1/signTransaction";
const SOLANA_RPC = "https://api.mainnet-beta.solana.com";

function saveSession(session) {
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

function getStoredSession() {
  try {
    const value = sessionStorage.getItem(SESSION_KEY);
    if (!value) return null;

    const session = JSON.parse(value);

    if (
      !session.publicKey ||
      !session.session ||
      !session.sharedSecret ||
      !session.phantomEncryptionPublicKey
    ) {
      return null;
    }

    return session;
  } catch {
    return null;
  }
}

function getRedirectUrl(action) {
  const url = new URL(window.location.href);

  url.search = "";
  url.hash = "";
  url.searchParams.set("phantom_action", action);

  return url.toString();
}

function encryptPayload(payload, sharedSecret) {
  const nonce = nacl.randomBytes(24);

  const encrypted = nacl.box.after(
    new TextEncoder().encode(JSON.stringify(payload)),
    nonce,
    sharedSecret
  );

  return {
    nonce: bs58.encode(nonce),
    payload: bs58.encode(encrypted),
  };
}

function decryptPayload(data, nonce, sharedSecret) {
  const decrypted = nacl.box.open.after(
    bs58.decode(data),
    bs58.decode(nonce),
    sharedSecret
  );

  if (!decrypted) {
    throw new Error("Could not verify Phantom's encrypted response.");
  }

  return JSON.parse(new TextDecoder().decode(decrypted));
}

export function getPhantomSafariSession() {
  const session = getStoredSession();

  if (!session) return null;

  try {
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
    throw new Error("Phantom connection requires HTTPS.");
  }

  const keyPair = nacl.box.keyPair();

  sessionStorage.setItem(
    PENDING_KEY,
    JSON.stringify({
      action: "connect",
      secretKey: bs58.encode(keyPair.secretKey),
    })
  );

  const params = new URLSearchParams({
    app_url: window.location.origin,
    dapp_encryption_public_key: bs58.encode(keyPair.publicKey),
    redirect_link: getRedirectUrl("connect"),
    cluster: "mainnet-beta",
  });

  window.location.assign(
    `${PHANTOM_CONNECT_URL}?${params.toString()}`
  );
}

export function signPhantomSafariTransaction(
  transaction,
  connection,
  options = {}
) {
  const session = getStoredSession();

  if (!session) {
    throw new Error("Connect Phantom before signing a transaction.");
  }

  if (!transaction || typeof transaction.serialize !== "function") {
    throw new Error("Invalid Solana transaction.");
  }

  const sharedSecret = bs58.decode(session.sharedSecret);

  const serialized = transaction.serialize({
    requireAllSignatures: false,
    verifySignatures: false,
  });

  const encrypted = encryptPayload(
    {
      transaction: bs58.encode(serialized),
      session: session.session,
    },
    sharedSecret
  );

  sessionStorage.setItem(
    PENDING_KEY,
    JSON.stringify({
      action: "signTransaction",
      blockhash: transaction.recentBlockhash ||
        transaction.message?.recentBlockhash ||
        null,
      lastValidBlockHeight: options.lastValidBlockHeight || null,
    })
  );

  const params = new URLSearchParams({
    dapp_encryption_public_key: bs58.encode(
      nacl.box.keyPair().publicKey
    ),
    nonce: encrypted.nonce,
    redirect_link: getRedirectUrl("signTransaction"),
    payload: encrypted.payload,
  });

  // Phantom requires the same dApp encryption public key
  // used when establishing the session.
  const storedKeyPair = session.dappKeyPair;

  if (!storedKeyPair?.publicKey) {
    sessionStorage.removeItem(PENDING_KEY);
    throw new Error(
      "The Phantom encryption key is missing. Disconnect and reconnect Phantom."
    );
  }

  params.set(
    "dapp_encryption_public_key",
    storedKeyPair.publicKey
  );

  window.location.assign(
    `${PHANTOM_SIGN_URL}?${params.toString()}`
  );

  // The browser navigates to Phantom. The original page's
  // JavaScript promise cannot continue after that navigation.
  return new Promise(() => {});
}

export function handlePhantomSafariCallback() {
  const url = new URL(window.location.href);
  const action = url.searchParams.get("phantom_action");

  if (!action) return null;

  const pendingValue = sessionStorage.getItem(PENDING_KEY);

  if (!pendingValue) {
    sessionStorage.setItem(
      ERROR_KEY,
      "The pending Phantom request was not found. Please reconnect."
    );
    cleanCallbackUrl(url);
    return null;
  }

  const pending = JSON.parse(pendingValue);

  try {
    if (action === "connect") {
      const phantomPublicKey = url.searchParams.get(
        "phantom_encryption_public_key"
      );
      const nonce = url.searchParams.get("nonce");
      const data = url.searchParams.get("data");

      if (!phantomPublicKey || !nonce || !data) {
        throw new Error("Phantom returned incomplete connection data.");
      }

      const keyPair = nacl.box.keyPair();
      const pendingSecretKey = bs58.decode(pending.secretKey);

      // Recreate the original keypair from the saved secret key.
      const originalKeyPair = nacl.box.keyPair.fromSecretKey(
        pendingSecretKey
      );

      const sharedSecret = nacl.box.before(
        bs58.decode(phantomPublicKey),
        originalKeyPair.secretKey
      );

      const response = decryptPayload(
        data,
        nonce,
        sharedSecret
      );

      if (!response.public_key || !response.session) {
        throw new Error("Phantom returned an invalid connection.");
      }

      saveSession({
        publicKey: new PublicKey(response.public_key).toBase58(),
        session: response.session,
        sharedSecret: bs58.encode(sharedSecret),
        phantomEncryptionPublicKey: phantomPublicKey,
        dappKeyPair: {
          publicKey: bs58.encode(originalKeyPair.publicKey),
          secretKey: bs58.encode(originalKeyPair.secretKey),
        },
      });

      sessionStorage.removeItem(PENDING_KEY);
      sessionStorage.removeItem(ERROR_KEY);
      cleanCallbackUrl(url);

      return {
        action: "connect",
        publicKey: response.public_key,
      };
    }

    if (action === "signTransaction") {
      const session = getStoredSession();

      if (!session) {
        throw new Error("Your Phantom session is no longer available.");
      }

      const nonce = url.searchParams.get("nonce");
      const data = url.searchParams.get("data");

      if (!nonce || !data) {
        throw new Error("Phantom returned incomplete signing data.");
      }

      const response = decryptPayload(
        data,
        nonce,
        bs58.decode(session.sharedSecret)
      );

      if (!response.transaction) {
        throw new Error("Phantom did not return a signed transaction.");
      }

      const rawTransaction = bs58.decode(response.transaction);

      sessionStorage.removeItem(PENDING_KEY);
      cleanCallbackUrl(url);

      submitSignedTransaction(rawTransaction);
      return { action: "signTransaction", submitted: true };
    }

    throw new Error("Unknown Phantom callback action.");
  } catch (error) {
    sessionStorage.removeItem(PENDING_KEY);
    sessionStorage.setItem(
      ERROR_KEY,
      error?.message || "Phantom connection failed."
    );
    cleanCallbackUrl(url);
    return null;
  }
}

async function submitSignedTransaction(rawTransaction) {
  try {
    const connection = new Connection(SOLANA_RPC, "confirmed");

    const signature = await connection.sendRawTransaction(
      rawTransaction,
      {
        skipPreflight: false,
        maxRetries: 3,
      }
    );

    sessionStorage.setItem(
      RESULT_KEY,
      JSON.stringify({
        signature,
        submittedAt: new Date().toISOString(),
      })
    );

    sessionStorage.removeItem(ERROR_KEY);
  } catch (error) {
    sessionStorage.setItem(
      ERROR_KEY,
      error?.message || "Could not submit the signed transaction."
    );
  }
}

function cleanCallbackUrl(url) {
  url.searchParams.delete("phantom_action");
  url.searchParams.delete("phantom_encryption_public_key");
  url.searchParams.delete("nonce");
  url.searchParams.delete("data");
  url.searchParams.delete("errorMessage");

  window.history.replaceState(
    {},
    document.title,
    url.pathname + url.search + url.hash
  );
}

export function getPhantomSafariLastResult() {
  try {
    const value = sessionStorage.getItem(RESULT_KEY);
    return value ? JSON.parse(value) : null;
  } catch {
    return null;
  }
}

export function getPhantomSafariError() {
  return sessionStorage.getItem(ERROR_KEY);
}

export function disconnectPhantomSafari() {
  sessionStorage.removeItem(SESSION_KEY);
  sessionStorage.removeItem(PENDING_KEY);
  sessionStorage.removeItem(RESULT_KEY);
  sessionStorage.removeItem(ERROR_KEY);
}
