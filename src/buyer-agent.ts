/**
 * A demo buying agent. Before it "trades" a token it asks WHY Agent for evidence and pays
 * for the answer with x402 on Concordium. It signs the transfer as sender only; WHY's
 * facilitator sponsors the fee and submits it.
 *
 * Usage: npm run buy -- <solana-mint>
 */
import { x402Client, wrapFetchWithPayment, x402HTTPClient } from "@x402/fetch";
import { ExactConcordiumScheme } from "@x402/concordium/exact/client";
import { AccountAddress, buildBasicAccountSigner } from "@concordium/web-sdk";
import { config } from "dotenv";

config();

const address = process.env.BUYER_CCD_ADDRESS;
const key = process.env.BUYER_CCD_PRIVATE_KEY;
if (!address || !key) {
  console.error("Missing BUYER_CCD_ADDRESS or BUYER_CCD_PRIVATE_KEY in .env");
  process.exit(1);
}
const mint = process.argv[2] || "38M2z4UCfZEkUHFzD48vhKQhFhNyRGto8pZbLjNipump";
const base = process.env.WHY_AGENT_URL || "http://localhost:4021";

const client = new x402Client();
// Allow native CCD on Concordium, capped at 2 CCD per payment, so the agent can never overspend.
client.setSpendControls({ allowedAssets: [{ network: "ccd:4221332d34e1694168c2a0c0b3fd0f27", asset: "CCD", maxAmountPerPayment: "2000000" }] });
client.register("ccd:*", new ExactConcordiumScheme({
  accountAddress: AccountAddress.fromBase58(address),
  signer: buildBasicAccountSigner(key),
}));

const pay = wrapFetchWithPayment(fetch, client);
const http = new x402HTTPClient(client);

console.log(`Buyer agent ${address.slice(0, 6)}… asks WHY Agent about ${mint}`);
const t0 = performance.now();
const response = await pay(`${base}/check/${mint}`);
const result = await http.processResponse(response);
console.dir(result, { depth: 4 });
console.log(`Done in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
