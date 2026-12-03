/**
 * The demo buying agent as a reusable function: pays WHY Agent with x402 on Concordium
 * and returns the evidence plus the settlement transaction. Used by the CLI (npm run buy)
 * and by the hosted "try it" page, so a judge can run the full paid flow without a wallet.
 */
import { x402Client, wrapFetchWithPayment } from "@x402/fetch";
import { ExactConcordiumScheme } from "@x402/concordium/exact/client";
import { AccountAddress, buildBasicAccountSigner } from "@concordium/web-sdk";

export const TESTNET = "ccd:4221332d34e1694168c2a0c0b3fd0f27";

export function makeBuyer(address: string, key: string) {
  const client = new x402Client();
  // Only native CCD on Concordium testnet, at most 2 CCD per payment: the agent cannot overspend.
  client.setSpendControls({ allowedAssets: [{ network: TESTNET, asset: "CCD", maxAmountPerPayment: "2000000" }] });
  client.register("ccd:*", new ExactConcordiumScheme({
    accountAddress: AccountAddress.fromBase58(address),
    signer: buildBasicAccountSigner(key),
  }));
  const pay = wrapFetchWithPayment(fetch, client);
  return async (url: string) => {
    const t0 = performance.now();
    const response = await pay(url);
    const settle = response.headers.get("payment-response") || response.headers.get("x-payment-response");
    let receipt: any = null;
    try { receipt = settle ? JSON.parse(Buffer.from(settle, "base64").toString("utf8")) : null; } catch { receipt = null; }
    const body = await response.json().catch(() => null);
    return { status: response.status, seconds: +((performance.now() - t0) / 1000).toFixed(1), receipt, body };
  };
}
