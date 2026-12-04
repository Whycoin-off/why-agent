/**
 * WHY Agent: sells Solana token evidence checks to other AI agents.
 *
 * GET /check/:mint is paid per call with x402 on Concordium (exact scheme, V1 sponsored
 * transactions). The facilitator runs in-process and pays the network fee, so the buying
 * agent only needs the price in its account. Every settled check is written to a public
 * accountability log (who paid, for which token, which transaction).
 */
import { x402Facilitator } from "@x402/core/facilitator";
import { paymentMiddleware, x402ResourceServer } from "@x402/express";
import {
  CONCORDIUM_TESTNET_CAIP2,
  getConcordiumGrpcUrl,
  getExplorerTxUrl,
  parseGrpcUrl,
  toConcordiumFacilitatorSigner,
} from "@x402/concordium";
import { ExactConcordiumScheme as FacilitatorScheme } from "@x402/concordium/exact/facilitator";
import { ExactConcordiumScheme as ServerScheme } from "@x402/concordium/exact/server";
import { config } from "dotenv";
import express from "express";
import { appendFile, readFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { makeBuyer } from "./buyer.js";

config();

const NETWORK = (process.env.CCD_NETWORK || CONCORDIUM_TESTNET_CAIP2) as `${string}:${string}`;
const PAY_TO = required("WHY_PAY_TO"); // WHY's own account: receives the payment
const FACILITATOR_ADDRESS = required("CCD_FACILITATOR_ADDRESS"); // sponsor: pays the network fee
const FACILITATOR_KEY = required("CCD_FACILITATOR_PRIVATE_KEY");
const PRICE_MICRO_CCD = process.env.WHY_PRICE_MICRO_CCD || "1000000"; // 1 CCD
const WHY_API = process.env.WHY_API_BASE || "https://whyaskfirst-production.up.railway.app";
const WHY_API_KEY = process.env.WHY_API_KEY || "";
const PORT = Number(process.env.PORT || 4021);
const LOG_FILE = path.resolve(process.env.WHY_LOG_FILE || "data/accountability-log.jsonl");

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(`Missing ${name}. Copy .env.example to .env and fill it in.`);
    process.exit(1);
  }
  return value;
}

// 1) In-process facilitator: verifies the buyer's signed transfer, adds the sponsor signature,
//    submits it to Concordium and waits for finalization (~10 s).
const [host, port] = parseGrpcUrl(getConcordiumGrpcUrl(NETWORK));
const facilitatorSigner = toConcordiumFacilitatorSigner(FACILITATOR_ADDRESS, FACILITATOR_KEY, { host, port, useTls: true });
const facilitator = new x402Facilitator().register(NETWORK, new FacilitatorScheme({ signer: facilitatorSigner }));

// 2) Resource server: builds the 402 payment requirements for the paid route.
const resourceServer = new x402ResourceServer({
  verify: facilitator.verify.bind(facilitator),
  settle: facilitator.settle.bind(facilitator),
  getSupported: async () => facilitator.getSupported() as any,
}).register(NETWORK, new ServerScheme());

// 3) Accountability log: one line per settled check.
resourceServer.onAfterSettle(async (ctx: any) => {
  const tx = ctx?.result?.transaction || null;
  const entry = {
    at: new Date().toISOString(),
    resource: ctx?.paymentPayload?.resource?.url || ctx?.requirements?.resource || null,
    payer: ctx?.result?.payer || ctx?.paymentPayload?.payload?.sender || null,
    amountMicroCcd: ctx?.requirements?.amount || PRICE_MICRO_CCD,
    network: NETWORK,
    transaction: tx,
    explorer: tx ? getExplorerTxUrl(NETWORK, tx) : null,
  };
  await mkdir(path.dirname(LOG_FILE), { recursive: true });
  await appendFile(LOG_FILE, JSON.stringify(entry) + "\n");
});

const app = express();

app.use(
  paymentMiddleware(
    {
      "GET /check/:mint": {
        accepts: [{ scheme: "exact", network: NETWORK, payTo: PAY_TO, price: { amount: PRICE_MICRO_CCD, asset: "CCD" } }],
        description: "On-chain evidence for one Solana token: dev share at launch, bundled buys, first-minute buyers, linked holders, with the evidence behind each finding.",
        mimeType: "application/json",
      },
    },
    resourceServer,
  ),
);

const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

