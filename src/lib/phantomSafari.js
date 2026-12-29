
import nacl from "tweetnacl";
import bs58 from "bs58";
import {
  Connection,
  PublicKey,
} from "@solana/web3.js";

const SESSION_KEY = "launchpad_phantom_session";
const PENDING_KEY = "launchpad_phantom_pending";
const RESULT_KEY = "launchpad_phantom_result";
const ERROR_KEY = "launchpad_phantom_error";

const RPC_URL = "https://api.mainnet-beta.solana.com";

const CONNECT_URL = "https://phantom.com/ul/v1/connect";
const SIGN_URL = "https://phantom.com/ul/v1/signTransaction";

function redirectUrl(action) {
  const url = new URL(window.location.href);
  url.search = "";
  url.hash = "";
  url.searchParams.set("phantom_action", action);
  return url.toString();
}

function readSession() {
  try {
    return JSON.parse(sessionStorage.getItem(SESSION_KEY));
  } catch {
    return null;
  }
}

function saveSession(session) {
  sessionStorage.setItem(
    SESSION_KEY,
    JSON.stringify(session)
  );
}

function encrypt(payload, sharedSecret) {
  const nonce = nacl.randomBytes(24);

  const encrypted = nacl.box.after(
    new TextEncoder().encode(JSON.stringify(payload)),
    nonce,
    sharedSecret
  );

  return {
    nonce: bs58.encode(nonce),
    data: bs58.encode(encrypted),
  };
}

function decrypt(data, nonce, sharedSecret) {
  const result = nacl.box.open.after(
    bs58.decode(data),
    bs58.decode(nonce),
    sharedSecret
  );

  if (!result) {
    throw new Error("Phantom response verification failed.");
  }

  return JSON.parse(new TextDecoder().decode(result));
}

function cleanUrl() {
  const url = new URL(window.location.href);

  [
    "phantom_action",
    "phantom_encryption_public_key",
    "nonce",
    "data",
    "errorMessage",
  ].forEach((key) => url.searchParams.delete(key));

  window.history.replaceState(
    {},
    document.title,
    url.pathname + url.search + url.hash
  );
}

export function getPhantomSafariSession() {
  const session = readSession();

  if (
    !session?.publicKey ||
    !session?.session ||
    !session?.sharedSecret ||
    !session?.dappPublicKey
  ) {
    return null;
  }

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
    throw new Error("HTTPS is required to connect Phantom.");
  }

  const keyPair = nacl.box.keyPair();

  sessionStorage.setItem(
    PENDING_KEY,
    JSON.stringify({
      action: "connect",
      secretKey: bs58.encode(keyPair.secretKey),
      publicKey: bs58.encode(keyPair.publicKey),
    })
  );

  const params = new URLSearchParams({
    app_url: window.location.origin,
    dapp_encryption_public_key: bs58.encode(keyPair.publicKey),
    redirect_link: redirectUrl("connect"),
    cluster: "mainnet-beta",
  });

  window.location.assign(`${CONNECT_URL}?${params}`);
}

export function signPhantomSafariTransaction(transaction) {
  const session = readSession();

  if (!session?.session || !session?.sharedSecret) {
    throw new Error("Connect Phantom first.");
  }

  if (!transaction || typeof transaction.serialize !== "function") {
    throw new Error("Invalid Solana transaction.");
  }

  const serialized = transaction.serialize({
    requireAllSignatures: false,
    verifySignatures: false,
  });

  const encrypted = encrypt(
    {
      transaction: bs58.encode(serialized),
      session: session.session,
    },
    bs58.decode(session.sharedSecret)
  );

  sessionStorage.setItem(
    PENDING_KEY,
    JSON.stringify({
      action: "signTransaction",
    })
  );

  const params = new URLSearchParams({
    dapp_encryption_public_key: session.dappPublicKey,
    nonce: encrypted.nonce,
    redirect_link: redirectUrl("signTransaction"),
    payload: encrypted.data,
  });

  window.location.assign(`${SIGN_URL}?${params}`);
}

export function handlePhantomSafariCallback() {
  const url = new URL(window.location.href);
  const action = url.searchParams.get("phantom_action");

  if (!action) return null;

  try {
    const pending = JSON.parse(
      sessionStorage.getItem(PENDING_KEY) || "null"
    );

    if (!pending) {
      throw new Error("Phantom request expired. Connect again.");
    }

    const errorMessage = url.searchParams.get("errorMessage");

    if (errorMessage) {
      throw new Error(errorMessage);
    }

    const nonce = url.searchParams.get("nonce");
    const data = url.searchParams.get("data");

    if (!nonce || !data) {
      throw new Error("Phantom returned incomplete data.");
    }

    if (action === "connect") {
      const phantomKey = url.searchParams.get(
        "phantom_encryption_public_key"
      );

      if (!phantomKey || pending.action !== "connect") {
        throw new Error("Invalid Phantom connection response.");
      }

      const secretKey = bs58.decode(pending.secretKey);

      const sharedSecret = nacl.box.before(
        bs58.decode(phantomKey),
        secretKey
      );

      const response = decrypt(data, nonce, sharedSecret);

      if (!response.public_key || !response.session) {
        throw new Error("Phantom returned an invalid session.");
      }

      saveSession({
        publicKey: new PublicKey(response.public_key).toBase58(),
        session: response.session,
        sharedSecret: bs58.encode(sharedSecret),
        dappPublicKey: pending.publicKey,
        phantomEncryptionPublicKey: phantomKey,
      });

      sessionStorage.removeItem(PENDING_KEY);
      sessionStorage.removeItem(ERROR_KEY);

      cleanUrl();

      return {
        action: "connect",
        publicKey: response.public_key,
      };
    }

    if (action === "signTransaction") {
      const session = readSession();

      if (!session || pending.action !== "signTransaction") {
        throw new Error("No active Phantom signing session.");
      }

      const response = decrypt(
        data,
        nonce,
        bs58.decode(session.sharedSecret)
      );

      if (!response.transaction) {
        throw new Error("Phantom did not return a signed transaction.");
      }

      const signedTransaction = bs58.decode(response.transaction);

      sessionStorage.removeItem(PENDING_KEY);
      cleanUrl();

      submitSignedTransaction(signedTransaction);

      return {
        action: "signTransaction",
        submitted: true,
      };
    }

    throw new Error("Unknown Phantom callback.");
  } catch (error) {
    sessionStorage.removeItem(PENDING_KEY);

    sessionStorage.setItem(
      ERROR_KEY,
      error?.message || "Phantom request failed."
    );

    cleanUrl();

    return null;
  }
}

async function submitSignedTransaction(rawTransaction) {
  try {
    const connection = new Connection(RPC_URL, "confirmed");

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
        submittedAt: Date.now(),
      })
    );

    sessionStorage.removeItem(ERROR_KEY);
  } catch (error) {
    sessionStorage.setItem(
      ERROR_KEY,
      error?.message || "Transaction submission failed."
    );
  }
}

export function getPhantomSafariLastResult() {
  try {
    return JSON.parse(
      sessionStorage.getItem(RESULT_KEY) || "null"
    );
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
