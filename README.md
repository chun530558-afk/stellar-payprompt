# ⚡ PayPrompt — Pay-Per-Prompt AI Gateway on Stellar Testnet

> **Ditch $20/month AI subscriptions. Pay tiny XLM micropayments per prompt on Stellar — settled in 3–5 seconds for ~0.00001 XLM in network fees.**

Built for **DoraHacks Stellar Hacks: Full Orbit** · **Zero build step** · **Pure static HTML/CSS/JS** · **100% live Stellar Testnet transactions**.

---

## 🎯 The Problem

AI tools today force users into rigid **$20/month SaaS subscriptions** across multiple providers. Why? Because traditional card networks charge ~$0.30 + 2.9% per transaction, making sub-cent or few-cent pay-per-query billing economically impossible.

- Casual users paying $20/mo for 40 prompts effectively pay **$0.50 per answer**.
- Power users juggling 3–4 specialized AI models pay **$60–$80/month**.
- Developers and users globally without international credit cards are locked out completely.

**PayPrompt** flips the model to **instant pay-per-prompt micropayments** on Stellar: pick a question, pay `0.05–0.12 XLM`, verify settlement directly on Horizon Testnet, and unlock the answer in seconds — with **no account signup** and **no wallet extension required** to test.

---

## 🌟 How PayPrompt Uses Stellar

PayPrompt leans into Stellar's native Layer-1 payment primitives — **no custom smart contract required**:

| Stellar Capability | How PayPrompt Uses It |
| :--- | :--- |
| **True Micropayments (`0.05–0.12 XLM`)** | Prices individual AI prompts at fractions of a cent instead of monthly subscriptions. |
| **Near-Zero Fees (`100 stroops` = `0.00001 XLM`)** | Network fees consume <0.02% of a `0.05 XLM` prompt payment, preserving sub-cent unit economics. |
| **3–5s Deterministic Finality (SCP)** | Polls Horizon (`GET /transactions/{hash}`) until `successful === true` on a closed ledger, keeping the UX interactive without probabilistic block reorgs. |
| **Native Transaction Memos (`Memo.text`)** | Binds each on-chain payment to its specific prompt ID (`PP-1`, `PP-CUSTOM`, `PP-SPLIT-3OP`) inside the L1 transaction envelope. |
| **Atomic Multi-Operation Splits (`Operation.payment` × 3)** | Includes a secondary **Atomic Split Payment** tab that divides a single prompt payment across **3 recipients (70% Model Provider / 20% Gateway / 10% Open-Source Dataset Treasury)** in **one atomic Stellar transaction** (`0.00003 XLM` total fee). |
| **One-Click Friendbot Onboarding + Freighter Support** | Judges can either connect **Freighter (Testnet)** or click **One-Click Demo Wallet** to generate an ephemeral in-browser Testnet keypair, auto-fund 10,000 Testnet XLM via Friendbot, and sign real Testnet transactions immediately. |

---

## 🏗️ Architecture

```mermaid
flowchart LR
    U[User / Judge Browser] --> UI[Static PayPrompt App<br/>index.html + app.js + styles.css]

    subgraph Wallets [Dual Testnet Signing Modes]
        DW[One-Click Demo Keypair<br/>In-Browser Ed25519 + Friendbot]
        FW[Freighter Extension<br/>Testnet Passphrase Checked]
    end

    UI -->|Sign XDR| DW
    UI -->|Sign XDR| FW

    DW -->|Submit Signed Tx| H[Stellar Horizon Testnet<br/>horizon-testnet.stellar.org]
    FW -->|Submit Signed Tx| H

    UI -.->|Auto-Fund Demo &<br/>Ensure Treasury Exists| FB[Stellar Friendbot<br/>friendbot.stellar.org]
    FB -->|10,000 Testnet XLM| H

    H -->|Poll /transactions/hash<br/>3-5s Finality| V{Ledger Confirmed?<br/>successful === true}
    V -->|Yes| UNLOCK[Unlock Answer + On-Chain Proof<br/>Ledger # · Tx Hash · Stellar Expert Link]
    V -->|No / Error| ERR[Keep Locked + Show Horizon Result Code]
```

### Multi-Operation Atomic Split Flow (Secondary Demo)

