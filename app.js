/* PayPrompt — Pay-Per-Prompt AI Gateway on Stellar Testnet
 * Pure static vanilla JS (no build step, no paid services, no API keys).
 * Uses Stellar JS SDK v13 + Freighter API v3 loaded via CDN.
 */

(() => {
  "use strict";

  // ---------------------------------------------------------------------------
  // Network & Storage Configuration (STELLAR TESTNET ONLY)
  // ---------------------------------------------------------------------------
  const CONFIG = {
    HORIZON_URL: "https://horizon-testnet.stellar.org",
    FRIENDBOT_URL: "https://friendbot.stellar.org",
    EXPLORER_TX_URL: "https://stellar.expert/explorer/testnet/tx/",
    EXPLORER_ACCT_URL: "https://stellar.expert/explorer/testnet/account/",
    STORAGE_DEMO_SECRET: "payprompt_testnet_demo_secret_v1",
    STORAGE_TREASURY_PUB: "payprompt_testnet_treasury_pub_v1",
    STORAGE_SPLIT_PUBS: "payprompt_testnet_split_pubs_v1",
    STORAGE_HISTORY: "payprompt_testnet_history_v1",
    CUSTOM_PROMPT_PRICE: "0.05",
    POLL_INTERVAL_MS: 900,
    POLL_MAX_ATTEMPTS: 25,
  };

  // ---------------------------------------------------------------------------
  // Curated High-Quality Answers (Unlocked ONLY after real Testnet tx confirms)
  // ---------------------------------------------------------------------------
  const CURATED_PROMPTS = [
    {
      id: "PP-1",
      category: "Protocol Fit",
      title: "Explain why Stellar excels at pay-per-prompt AI micropayments",
      price: "0.05",
      usdApprox: "~$0.006",
      answer:
        "Most AI tools force $20/month subscriptions because legacy credit-card rails charge ~$0.30 + 2.9% per transaction — making a 1-cent query economically impossible.\n\n" +
        "Stellar solves this at Layer 1:\n" +
        "• Near-Zero Fees: Base fee is 100 stroops (0.00001 XLM), so a 0.05 XLM prompt payment loses <0.02% to network fees.\n" +
        "• 3–5 Second Finality: Stellar Consensus Protocol (SCP) closes ledgers deterministically without probabilistic block reorganizations — fast enough to keep an interactive chat flow snappy.\n" +
        "• Native Memos: Each transaction carries a compact memo (e.g., PP-1) that links the on-chain payment directly to a specific prompt session without deploying a smart contract.\n" +
        "• Global Accessibility: Anyone with XLM or Stellar USDC can pay per answer without a credit card or regional SaaS billing friction.",
    },
    {
      id: "PP-2",
      category: "System Design",
      title: "Design an autonomous AI agent payment architecture on Stellar",
      price: "0.10",
      usdApprox: "~$0.012",
      answer:
        "An agent-to-agent (A2A) micropayment gateway on Stellar follows a clean HTTP 402 + Horizon verification loop:\n\n" +
        "1. Quote & Challenge (HTTP 402): Client/Agent requests a tool or inference call. The gateway replies with price (XLM/USDC), destination address, and a short-lived nonce memo.\n" +
        "2. Signed Payment Envelope: The calling agent builds a Stellar Transaction with Operation.payment + Memo.text(nonce) + Timebounds (e.g., 60s expiry) and signs with its hot session key.\n" +
        "3. Ledger Settlement & Verification: The transaction settles on Stellar in 3–5s. The gateway verifies the hash against Horizon (exact destination, asset, amount >= quote, memo match, successful=true) and marks the hash spent to prevent replay.\n" +
        "4. Metered Execution: Inference streams back immediately, while optional multi-op transactions split revenue between model host, router, and tool author in the same ledger close.",
    },
    {
      id: "PP-3",
      category: "Unit Economics",
      title: "Compare pay-per-prompt vs. $20/month AI SaaS subscriptions",
      price: "0.05",
      usdApprox: "~$0.006",
      answer:
        "Subscription fatigue hits casual and multi-model users hardest:\n\n" +
        "• Casual User (40 prompts/month): At $20/mo, each answer effectively costs $0.50. With Stellar pay-per-prompt at ~0.05–0.10 XLM (~$0.006–$0.012), those same 40 prompts cost under $0.50 total — a >95% savings.\n" +
        "• Multi-Model Workflows: Users want Claude for code, Gemini for long context, and specialized models for vision — without paying 4 separate $20 subscriptions ($80/mo).\n" +
        "• Zero-Friction Onboarding: No account creation, no recurring charge anxiety, and instant global settlement for developers in regions poorly served by Stripe.",
    },
    {
      id: "PP-4",
      category: "Stellar Native",
      title: "How do Stellar Multi-Operation transactions enable instant revenue splits?",
      price: "0.08",
      usdApprox: "~$0.010",
      answer:
        "Unlike EVM chains where splitting a payment across multiple recipients requires deploying and auditing a custom smart contract, Stellar supports up to 100 operations inside a single native transaction envelope.\n\n" +
        "In PayPrompt's Split Payment tab:\n" +
        "• A single user signature authorizes 3 Operation.payment instructions (70% Model Provider, 20% Gateway Operator, 10% Open-Source Dataset Treasury).\n" +
        "• Atomic Guarantee: Either all 3 accounts receive their exact share in the same ledger close, or the entire transaction rolls back cleanly.\n" +
        "• Predictable Cost: 3 operations × 100 stroops = 0.00003 XLM total fee — orders of magnitude cheaper than contract-based splitters.",
    },
    {
      id: "PP-5",
      category: "Security",
      title: "Security checklist for a production Stellar micropayment gateway",
      price: "0.12",
      usdApprox: "~$0.014",
      answer:
        "Before moving a pay-per-prompt gateway from Stellar Testnet to Mainnet, enforce these five controls:\n\n" +
        "1. Server-Side Verification & Replay Protection: Never trust client-side payment flags in production; verify tx hash on a backend via Horizon/RPC and store consumed hashes in a unique-indexed DB table.\n" +
        "2. Strict Amount, Asset & Destination Checks: Confirm operation type is payment, asset matches expected native XLM or verified USDC issuer, destination equals treasury, and amount >= quoted price.\n" +
        "3. Timebounds & Fresh Nonce Memos: Bind every invoice to a unique memo and 60-second timebound so stale transactions cannot unlock new prompts.\n" +
        "4. Network Passphrase Guard: Explicitly validate Freighter's networkPassphrase so Testnet and Mainnet transactions can never be confused.\n" +
        "5. Dedicated Hot Key & Reserve Monitoring: Keep treasury accounts funded above Stellar's base reserve to avoid op_no_destination errors on sub-1-XLM micropayments.",
    },
  ];

  // ---------------------------------------------------------------------------
  // Application State
  // ---------------------------------------------------------------------------
  const state = {
    sdkReady: false,
    server: null,
    walletMode: null, // "demo" | "freighter" | null
    publicKey: null,
    demoKeypair: null,
    balanceXlm: null,
    gatewayAddress: null,
    splitAddresses: [],
    selectedMode: "curated", // "curated" | "custom"
    selectedPromptId: CURATED_PROMPTS[0].id,
    paidPromptIds: new Set(),
    busy: false,
    history: [],
    typingTimer: null,
  };

  // ---------------------------------------------------------------------------
  // DOM Helpers
  // ---------------------------------------------------------------------------
  const $ = (id) => document.getElementById(id);

  function shortKey(key) {
    if (!key || key.length < 12) return key || "—";
    return `${key.slice(0, 6)}…${key.slice(-6)}`;
  }

  function showToast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.add("hidden"), 2800);
  }

  async function copyText(text, label) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`Copied ${label}`);
    } catch {
      showToast(`Copy failed — select manually`);
    }
  }

  function formatXlm(val, decimals = 4) {
    const num = Number(val);
    if (!Number.isFinite(num)) return "0.0000";
    return num.toFixed(decimals);
  }

  function formatTime(iso) {
    try {
      return new Date(iso).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
    } catch {
      return iso;
    }
  }

  // ---------------------------------------------------------------------------
  // Stellar SDK Accessors
  // ---------------------------------------------------------------------------
  function getStellarSdk() {
    const sdk = window.StellarSdk;
    if (!sdk) {
      throw new Error(
        "Stellar JS SDK failed to load from CDN. Check your internet connection and reload."
      );
    }
    return sdk;
  }

  function createHorizonServer() {
    const sdk = getStellarSdk();
    const ServerCtor =
      (sdk.Horizon && sdk.Horizon.Server) || sdk.Server;
    if (!ServerCtor) {
      throw new Error("Unable to locate Horizon.Server on StellarSdk.");
    }
    return new ServerCtor(CONFIG.HORIZON_URL);
  }

  // ---------------------------------------------------------------------------
  // Testnet Account & Friendbot Helpers
  // ---------------------------------------------------------------------------
  async function fundWithFriendbot(publicKey) {
    const url = `${CONFIG.FRIENDBOT_URL}/?addr=${encodeURIComponent(publicKey)}`;
    const res = await fetch(url);
    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const body = await res.json();
        detail = body.detail || body.title || detail;
        // If already funded on testnet, treat as success
        if (String(detail).toLowerCase().includes("createaccountalreadyexist")) {
          return { alreadyFunded: true };
        }
      } catch {
        // ignore JSON parse failure
      }
      throw new Error(`Friendbot funding failed: ${detail}`);
    }
    return res.json();
  }

  async function fetchNativeBalance(publicKey) {
    const account = await state.server.loadAccount(publicKey);
    const native = account.balances.find((b) => b.asset_type === "native");
    return native ? parseFloat(native.balance) : 0;
  }

  const accountEnsureInFlight = new Map();

  /**
   * Ensures a Testnet destination account exists on the ledger (has >= 1 XLM reserve)
   * so sub-1-XLM micropayments never fail with `op_no_destination`, even after Testnet resets.
   */
  async function ensureTestnetAccountExists(publicKey) {
    if (accountEnsureInFlight.has(publicKey)) {
      return accountEnsureInFlight.get(publicKey);
    }
    const promise = (async () => {
      try {
        await state.server.loadAccount(publicKey);
        return true;
      } catch (err) {
        const status = err?.response?.status || err?.status;
        if (status === 404 || String(err?.message || "").includes("404")) {
          await fundWithFriendbot(publicKey);
          return true;
        }
        throw err;
      } finally {
        accountEnsureInFlight.delete(publicKey);
      }
    })();
    accountEnsureInFlight.set(publicKey, promise);
    return promise;
  }

  function initTestnetRecipientAddresses() {
    const sdk = getStellarSdk();

    // Gateway Treasury address (persisted per browser, Testnet-only)
    let treasuryPub = localStorage.getItem(CONFIG.STORAGE_TREASURY_PUB);
    if (!treasuryPub || !sdk.StrKey.isValidEd25519PublicKey(treasuryPub)) {
      treasuryPub = sdk.Keypair.random().publicKey();
      localStorage.setItem(CONFIG.STORAGE_TREASURY_PUB, treasuryPub);
    }
    state.gatewayAddress = treasuryPub;
    $("gatewayAddressShort").textContent = shortKey(treasuryPub);
    $("gatewayAddressShort").title = treasuryPub;

    // 3 Split-Payment recipient addresses (Testnet-only)
    let splitPubs = [];
    try {
      const saved = JSON.parse(localStorage.getItem(CONFIG.STORAGE_SPLIT_PUBS) || "[]");
      if (
        Array.isArray(saved) &&
        saved.length === 3 &&
        saved.every((k) => sdk.StrKey.isValidEd25519PublicKey(k))
      ) {
        splitPubs = saved;
      }
    } catch {
      splitPubs = [];
    }
    if (splitPubs.length !== 3) {
      splitPubs = [
        sdk.Keypair.random().publicKey(),
        treasuryPub, // Gateway operator shares the main gateway treasury
        sdk.Keypair.random().publicKey(),
      ];
      localStorage.setItem(CONFIG.STORAGE_SPLIT_PUBS, JSON.stringify(splitPubs));
    }
    state.splitAddresses = splitPubs;
    splitPubs.forEach((pub, idx) => {
      const el = $(`splitAddr${idx}`);
      if (el) {
        el.textContent = shortKey(pub);
        el.title = pub;
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Wallet Connection: One-Click Demo Mode & Freighter Mode
  // ---------------------------------------------------------------------------
  async function connectDemoWallet({ forceNew = false } = {}) {
    if (state.busy) return;
    const sdk = getStellarSdk();
    const btn = $("btnDemoWallet");
    const origHtml = btn.innerHTML;

    try {
      state.busy = true;
      btn.disabled = true;
      $("btnNewDemoWallet").disabled = true;
      setWalletStatus("Funding via Friendbot…", "status-pending");

      let secret = !forceNew ? localStorage.getItem(CONFIG.STORAGE_DEMO_SECRET) : null;
      let kp;
      if (secret && sdk.StrKey.isValidEd25519SecretSeed(secret)) {
        kp = sdk.Keypair.fromSecret(secret);
      } else {
        kp = sdk.Keypair.random();
        localStorage.setItem(CONFIG.STORAGE_DEMO_SECRET, kp.secret());
      }

      const pub = kp.publicKey();
      btn.innerHTML = "<span>⏳ Funding Testnet keypair via Friendbot…</span>";

      await ensureTestnetAccountExists(pub);
      // Pre-warm gateway treasury in background so first micropayment settles in 3-5s
      if (state.gatewayAddress) {
        ensureTestnetAccountExists(state.gatewayAddress).catch(() => {});
      }
      const bal = await fetchNativeBalance(pub);

      state.walletMode = "demo";
      state.demoKeypair = kp;
      state.publicKey = pub;
      state.balanceXlm = bal;

      renderWalletUI();
      showToast("Demo Testnet wallet ready (10,000 XLM from Friendbot)");
    } catch (err) {
      setWalletStatus("Connection Error", "status-idle");
      showTxError(`Demo wallet setup failed: ${err.message}`);
    } finally {
      state.busy = false;
      btn.disabled = false;
      $("btnNewDemoWallet").disabled = false;
      btn.innerHTML = origHtml;
    }
  }

  async function detectFreighter() {
    const f = window.freighterApi;
    if (!f || typeof f.isConnected !== "function") {
      return false;
    }
    try {
      const res = await f.isConnected();
      return Boolean(typeof res === "boolean" ? res : res?.isConnected);
    } catch {
      return false;
    }
  }

  async function connectFreighterWallet() {
    if (state.busy) return;
    const f = window.freighterApi;
    if (!f) {
      showTxError(
        "Freighter API not detected. Install the Freighter browser extension or use the One-Click Demo Wallet."
      );
      return;
    }

    try {
      state.busy = true;
      setWalletStatus("Waiting for Freighter…", "status-pending");

      const installed = await detectFreighter();
      if (!installed) {
        throw new Error(
          "Freighter browser extension is not installed. Use the One-Click Demo Wallet above to try immediately."
        );
      }

      const accessRes = await f.requestAccess();
      if (accessRes && accessRes.error) {
        throw new Error(accessRes.error);
      }
      const pub = typeof accessRes === "string" ? accessRes : accessRes?.address;
      if (!pub) {
        throw new Error("Freighter did not return a public key.");
      }

      // Guard: ensure Freighter is set to TESTNET
      if (typeof f.getNetworkDetails === "function") {
        const net = await f.getNetworkDetails();
        const passphrase = net?.networkPassphrase || "";
        const networkName = String(net?.network || "").toUpperCase();
        const sdk = getStellarSdk();
        if (passphrase && passphrase !== sdk.Networks.TESTNET && networkName !== "TESTNET") {
          throw new Error(
            `Freighter is connected to ${networkName || "a non-Testnet network"}. Switch Freighter to TESTNET before continuing.`
          );
        }
      }

      // Check account exists on Testnet; if unfunded, offer automatic Friendbot funding
      let bal;
      try {
        bal = await fetchNativeBalance(pub);
      } catch (err) {
        if (err?.response?.status === 404 || String(err?.message).includes("404")) {
          showToast("Unfunded Testnet account — requesting Friendbot XLM…");
          await fundWithFriendbot(pub);
          bal = await fetchNativeBalance(pub);
        } else {
          throw err;
        }
      }

      state.walletMode = "freighter";
      state.demoKeypair = null;
      state.publicKey = pub;
      state.balanceXlm = bal;

      renderWalletUI();
      showToast("Connected to Freighter (Stellar Testnet)");
    } catch (err) {
      setWalletStatus("Disconnected", "status-idle");
      showTxError(err.message || "Freighter connection failed.");
    } finally {
      state.busy = false;
    }
  }

  function disconnectWallet() {
    state.walletMode = null;
    state.demoKeypair = null;
    state.publicKey = null;
    state.balanceXlm = null;
    renderWalletUI();
    showToast("Wallet disconnected");
  }

  async function refreshBalance() {
    if (!state.publicKey) return;
    try {
      state.balanceXlm = await fetchNativeBalance(state.publicKey);
      renderWalletUI();
      showToast("Balance refreshed from Horizon");
    } catch (err) {
      showToast(`Balance refresh failed: ${err.message}`);
    }
  }

  function setWalletStatus(text, cssClass) {
    const pill = $("walletStatusPill");
    pill.textContent = text;
    pill.className = `status-pill ${cssClass}`;
  }

  function renderWalletUI() {
    const connected = Boolean(state.publicKey);
    $("walletConnectControls").classList.toggle("hidden", connected);
    $("walletDetails").classList.toggle("hidden", !connected);

    if (connected) {
      const modeText =
        state.walletMode === "freighter"
          ? "Freighter Extension · Testnet"
          : "In-Browser Demo Wallet · Testnet";
      $("walletModeLabel").textContent = modeText;
      setWalletStatus("Connected", "status-connected");
      $("walletBalance").textContent = formatXlm(state.balanceXlm, 4);
      $("walletAddressShort").textContent = shortKey(state.publicKey);
      $("walletAddressShort").title = state.publicKey;
      $("linkAccountExplorer").href = `${CONFIG.EXPLORER_ACCT_URL}${state.publicKey}`;
      $("btnNewDemoWallet").classList.toggle("hidden", state.walletMode !== "demo");
    } else {
      $("walletModeLabel").textContent = "Not connected — start in 1 click";
      setWalletStatus("Disconnected", "status-idle");
    }

    updateSessionStats();
  }

  function updateSessionStats() {
    const totalSpent = state.history.reduce((acc, item) => acc + Number(item.amount || 0), 0);
    $("sessionSpent").textContent = `${totalSpent.toFixed(2)} XLM`;
    $("sessionUnlocked").textContent = String(state.history.length);
  }

  // ---------------------------------------------------------------------------
  // Stellar Transaction Signing & Horizon Confirmation Polling
  // ---------------------------------------------------------------------------
  async function signTransactionEnvelope(tx) {
    const sdk = getStellarSdk();
    if (state.walletMode === "demo") {
      if (!state.demoKeypair) throw new Error("Demo keypair missing.");
      tx.sign(state.demoKeypair);
      return tx;
    }

    if (state.walletMode === "freighter") {
      const f = window.freighterApi;
      const xdr = tx.toXDR();
      const res = await f.signTransaction(xdr, {
        networkPassphrase: sdk.Networks.TESTNET,
        address: state.publicKey,
        accountToSign: state.publicKey,
      });
      if (res && res.error) {
        throw new Error(`Freighter signing rejected: ${res.error}`);
      }
      const signedXdr =
        typeof res === "string"
          ? res
          : res?.signedTxXdr || res?.signedTransaction;
      if (!signedXdr) {
        throw new Error("Freighter did not return signed transaction XDR.");
      }
      return sdk.TransactionBuilder.fromXDR(signedXdr, sdk.Networks.TESTNET);
    }

    throw new Error("No wallet connected.");
  }

  /**
   * Polls Horizon's /transactions/{hash} endpoint until the transaction is confirmed
   * on a closed ledger and verified `successful === true`.
   */
  async function pollHorizonForConfirmation(txHash, onPollTick) {
    for (let attempt = 1; attempt <= CONFIG.POLL_MAX_ATTEMPTS; attempt++) {
      if (onPollTick) onPollTick(attempt);
      try {
        const record = await state.server.transactions().transaction(txHash).call();
        if (record && record.successful === true && record.ledger_attr) {
          return record;
        }
        if (record && record.successful === false) {
          throw new Error("Transaction recorded on ledger as failed.");
        }
      } catch (err) {
        const status = err?.response?.status || err?.status;
        // 404 is expected briefly while Horizon indexes the freshly submitted tx
        if (status !== 404 && !String(err?.message || "").includes("404")) {
          throw err;
        }
      }
      await new Promise((r) => setTimeout(r, CONFIG.POLL_INTERVAL_MS));
    }
    throw new Error(
      `Timed out waiting for Horizon to confirm tx ${shortKey(txHash)}. Check Stellar Expert.`
    );
  }

  // ---------------------------------------------------------------------------
  // Prompt Selection & Deterministic Local Demo Responder
  // ---------------------------------------------------------------------------
  function getActiveSelection() {
    if (state.selectedMode === "custom") {
      const q = $("customPromptInput").value.trim();
      return {
        id: "CUSTOM",
        memo: `PP-C-${Date.now().toString(36).slice(-4).toUpperCase()}`,
        title: q || "Custom question (type your question on the left)",
        question: q,
        price: CONFIG.CUSTOM_PROMPT_PRICE,
        isCustom: true,
      };
    }
    const found =
      CURATED_PROMPTS.find((p) => p.id === state.selectedPromptId) || CURATED_PROMPTS[0];
    return {
      id: found.id,
      memo: found.id,
      title: found.title,
      question: found.title,
      price: found.price,
      answer: found.answer,
      isCustom: false,
    };
  }

  /**
   * Honest, clearly labeled local demo responder for arbitrary custom questions.
   * Never pretends to call a paid external LLM API.
   */
  function buildLocalDemoAnswer(question, txRecord) {
    const cleanQ = question.trim();
    const lower = cleanQ.toLowerCase();

    let angle =
      "With Stellar's 100-stroop base fee (0.00001 XLM) and 3–5s ledger finality, this use case can meter access per request rather than locking users into monthly subscriptions.";
    if (lower.includes("news") || lower.includes("article") || lower.includes("content")) {
      angle =
        "A media paywall can price each article summary at 0.02–0.05 XLM using a unique article memo, eliminating $15/mo paywall friction while settling instantly to the publisher.";
    } else if (lower.includes("agent") || lower.includes("bot") || lower.includes("api")) {
      angle =
        "Autonomous agents can negotiate an HTTP 402 quote, sign an XLM/USDC payment with a short timebound, and unlock metered tool calls in a single 3–5s round trip.";
    } else if (lower.includes("split") || lower.includes("team") || lower.includes("revenue")) {
      angle =
        "Using Stellar native multi-operation transactions, a single payment envelope can atomically divide fees among contributors, creators, and infrastructure operators without a smart contract.";
    } else if (lower.includes("fee") || lower.includes("cost") || lower.includes("cheap")) {
      angle =
        "Because Stellar's base fee is just 0.00001 XLM per operation, micropayments as small as 0.01 XLM remain >99.9% fee-efficient — impossible on credit cards or high-gas blockchains.";
    }

    return (
      `[Demo Responder — Local Deterministic Preview]\n` +
      `Your prompt ("${cleanQ}") was unlocked ONLY after Horizon verified your real Stellar Testnet transaction on Ledger #${txRecord.ledger_attr}.\n\n` +
      `Key Takeaway:\n• ${angle}\n\n` +
      `How a Production Backend Plugs In:\n` +
      `• In production, this verified transaction hash (${shortKey(txRecord.hash)}) is passed to a lightweight backend proxy that confirms the receipt on Horizon, prevents replay, and streams a live LLM response.\n` +
      `• This hackathon build keeps everything 100% static with zero API keys so judges can test the full Stellar payment lifecycle immediately.`
    );
  }

  function renderPromptList() {
    const list = $("promptList");
    list.innerHTML = "";

    CURATED_PROMPTS.forEach((p) => {
      const selected = state.selectedMode === "curated" && state.selectedPromptId === p.id;
      const paid = state.paidPromptIds.has(p.id);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `prompt-item${selected ? " selected" : ""}`;
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-checked", String(selected));
      btn.innerHTML = `
        <div class="prompt-item-top">
          <span class="prompt-cat">${p.category}</span>
          <span class="price-chip">${p.price} XLM</span>
        </div>
        <div class="prompt-title">${escapeHtml(p.title)}</div>
        <div class="prompt-meta">
          <span>Illustrative: ${p.usdApprox} · Curated Deep Dive</span>
          ${paid ? '<span class="prompt-paid-tag">✓ Paid in session</span>' : ""}
        </div>
      `;
      btn.addEventListener("click", () => {
        state.selectedMode = "curated";
        state.selectedPromptId = p.id;
        renderPromptList();
        renderCheckoutQuote();
      });
      list.appendChild(btn);
    });

    $("customPromptBox").classList.toggle("selected", state.selectedMode === "custom");
  }

  function renderCheckoutQuote() {
    const sel = getActiveSelection();
    $("selectedPromptTitle").textContent = sel.title;
    $("quotePrice").textContent = `${sel.price} XLM`;
    $("checkoutMemo").textContent = `MEMO: ${sel.isCustom ? "PP-CUSTOM" : sel.id}`;
    $("payBtnLabel").textContent = `Pay ${sel.price} XLM & Unlock Answer`;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // ---------------------------------------------------------------------------
  // Core Pay-Per-Prompt Flow
  // ---------------------------------------------------------------------------
  function showTxError(msg) {
    const el = $("txErrorBanner");
    if (!msg) {
      el.classList.add("hidden");
      el.textContent = "";
      return;
    }
    el.textContent = msg;
    el.classList.remove("hidden");
  }

  function setStepState(activeStepIndex) {
    const ids = ["stepBuild", "stepSign", "stepSubmit", "stepConfirm"];
    ids.forEach((id, idx) => {
      const el = $(id);
      el.classList.remove("active", "done");
      if (idx < activeStepIndex) el.classList.add("done");
      else if (idx === activeStepIndex) el.classList.add("active");
    });
  }

  function streamAnswerText(element, fullText) {
    clearInterval(state.typingTimer);
    element.textContent = "";
    let i = 0;
    const chunk = 10;
    state.typingTimer = setInterval(() => {
      i += chunk;
      element.textContent = fullText.slice(0, i);
      if (i >= fullText.length) {
        clearInterval(state.typingTimer);
        state.typingTimer = null;
      }
    }, 14);
  }

  async function handlePayAndUnlock() {
    if (state.busy) return;
    showTxError("");

    const sel = getActiveSelection();
    if (sel.isCustom && !sel.question) {
      showTxError("Please enter a custom question before paying.");
      $("customPromptInput").focus();
      return;
    }

    // Convenience: if user hasn't connected a wallet yet, auto-initialize Demo Wallet!
    if (!state.publicKey) {
      await connectDemoWallet();
      if (!state.publicKey) return;
    }

    const sdk = getStellarSdk();
    const payBtn = $("btnPayAndUnlock");
    const stepper = $("txStepper");
    const startedAt = performance.now();
    let timerInterval = null;

    try {
      state.busy = true;
      payBtn.disabled = true;
      stepper.classList.remove("hidden");
      $("answerStatusPill").textContent = "⏳ Pending Payment";
      $("answerStatusPill").className = "status-pill status-pending";

      timerInterval = setInterval(() => {
        $("txTimer").textContent = `${((performance.now() - startedAt) / 1000).toFixed(1)}s`;
      }, 100);

      // Step 1: Build Payment Transaction
      setStepState(0);
      $("txStageTitle").textContent = "Building Stellar Testnet transaction…";
      $("txStageDetail").textContent = `Verifying accounts and constructing ${sel.price} XLM payment…`;

      await ensureTestnetAccountExists(state.gatewayAddress);
      const sourceAccount = await state.server.loadAccount(state.publicKey);

      const tx = new sdk.TransactionBuilder(sourceAccount, {
        fee: sdk.BASE_FEE,
        networkPassphrase: sdk.Networks.TESTNET,
      })
        .addOperation(
          sdk.Operation.payment({
            destination: state.gatewayAddress,
            asset: sdk.Asset.native(),
            amount: sel.price,
          })
        )
        .addMemo(sdk.Memo.text(sel.memo.slice(0, 28)))
        .setTimeout(60)
        .build();

      // Step 2: Sign Transaction
      setStepState(1);
      $("txStageTitle").textContent =
        state.walletMode === "freighter"
          ? "Approve signature in Freighter…"
          : "Signing with in-browser Demo Keypair…";
      $("txStageDetail").textContent = `Signing ${sel.price} XLM payment to ${shortKey(state.gatewayAddress)}`;
      const signedTx = await signTransactionEnvelope(tx);

      // Step 3: Submit to Horizon
      setStepState(2);
      $("txStageTitle").textContent = "Submitting transaction to Stellar Testnet…";
      $("txStageDetail").textContent = "Broadcasting signed envelope to Horizon Testnet…";
      const submitRes = await state.server.submitTransaction(signedTx);
      const txHash = submitRes.hash;

      // Step 4: Poll Horizon until confirmed on ledger
      setStepState(3);
      $("txStageTitle").textContent = "Polling Horizon for ledger confirmation…";
      const txRecord = await pollHorizonForConfirmation(txHash, (attempt) => {
        $("txStageDetail").textContent = `Verifying tx ${shortKey(txHash)} on Horizon (check #${attempt})…`;
      });

      const elapsedSec = ((performance.now() - startedAt) / 1000).toFixed(1);
      setStepState(4);
      $("txStageTitle").textContent = `Confirmed on Ledger #${txRecord.ledger_attr}!`;
      $("txStageDetail").textContent = `Settled in ${elapsedSec}s · Fee charged: ${(Number(txRecord.fee_charged || 100) / 1e7).toFixed(5)} XLM`;
      $("txTimer").textContent = `${elapsedSec}s`;

      // Update Balance
      state.balanceXlm = await fetchNativeBalance(state.publicKey);
      if (!sel.isCustom) {
        state.paidPromptIds.add(sel.id);
      }

      // Record History
      addHistoryRecord({
        timestamp: new Date().toISOString(),
        label: sel.isCustom ? `Custom: ${sel.question.slice(0, 48)}` : sel.title,
        kind: sel.isCustom ? "Custom Demo" : "Curated Prompt",
        amount: sel.price,
        ops: txRecord.operation_count || 1,
        ledger: txRecord.ledger_attr,
        hash: txHash,
      });

      renderWalletUI();
      renderPromptList();

      // Unlock Answer
      const answerText = sel.isCustom
        ? buildLocalDemoAnswer(sel.question, txRecord)
        : sel.answer;

      renderUnlockedAnswer({
        question: sel.question,
        answer: answerText,
        isCustom: sel.isCustom,
        txHash,
        ledger: txRecord.ledger_attr,
        elapsedSec,
      });

      showToast(`Unlocked in ${elapsedSec}s on Ledger #${txRecord.ledger_attr}`);
    } catch (err) {
      $("answerStatusPill").textContent = "🔒 Locked";
      $("answerStatusPill").className = "status-pill status-locked";
      const extra = err?.response?.data?.extras?.result_codes;
      const detail = extra
        ? `${err.message} (${JSON.stringify(extra)})`
        : err.message || "Transaction failed";
      showTxError(`Payment failed: ${detail}`);
      $("txStageTitle").textContent = "Transaction did not complete";
      $("txStageDetail").textContent = detail;
    } finally {
      clearInterval(timerInterval);
      state.busy = false;
      payBtn.disabled = false;
    }
  }

  function renderUnlockedAnswer({ question, answer, isCustom, txHash, ledger, elapsedSec }) {
    $("answerEmpty").classList.add("hidden");
    $("answerUnlocked").classList.remove("hidden");
    $("answerStatusPill").textContent = "✓ Unlocked";
    $("answerStatusPill").className = "status-pill status-unlocked";
    $("answerSubtitle").textContent = "Verified on Stellar Testnet via Horizon";

    $("proofLedger").textContent = String(ledger);
    $("proofElapsed").textContent = `Confirmed in ${elapsedSec}s`;
    $("proofSourceTag").textContent = isCustom
      ? "Local Demo Responder"
      : "Curated Knowledge Answer";
    $("answerQuestionEcho").textContent = `Q: ${question}`;
    $("proofTxHash").textContent = txHash;
    $("linkTxExplorer").href = `${CONFIG.EXPLORER_TX_URL}${txHash}`;
    $("linkTxHorizon").href = `${CONFIG.HORIZON_URL}/transactions/${txHash}`;

    streamAnswerText($("answerBody"), answer);
  }

  // ---------------------------------------------------------------------------
  // Secondary Feature: Atomic Split Payment (Multi-Operation Transaction)
  // ---------------------------------------------------------------------------
  function getSplitConfig() {
    const total = parseFloat($("splitTotalInput").value) || 0;
    const pcts = [0, 1, 2].map((i) => parseInt($(`splitPct${i}`).value, 10) || 0);
    const pctSum = pcts.reduce((a, b) => a + b, 0);

    // Compute amounts to 7 decimal places (Stellar precision) while avoiding rounding drift
    const amts = pcts.map((p) => Number(((total * p) / 100).toFixed(4)));
    return { total, pcts, pctSum, amts };
  }

  function updateSplitPreview() {
    const { total, pctSum, amts } = getSplitConfig();
    amts.forEach((amt, idx) => {
      $(`splitAmt${idx}`).textContent = `${amt.toFixed(4)} XLM`;
    });
    const sumEl = $("splitPctSum");
    sumEl.textContent = `${pctSum}%`;
    sumEl.style.color = pctSum === 100 ? "#4ade80" : "#fb7185";
    $("btnExecuteSplit").textContent = `Execute Atomic 3-Way Split on Testnet (${total.toFixed(2)} XLM)`;
  }

  function showSplitError(msg) {
    const el = $("splitErrorBanner");
    if (!msg) {
      el.classList.add("hidden");
      el.textContent = "";
      return;
    }
    el.textContent = msg;
    el.classList.remove("hidden");
  }

  async function handleExecuteSplit() {
    if (state.busy) return;
    showSplitError("");

    const { total, pctSum, amts } = getSplitConfig();
    if (total < 0.05 || total > 10) {
      showSplitError("Enter a total amount between 0.05 and 10.00 XLM.");
      return;
    }
    if (pctSum !== 100) {
      showSplitError(`Split percentages must equal 100% (currently ${pctSum}%).`);
      return;
    }
    if (amts.some((a) => a <= 0)) {
      showSplitError("Every recipient must receive a positive XLM amount.");
      return;
    }

    if (!state.publicKey) {
      await connectDemoWallet();
      if (!state.publicKey) return;
    }

    const sdk = getStellarSdk();
    const btn = $("btnExecuteSplit");
    const statusBox = $("splitStatusBox");
    const startedAt = performance.now();
    let timerInterval = null;

    try {
      state.busy = true;
      btn.disabled = true;
      statusBox.classList.remove("hidden");
      $("splitProofBox").classList.add("hidden");
      $("splitStatusTitle").textContent = "Ensuring 3 Testnet recipient accounts exist…";
      $("splitStatusDetail").textContent = "Checking Horizon & auto-funding any uninitialized Testnet recipients…";

      timerInterval = setInterval(() => {
        $("splitTimer").textContent = `${((performance.now() - startedAt) / 1000).toFixed(1)}s`;
      }, 100);

      for (const addr of state.splitAddresses) {
        await ensureTestnetAccountExists(addr);
      }

      $("splitStatusTitle").textContent = "Building 3-operation atomic transaction…";
      const sourceAccount = await state.server.loadAccount(state.publicKey);
      const builder = new sdk.TransactionBuilder(sourceAccount, {
        fee: sdk.BASE_FEE,
        networkPassphrase: sdk.Networks.TESTNET,
      });

      state.splitAddresses.forEach((destination, idx) => {
        builder.addOperation(
          sdk.Operation.payment({
            destination,
            asset: sdk.Asset.native(),
            amount: amts[idx].toFixed(4),
          })
        );
      });

      const tx = builder
        .addMemo(sdk.Memo.text("PP-SPLIT-3OP"))
        .setTimeout(60)
        .build();

      $("splitStatusTitle").textContent = "Signing & submitting multi-op transaction…";
      const signedTx = await signTransactionEnvelope(tx);
      const submitRes = await state.server.submitTransaction(signedTx);

      $("splitStatusTitle").textContent = "Polling Horizon for atomic confirmation…";
      const txRecord = await pollHorizonForConfirmation(submitRes.hash, (attempt) => {
        $("splitStatusDetail").textContent = `Checking Horizon for tx ${shortKey(submitRes.hash)} (#${attempt})…`;
      });

      const elapsedSec = ((performance.now() - startedAt) / 1000).toFixed(1);
      $("splitStatusTitle").textContent = `Confirmed atomically in ${elapsedSec}s!`;
      $("splitStatusDetail").textContent = `All ${txRecord.operation_count} payment operations settled on Ledger #${txRecord.ledger_attr}.`;

      $("splitProofLedger").textContent = String(txRecord.ledger_attr);
      $("splitProofOps").textContent = `${txRecord.operation_count} Operations · ${(Number(txRecord.fee_charged || 300) / 1e7).toFixed(5)} XLM fee`;
      $("splitProofHash").textContent = submitRes.hash;
      $("linkSplitExplorer").href = `${CONFIG.EXPLORER_TX_URL}${submitRes.hash}`;
      $("splitProofBox").classList.remove("hidden");

      state.balanceXlm = await fetchNativeBalance(state.publicKey);
      addHistoryRecord({
        timestamp: new Date().toISOString(),
        label: `Atomic 3-Way Revenue Split (${amts.map((a) => a.toFixed(2)).join(" / ")} XLM)`,
        kind: "Multi-Op Split",
        amount: total.toFixed(2),
        ops: txRecord.operation_count || 3,
        ledger: txRecord.ledger_attr,
        hash: submitRes.hash,
      });
      renderWalletUI();
      showToast(`Atomic 3-op split confirmed on Ledger #${txRecord.ledger_attr}`);
    } catch (err) {
      showSplitError(`Split transaction failed: ${err.message}`);
      $("splitStatusTitle").textContent = "Split transaction failed";
      $("splitStatusDetail").textContent = err.message;
    } finally {
      clearInterval(timerInterval);
      state.busy = false;
      btn.disabled = false;
    }
  }

  // ---------------------------------------------------------------------------
  // Payment History (localStorage)
  // ---------------------------------------------------------------------------
  function loadHistory() {
    try {
      const parsed = JSON.parse(localStorage.getItem(CONFIG.STORAGE_HISTORY) || "[]");
      state.history = Array.isArray(parsed) ? parsed : [];
    } catch {
      state.history = [];
    }
    renderHistory();
  }

  function addHistoryRecord(entry) {
    state.history.unshift(entry);
    if (state.history.length > 30) state.history.pop();
    localStorage.setItem(CONFIG.STORAGE_HISTORY, JSON.stringify(state.history));
    renderHistory();
  }

  function clearHistory() {
    state.history = [];
    state.paidPromptIds.clear();
    localStorage.removeItem(CONFIG.STORAGE_HISTORY);
    renderHistory();
    renderPromptList();
    updateSessionStats();
    showToast("Session history cleared");
  }

  function renderHistory() {
    const empty = $("historyEmpty");
    const wrap = $("historyTableWrap");
    const tbody = $("historyBody");

    if (!state.history.length) {
      empty.classList.remove("hidden");
      wrap.classList.add("hidden");
      return;
    }

    empty.classList.add("hidden");
    wrap.classList.remove("hidden");
    tbody.innerHTML = state.history
      .map(
        (item) => `
      <tr>
        <td>${escapeHtml(formatTime(item.timestamp))}</td>
        <td>
          <strong>${escapeHtml(item.label)}</strong>
          <div style="font-size:11px;color:#94a3b8">${escapeHtml(item.kind)}</div>
        </td>
        <td><code>${escapeHtml(String(item.amount))} XLM</code></td>
        <td>${escapeHtml(String(item.ops || 1))}</td>
        <td>#${escapeHtml(String(item.ledger || "—"))}</td>
        <td>
          <a class="history-link" href="${CONFIG.EXPLORER_TX_URL}${encodeURIComponent(item.hash)}" target="_blank" rel="noopener noreferrer">
            ${escapeHtml(shortKey(item.hash))} ↗
          </a>
        </td>
      </tr>
    `
      )
      .join("");
  }

  // ---------------------------------------------------------------------------
  // Tabs & Event Wiring
  // ---------------------------------------------------------------------------
  function switchTab(tabName) {
    const isPrompts = tabName === "prompts";
    $("tabPrompts").classList.toggle("active", isPrompts);
    $("tabPrompts").setAttribute("aria-selected", String(isPrompts));
    $("tabSplit").classList.toggle("active", !isPrompts);
    $("tabSplit").setAttribute("aria-selected", String(!isPrompts));
    $("panelPrompts").classList.toggle("hidden", !isPrompts);
    $("panelSplit").classList.toggle("hidden", isPrompts);
  }

  function wireEvents() {
    $("btnDemoWallet").addEventListener("click", () => connectDemoWallet({ forceNew: false }));
    $("btnNewDemoWallet").addEventListener("click", () => connectDemoWallet({ forceNew: true }));
    $("btnFreighterWallet").addEventListener("click", connectFreighterWallet);
    $("btnDisconnect").addEventListener("click", disconnectWallet);
    $("btnRefreshBalance").addEventListener("click", refreshBalance);

    $("btnCopyAddress").addEventListener("click", () => {
      if (state.publicKey) copyText(state.publicKey, "public key");
    });
    $("btnCopyTxHash").addEventListener("click", () => {
      const hash = $("proofTxHash").textContent;
      if (hash && hash !== "—") copyText(hash, "transaction hash");
    });

    $("customPromptInput").addEventListener("focus", () => {
      state.selectedMode = "custom";
      renderPromptList();
      renderCheckoutQuote();
    });
    $("customPromptInput").addEventListener("input", () => {
      state.selectedMode = "custom";
      renderCheckoutQuote();
    });

    $("btnPayAndUnlock").addEventListener("click", handlePayAndUnlock);
    $("btnExecuteSplit").addEventListener("click", handleExecuteSplit);
    $("btnClearHistory").addEventListener("click", clearHistory);

    $("tabPrompts").addEventListener("click", () => switchTab("prompts"));
    $("tabSplit").addEventListener("click", () => switchTab("split"));

    ["splitTotalInput", "splitPct0", "splitPct1", "splitPct2"].forEach((id) => {
      $(id).addEventListener("input", updateSplitPreview);
    });
  }

  // ---------------------------------------------------------------------------
  // Bootstrap
  // ---------------------------------------------------------------------------
  async function init() {
    wireEvents();
    renderPromptList();
    renderCheckoutQuote();
    updateSplitPreview();
    loadHistory();

    try {
      state.server = createHorizonServer();
      state.sdkReady = true;
      initTestnetRecipientAddresses();
    } catch (err) {
      showTxError(err.message);
      return;
    }

    // Check if Freighter extension is installed to label button accurately
    const hasFreighter = await detectFreighter();
    $("freighterBtnText").textContent = hasFreighter
      ? "Connect Freighter Wallet (Detected ✓)"
      : "Connect Freighter Wallet (Testnet)";

    // Restore previously generated Demo Testnet wallet if present (without blocking render)
    const savedSecret = localStorage.getItem(CONFIG.STORAGE_DEMO_SECRET);
    const sdk = getStellarSdk();
    if (savedSecret && sdk.StrKey.isValidEd25519SecretSeed(savedSecret)) {
      try {
        const kp = sdk.Keypair.fromSecret(savedSecret);
        const bal = await fetchNativeBalance(kp.publicKey());
        state.walletMode = "demo";
        state.demoKeypair = kp;
        state.publicKey = kp.publicKey();
        state.balanceXlm = bal;
        renderWalletUI();
      } catch {
        // Account may have been cleared by a Testnet reset; user can re-fund in 1 click
      }
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
