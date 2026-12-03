/**
 * CLI demo buyer: asks WHY Agent about a token and pays with x402 on Concordium.
 * Usage: npm run buy -- <solana-mint>
 */
import { config } from "dotenv";
import { makeBuyer } from "./buyer.js";

config();
const address = process.env.BUYER_CCD_ADDRESS;
const key = process.env.BUYER_CCD_PRIVATE_KEY;
if (!address || !key) {
  console.error("Missing BUYER_CCD_ADDRESS or BUYER_CCD_PRIVATE_KEY in .env");
  process.exit(1);
}
const mint = process.argv[2] || "38M2z4UCfZEkUHFzD48vhKQhFhNyRGto8pZbLjNipump";
const base = process.env.WHY_AGENT_URL || "http://localhost:4021";
console.log(`Buyer agent ${address.slice(0, 6)}… asks WHY Agent about ${mint}`);
const result = await makeBuyer(address, key)(`${base}/check/${mint}`);
console.dir(result, { depth: 5 });
