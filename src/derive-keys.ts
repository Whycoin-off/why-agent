/**
 * Derives the signing keys of your TESTNET wallet accounts from its seed phrase, locally,
 * and writes them into .env. Nothing is printed except which account matched.
 *
 * Concordium Wallet for Web cannot export a private key, so this is the way to get one.
 * Use it ONLY with a wallet that holds test CCD. Never with a wallet that holds real funds.
 *
 * Usage: put TESTNET_SEED_PHRASE="word1 word2 ... word24" in .env, then: npm run keys
 */
import { ConcordiumHdWallet, AccountAddress } from "@concordium/web-sdk";
import { ConcordiumGRPCNodeClient, credentials } from "@concordium/web-sdk/nodejs";
import { config } from "dotenv";
import { readFile, writeFile } from "node:fs/promises";

config();

// Read the seed phrase without echoing it: from .env if set, otherwise typed in hidden.
async function askHidden(question: string): Promise<string> {
  process.stdout.write(question);
  const stdin = process.stdin;
  stdin.setRawMode?.(true);
  stdin.resume();
  stdin.setEncoding("utf8");
  return new Promise((resolve) => {
    let input = "";
    stdin.on("data", (chunk: string) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") { stdin.setRawMode?.(false); stdin.pause(); process.stdout.write("\n"); resolve(input); return; }
        if (ch === "\u0003") process.exit(1);
        if (ch === "\u007f") input = input.slice(0, -1); else input += ch;
      }
    });
  });
}
const clean = (v: string) => v.replace(/["'\u201c\u201d\u2018\u2019]/g, " ").trim().toLowerCase().split(/\s+/).filter(Boolean).join(" ");
let seed = clean(process.env.TESTNET_SEED_PHRASE || "");
if (!seed) seed = clean(await askHidden("Paste your 24-word TESTNET seed phrase (hidden) and press Enter: "));
const words = seed ? seed.split(" ").length : 0;
if (words !== 24) {
  console.error(`Got ${words} words, need 24. Run again.`);
  process.exit(1);
}

const targets: Record<string, string | undefined> = {
  WHY_PAY_TO: process.env.WHY_PAY_TO,
  CCD_FACILITATOR_ADDRESS: process.env.CCD_FACILITATOR_ADDRESS,
  BUYER_CCD_ADDRESS: process.env.BUYER_CCD_ADDRESS,
};
const keyName: Record<string, string> = {
  WHY_PAY_TO: "WHY_PAY_TO_PRIVATE_KEY",
  CCD_FACILITATOR_ADDRESS: "CCD_FACILITATOR_PRIVATE_KEY",
  BUYER_CCD_ADDRESS: "BUYER_CCD_PRIVATE_KEY",
};

const wallet = ConcordiumHdWallet.fromSeedPhrase(seed, "Testnet");
const node = new ConcordiumGRPCNodeClient("grpc.testnet.concordium.com", 20000, credentials.createSsl());

// The on-chain verify keys of each target account.
const onChain: Record<string, string> = {};
for (const [name, address] of Object.entries(targets)) {
  if (!address) continue;
  const info = await node.getAccountInfo(AccountAddress.fromBase58(address));
  onChain[name] = JSON.stringify(info.accountCredentials).toLowerCase();
}

const found: Record<string, string> = {};
// Identity provider, identity and credential indices are small numbers; try the likely range.
for (let ip = 0; ip < 8; ip++) {
  for (let id = 0; id < 4; id++) {
    for (let cred = 0; cred < 10; cred++) {
      const pub = wallet.getAccountPublicKey(ip, id, cred).toString("hex").toLowerCase();
      for (const [name, json] of Object.entries(onChain)) {
        if (!found[name] && json.includes(pub)) {
          found[name] = wallet.getAccountSigningKey(ip, id, cred).toString("hex");
          console.log(`Matched ${name} (${targets[name]!.slice(0, 6)}…)`);
        }
      }
    }
  }
}

let env = await readFile(".env", "utf8");
for (const [name, key] of Object.entries(found)) {
  const line = `${keyName[name]}=${key}`;
  const re = new RegExp(`^${keyName[name]}=.*$`, "m");
  env = re.test(env) ? env.replace(re, line) : `${env.trimEnd()}\n${line}\n`;
}
await writeFile(".env", env);
const missing = Object.keys(onChain).filter((n) => !found[n]);
console.log(missing.length ? `Not matched: ${missing.join(", ")}` : "All keys written to .env");
