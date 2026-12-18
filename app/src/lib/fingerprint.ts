// Demo mode: a real device passkey (Touch ID, Windows Hello, phone fingerprint)
// approves Mum's payments. Nothing goes on-chain here; in live mode the same
// prompt comes from her Stellar smart account (see passkey.ts).

const KEY = "shiokuri.fingerprint.id";

export class FingerprintCancelled extends Error {
  constructor() {
    super("You cancelled the fingerprint check. Nothing was sent.");
  }
}

const b64 = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));

export async function fingerprintAvailable(): Promise<boolean> {
  try {
    return !!window.PublicKeyCredential && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
  } catch {
    return false;
  }
}

export function hasFingerprint(): boolean {
  try {
    return !!localStorage.getItem(KEY);
  } catch {
    return false;
  }
}

/** First time: register a passkey on this device for Mama Ada.
 * `raw` rethrows the browser's own error (for the setup card to explain it). */
export async function setupFingerprint(raw = false): Promise<void> {
  try {
    const cred = (await navigator.credentials.create({
      publicKey: {
        challenge: random(32),
        rp: { name: "Shiokuri" },
        user: { id: random(16), name: "mama-ada", displayName: "Mama Ada" },
        pubKeyCredParams: [
          { type: "public-key", alg: -7 },
          { type: "public-key", alg: -257 },
        ],
        authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "preferred" },
        timeout: 60000,
      },
    })) as PublicKeyCredential | null;
    if (!cred) throw new FingerprintCancelled();
    try {
      localStorage.setItem(KEY, b64(cred.rawId));
    } catch {
      /* storage blocked: the passkey still works for this session */
    }
  } catch (e) {
    if (raw || e instanceof FingerprintCancelled) throw e;
    throw new FingerprintCancelled();
  }
}

/**
 * Ask for Mum's fingerprint before a payment. Sets one up on first use.
 * Devices without a fingerprint/face/PIN unlock skip the check, so the demo
 * still works everywhere; the app shows which happened.
 */
export async function approveWithFingerprint(): Promise<"approved" | "unavailable"> {
  if (!(await fingerprintAvailable())) return "unavailable";
  if (!hasFingerprint()) {
    await setupFingerprint();
    return "approved"; // creating the passkey already required her fingerprint
  }
  try {
    const id = localStorage.getItem(KEY)!;
    const res = await navigator.credentials.get({
      publicKey: {
        challenge: random(32),
        allowCredentials: [{ type: "public-key", id: unb64(id) }],
        userVerification: "required",
        timeout: 60000,
      },
    });
    if (!res) throw new FingerprintCancelled();
    return "approved";
  } catch {
    throw new FingerprintCancelled();
  }
}
