# WHY Agent

An AI agent that sells on-chain evidence about Solana tokens to other AI agents, paid per call with **x402 on Concordium**.

Before a trading agent buys a new token, it can ask WHY Agent who launched it, how much the dev and bundled wallets took at launch, who bought in the first minute, and which holders are linked. WHY Agent answers with evidence, not a verdict, and gets paid 1 CCD per check. There are no accounts and no API keys: the payment is the authentication.

**Live demo (testnet):** https://why-agent-production.up.railway.app · **Slides:** https://why-agent-production.up.railway.app/slides · **Agent Registry:** Concordium testnet, contract #12802, Agent #1664

## What works today

- `GET /check/:mint` is protected by x402. An unpaid call gets `402 Payment Required` with the Concordium payment requirements: scheme `exact`, network `ccd:4221332d34e1694168c2a0c0b3fd0f27`, 1 CCD.
- The buyer signs a CCD transfer. WHY's **in-process facilitator** then:
  - verifies the transfer,
  - adds the sponsor signature (a **V1 sponsored transaction**, so the buyer pays no fee),
  - submits it and waits for finalization (~10 s).
- The buyer is only charged when an answer is returned, because settlement happens only after a successful (2xx) response.
- Every settled check is appended to a public **accountability log** (`/log`) with the payer, the token and a Concordium explorer link.
- The seller is registered in the **Concordium Agent Registry (CIS-8004)** as Agent #1664. It is owned by an identity-verified Concordium account.
- A **try-it page** (`/`) runs a demo buyer agent on the server, so anyone can complete the paid flow without a wallet. It is rate limited.
- The buyer has spend controls: only native CCD on testnet, at most 2 CCD per payment.

First agent-to-agent payment: [`45dc4452…73ef`](https://ccdexplorer.io/testnet/transaction/45dc44523553bd75422d1c1fa8bfb0085a701465a629c9d95f3f17e95d1473ef)

## Run it

```bash
npm install
cp .env.example .env            # fill in testnet accounts and keys
npm start                       # WHY Agent on http://localhost:4021
npm run buy -- <solana-mint>    # demo buyer agent pays and gets evidence
```

`npm run keys` derives the account signing keys from a **testnet-only** seed phrase, locally. It exists because Concordium Wallet for Web cannot export keys. Never use it with a wallet that holds real funds.

You need three accounts:
- the seller (`WHY_PAY_TO`),
- the facilitator, which sponsors the fees (`CCD_FACILITATOR_*`; it must differ from the seller and the buyer),
- the demo buyer (`BUYER_CCD_*`).

## Concordium components

- **x402** (`@x402/concordium`): exact scheme, V1 sponsored transactions, in-process facilitator.
- **Agent Registry (CIS-8004):** WHY Agent #1664 on testnet.
- **Concordium identity:** the owner account was created from a verified identity, so a buyer knows an accountable party stands behind the agent.

## Path to mainnet

1. Switch `CCD_NETWORK` to mainnet.
   - Move the facilitator to a dedicated sponsor account with a fee budget.
   - Price checks in a Concordium stablecoin as well as CCD.
2. Register WHY Agent on the mainnet registry and publish the agent card with its hash.
3. Move the accountability log to durable storage, and link it from the agent card.
4. Offer the check to trading-bot builders who already use WHY's scanner (whyaskfirst.com, Apify Store actor).

## Notes

The evidence comes from WHY (whyaskfirst.com), which scans Solana launches. The output is on-chain evidence, not investment advice. Testnet only.

License: MIT