app.get("/check/:mint", async (req, res) => {
  const mint = req.params.mint;
  if (!MINT.test(mint)) return res.status(400).json({ error: "NOT_A_SOLANA_ADDRESS" });
  const card = () => fetch(`${WHY_API}/api/public/v1/token/${mint}`, {
    headers: WHY_API_KEY ? { "x-api-key": WHY_API_KEY } : {},
    signal: AbortSignal.timeout(90_000),
  }).then((r) => r.json()).catch(() => null);
  let answer = await card();
  // Not in the evidence cache yet: run a fresh WHY scan, then read the card again.
  // The buyer is only charged if evidence is returned (settlement happens after a 2xx).
  if (!answer?.success) {
    await fetch(`${WHY_API}/api/scan?address=${mint}&mode=deep`, { signal: AbortSignal.timeout(170_000) }).catch(() => null);
    answer = await card();
  }
  if (!answer?.success) return res.status(502).json({ error: answer?.error || "EVIDENCE_UNAVAILABLE", mint });
  res.json({
    mint,
    token: answer.token,
    score: answer.whyScore?.score ?? null,
    posture: answer.whyScore?.posture ?? null,
    findings: answer.findings,
    evidencePage: `https://www.whyaskfirst.com/file/${mint}`,
    note: "On-chain evidence, not a verdict and not investment advice.",
  });
});

// Public, free routes: who this agent is, what it has sold, and a page to try it.
const PUBLIC_URL = (process.env.PUBLIC_URL || `http://localhost:${PORT}`).replace(/\/$/, "");
app.get("/", (_req, res) => res.sendFile(path.resolve("public/index.html")));
app.get("/slides", (_req, res) => res.sendFile(path.resolve("public/slides.html")));
app.get("/info", (_req, res) => res.json({
  agent: "WHY Agent",
  does: "Sells on-chain evidence checks for Solana tokens to other agents, paid per call with x402 on Concordium.",
  paidRoute: "GET /check/:mint",
  priceMicroCcd: PRICE_MICRO_CCD,
  network: NETWORK,
  payTo: PAY_TO,
  agentRegistry: { network: "testnet", contract: 12802, agentNumber: 1664, owner: PAY_TO },
  agentCard: "/.well-known/agent-card.json",
  accountabilityLog: "/log",
}));

app.get("/log", async (_req, res) => {
  const text = await readFile(LOG_FILE, "utf8").catch(() => "");
  res.json(text.split("\n").filter(Boolean).map((line) => JSON.parse(line)).reverse().slice(0, 200));
});

app.get("/.well-known/agent-card.json", async (_req, res) => {
  const card = await readFile(path.resolve("agent-card.json"), "utf8").catch(() => null);
  if (!card) return res.status(404).json({ error: "AGENT_CARD_NOT_PUBLISHED_YET" });
  res.type("application/json").send(card.replaceAll("{{PUBLIC_URL}}", PUBLIC_URL));
});

// Hosted demo buyer: lets anyone run the full paid flow without a wallet. The demo buyer
// account pays real testnet CCD. Capped per visitor and per day so the account cannot be drained.
const BUYER_ADDRESS = process.env.BUYER_CCD_ADDRESS || "";
const BUYER_KEY = process.env.BUYER_CCD_PRIVATE_KEY || "";
const demoBuy = BUYER_ADDRESS && BUYER_KEY ? makeBuyer(BUYER_ADDRESS, BUYER_KEY) : null;
const DEMO_PER_DAY = Number(process.env.DEMO_PER_DAY || 200);
const lastByIp = new Map<string, number>();
let demoDay = "", demoCount = 0, demoBusy = 0;
app.post("/demo/buy/:mint", async (req, res) => {
  if (!demoBuy) return res.status(503).json({ error: "DEMO_BUYER_NOT_CONFIGURED" });
  const mint = req.params.mint;
  if (!MINT.test(mint)) return res.status(400).json({ error: "NOT_A_SOLANA_ADDRESS" });
  const ip = String(req.headers["x-forwarded-for"] || req.ip || "").split(",")[0].trim();
  const now = Date.now();
  if (now - (lastByIp.get(ip) || 0) < 20_000) return res.status(429).json({ error: "ONE_DEMO_EVERY_20_SECONDS" });
  const day = new Date().toISOString().slice(0, 10);
  if (day !== demoDay) { demoDay = day; demoCount = 0; }
  if (demoCount >= DEMO_PER_DAY || demoBusy >= 3) return res.status(429).json({ error: "DEMO_LIMIT_REACHED_TRY_LATER" });
  lastByIp.set(ip, now); demoCount++; demoBusy++;
  try {
    const result = await demoBuy(`http://127.0.0.1:${PORT}/check/${mint}`);
    const tx = result.receipt?.transaction || null;
    res.json({ ...result, buyer: BUYER_ADDRESS, explorer: tx ? getExplorerTxUrl(NETWORK, tx) : null });
  } catch (e: any) {
    res.status(500).json({ error: "DEMO_FAILED", detail: String(e?.message || e).slice(0, 300) });
  } finally { demoBusy--; }
});

app.listen(PORT, () => console.log(`WHY Agent listening on http://localhost:${PORT} (${NETWORK})`));