```mermaid
sequenceDiagram
    participant User as User (Demo / Freighter)
    participant App as PayPrompt Client (Stellar SDK v13)
    participant Horizon as Stellar Testnet Horizon

    User->>App: Configure Split (e.g., 0.20 XLM: 70% / 20% / 10%)
    App->>Horizon: Verify all 3 Testnet recipient accounts exist
    App->>App: Build 1 TransactionBuilder envelope with 3 Operation.payment ops
    User->>App: Sign single transaction envelope (fee: 300 stroops)
    App->>Horizon: POST /transactions (atomic 3-op envelope)
    Horizon-->>App: Poll GET /transactions/{hash} -> Confirmed on Ledger #N
    App-->>User: Show single Tx Hash + Stellar Expert link with all 3 payouts
```

---

## 📸 Screenshots

| Landing & Wallet Setup | Live Testnet Payment Pending (Polling Horizon) | Unlocked Answer + Verifiable Tx Proof |
| :---: | :---: | :---: |
| ![Landing](screenshots/01-landing.png) | ![Payment Pending](screenshots/02-payment-pending.png) | ![Unlocked Answer](screenshots/03-unlocked-answer.png) |

---

## 🚀 Run Instructions (Zero Build Step)

No `npm install`, no bundler, no API keys, and no paid services required.

### Option 1: Local Static Server (Recommended — enables Freighter & clean clipboard/storage)

```bash
cd stellar-payprompt
python3 -m http.server 8080
```

Then open [http://localhost:8080](http://localhost:8080) in your browser.

### Option 2: Direct File Open

Simply double-click `index.html` (or run `open index.html` / `xdg-open index.html`).
*(Note: Browser extensions like Freighter inject only on `http://localhost` or `https://`; One-Click Demo Wallet works everywhere.)*

### Quick Judge Walkthrough (~30 seconds)
1. Click **One-Click Demo Wallet (Auto-Fund via Friendbot)** — receives 10,000 Testnet XLM automatically.
2. Pick any curated prompt (e.g., `0.05 XLM`) or type a custom question.
3. Click **Pay 0.05 XLM & Unlock Answer** — watch the 4-step live transaction stepper build, sign, submit, and poll Horizon until confirmed in 3–5 seconds.
4. Click **Inspect on Stellar Expert (Testnet) ↗** to verify the real Testnet transaction hash, ledger number, and memo.
5. Switch to the **Atomic Split Payment (3 Ops / 1 Tx)** tab to test a 3-way revenue split in a single atomic transaction.

---

## 🧪 Testnet Notes & Honest Demo Disclosure

- **Stellar Testnet Only:** Hardcoded to `https://horizon-testnet.stellar.org` and `StellarSdk.Networks.TESTNET`. Freighter connections explicitly check `networkPassphrase` and refuse to sign Mainnet transactions. Never import real/Mainnet keys.
- **Automatic `op_no_destination` Protection:** On Stellar, sending `< 1 XLM` to an uninitialized account fails with `op_no_destination`. Because Testnet resets periodically, PayPrompt automatically checks the ephemeral Testnet Gateway Treasury (and Split Payment recipients) via Horizon and funds them via Friendbot if missing — guaranteeing smooth sub-1-XLM micropayments out of the box.
- **No Faked Live AI API:** Curated prompts unlock 5 crafted high-quality technical answers; custom questions unlock a **clearly labeled Local Demo Responder** after real Stellar Testnet payment verification. In production, the verified transaction hash would unlock a backend-proxied LLM stream.
- **CDN Dependencies:** Loads `@stellar/stellar-sdk@13` and `@stellar/freighter-api@3` from jsDelivr CDN.

---

## 🗺️ Roadmap

1. **HTTP 402 Production Proxy:** Lightweight edge worker verifying Stellar transaction hashes server-side (preventing tx replay via unique hash index) before streaming live multi-model LLM responses (Gemini, Claude, OpenAI).
2. **Stellar USDC Pricing:** Support native Stellar USDC (`GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN` on Mainnet) alongside XLM for USD-stable prompt pricing via Stellar Path Payments.
3. **Soroban Session Allowances for AI Agents:** Use Soroban smart contracts for pre-authorized spending caps so autonomous AI agents can pay per tool call without human signing popups.
4. **Creator & Prompt Marketplace:** Extend the Atomic Multi-Op Split engine so prompt engineers, open-source dataset curators, and inference providers earn instant per-query royalties.
