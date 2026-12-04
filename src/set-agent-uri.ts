/**
 * Pins the agent card on-chain: calls CIS-8004.setAgentURI on the Concordium Agent Registry
 * for WHY Agent (token 1664), with the card URL and the SHA-256 of the card bytes.
 * Signed locally by the owner account (WHY_PAY_TO_PRIVATE_KEY in .env). Testnet.
 *
 * Usage: npm run set-uri
 */
import {
  AccountAddress, AccountTransactionType, CcdAmount, ContractAddress, Energy,
  ReceiveName, Parameter, TransactionExpiry, buildBasicAccountSigner, signTransaction,
} from "@concordium/web-sdk";
import { ConcordiumGRPCNodeClient, credentials } from "@concordium/web-sdk/nodejs";
import { config } from "dotenv";
import { createHash } from "node:crypto";

config();
const URL = "https://why-agent-production.up.railway.app/.well-known/agent-card.json";
const PARAM_HEX = "088006000000000000014700000068747470733a2f2f7768792d6167656e742d70726f64756374696f6e2e75702e7261696c7761792e6170702f2e77656c6c2d6b6e6f776e2f6167656e742d636172642e6a736f6e012d57d239235407edcee5cdac76f36d756bc4d3e7358e1efe23a603525652b6d4";
const HASH = "2d57d239235407edcee5cdac76f36d756bc4d3e7358e1efe23a603525652b6d4";

const owner = process.env.WHY_PAY_TO;
const key = process.env.WHY_PAY_TO_PRIVATE_KEY;
if (!owner || !key) { console.error("Missing WHY_PAY_TO or WHY_PAY_TO_PRIVATE_KEY in .env"); process.exit(1); }

// Safety: only pin if the live card still has exactly this hash.
const live = Buffer.from(await (await fetch(URL)).arrayBuffer());
const liveHash = createHash("sha256").update(live).digest("hex");
if (liveHash !== HASH) { console.error(`Live card hash ${liveHash} does not match ${HASH}. Not sending.`); process.exit(1); }

const node = new ConcordiumGRPCNodeClient("grpc.testnet.concordium.com", 20000, credentials.createSsl());
const sender = AccountAddress.fromBase58(owner);
const nonce = await node.getNextAccountNonce(sender);
const tx = {
  type: AccountTransactionType.Update,
  header: { sender, nonce: nonce.nonce, expiry: TransactionExpiry.futureMinutes(10) },
  payload: {
    amount: CcdAmount.zero(),
    address: ContractAddress.create(12802, 0),
    receiveName: ReceiveName.fromString("CIS-8004.setAgentURI"),
    message: Parameter.fromHexString(PARAM_HEX),
    maxContractExecutionEnergy: Energy.create(30000),
  },
};
const signature = await signTransaction(tx as any, buildBasicAccountSigner(key));
const hash = await node.sendAccountTransaction(tx as any, signature);
console.log(`Sent setAgentURI: ${hash.toString()}`);
const outcome: any = await node.waitForTransactionFinalization(hash);
const ok = outcome?.summary?.transactionType === "update" && !outcome?.summary?.rejectReason;
console.log(ok ? "Finalized OK" : `Finalized: ${JSON.stringify(outcome?.summary, (_k, v) => typeof v === "bigint" ? v.toString() : v).slice(0, 400)}`);
console.log(`https://ccdexplorer.io/testnet/transaction/${hash.toString()}`);
