// Warrior or Worrier: reads one SNP through the Haplotype Wallet connect.js button.

// ---- Config: prod by default, ?env=stage for the stage Wallet. ----
const ENV =
  new URLSearchParams(location.search).get("env") === "stage" ? "stage" : "prod";
const SETTINGS = {
  stage: {
    script: "https://stage.haplotype.ai/connect/v1.js",
    clientId: "client_01M9C0ZCM2TP12SNQ54J6SCYJ8",
    wallet: "https://stage.haplotype.ai",
  },
  prod: {
    script: "https://www.haplotype.ai/connect/v1.js",
    clientId: "client_01M9CWS786A1QE3XE4BSAKD68E",
    wallet: "https://www.haplotype.ai",
  },
}[ENV];
// ---------------------------------------------------------------------------

const FEATURED = "rs4680";
const REASONS = {
  not_snp_array:
    "Your Wallet holds a VCF file (whole genome or exome). This page reads raw calls from consumer chip files, such as 23andMe or AncestryDNA, only.",
  uploaded_before_raw_calls:
    "Your file was uploaded before the Wallet started keeping raw chip calls on 2 December 2026. Upload it again in your Wallet and come back.",
  processing_failed:
    "The Wallet could not process your file. Try uploading it again in your Wallet.",
  not_loaded:
    "The Wallet could not read individual calls from your file. It may not be a chip file the Wallet recognises.",
};
const STAGES = {
  uploaded: "File received",
  genotyped: "Calls loaded",
  processed: "Processing finished",
};

const $ = (sel) => document.querySelector(sel);
const statusEl = $("#status");
const stepsEl = $("#steps");
const connectEl = $("#connect");
const readBtn = $("#read");
const rsidInput = $("#rsid");
const greetEl = $("#greeting");

let wallet = null;
let busy = false;
let ticker = null;

/** Tiny element builder: h("p", {class: "x"}, "text", child). Strings are text, never HTML. */
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(typeof c === "string" || typeof c === "number" ? String(c) : c);
  }
  return el;
}

function normalizeRsid(raw) {
  const m = String(raw).trim().toLowerCase().match(/^(?:rs)?(\d{1,10})$/);
  return m ? `rs${m[1]}` : null;
}

function currentRsid() {
  return normalizeRsid(rsidInput.value) || FEATURED;
}

// ---- Views -----------------------------------------------------------------

function setSteps(active, note) {
  if (active == null) {
    stepsEl.hidden = true;
    return;
  }
  stepsEl.hidden = false;
  stepsEl.querySelectorAll("li").forEach((li, i) => {
    li.dataset.state = i < active ? "done" : i === active ? "active" : "todo";
  });
  stepsEl.querySelector('[data-step="read"] .step-label').textContent =
    `Reading ${currentRsid()}`;
  stepsEl.querySelector('[data-step="read"] .step-note').textContent = note || "";
}

function show(view, { steps = null, note = "", connect = !wallet } = {}) {
  clearInterval(ticker);
  setSteps(steps, note);
  connectEl.hidden = !connect;
  readBtn.hidden = !wallet;
  readBtn.disabled = busy;
  document.body.dataset.connected = wallet ? "yes" : "no";
  statusEl.replaceChildren(view || "");
}

function notice(kind, title, body, ...actions) {
  return h(
    "div",
    { class: `notice notice--${kind}` },
    h("p", { class: "notice-title" }, title),
    body ? h("p", {}, body) : null,
    actions.length ? h("div", { class: "notice-actions" }, actions) : null,
  );
}

function walletLink(label = "Open your Wallet") {
  return h("a", { class: "link-btn", href: `${SETTINGS.wallet}/app/`, target: "_blank", rel: "noopener" }, label);
}

function retryButton(label = "Try again") {
  return h("button", { type: "button", class: "btn btn--ghost", onclick: retry }, label);
}

function showIdle() {
  show(
    h(
      "p",
      { class: "hint" },
      "New here? Sign up in the popup and drop in a 23andMe or AncestryDNA file. Your result shows up here seconds later.",
    ),
  );
}

function showPopup() {
  show(
    notice(
      "wait",
      "Finish in the Haplotype Wallet window",
      "Sign in, or sign up and add your raw DNA file. This page waits for you. No window? Allow popups for this site and press the button again.",
    ),
    { steps: 0 },
  );
}

function showReading(stage) {
  const label = STAGES[stage];
  show(
    notice("wait", `Reading ${currentRsid()} from your DNA`, label ? `${label}. Asking the Wallet for one SNP.` : "Asking the Wallet for one SNP."),
    { steps: 2, note: label || "" },
  );
}

function showPending() {
  const start = Date.now();
  const clock = h("span", { class: "clock" }, "0 s");
  show(
    notice(
      "wait",
      "Almost there",
      "Your file just arrived. The Wallet is loading its calls.",
      h("p", { class: "muted" }, "Waiting ", clock),
    ),
    { steps: 2, note: "Loading your file" },
  );
  ticker = setInterval(() => {
    clock.textContent = `${Math.round((Date.now() - start) / 1000)} s`;
  }, 1000);
}

// ---- Results ---------------------------------------------------------------

const COMPLEMENT = { A: "T", T: "A", C: "G", G: "C" };

/** Copies of the A allele at rs4680 (0, 1, 2), or null when the call cannot be read. */
function comtDosage(item) {
  const v = (item.variants || []).find(
    (p) => p.reference === "G" && p.alternates?.length === 1 && p.alternates[0] === "A",
  );
  if (v && Number.isInteger(v.dosage)) return v.dosage;
  // Fall back to the file's call. rs4680 is G/A, not palindromic, so a C/T call is the other strand.
  const g = (item.genotype || "").toUpperCase();
  if (!/^[ACGT]{2}$/.test(g)) return null;
  const plus = [...g].map((b) => (b === "C" || b === "T" ? COMPLEMENT[b] : b));
  if (!plus.every((b) => b === "A" || b === "G")) return null;
  return plus.filter((b) => b === "A").length;
}

const COMT = [
  {
    key: "warrior",
    genotype: "GG",
    title: "Warrior",
    protein: "Val/Val",
    body: "Both your copies of COMT have valine at position 158. That version of the enzyme works faster, so dopamine is cleared from the front of the brain more quickly. In the model, that suits pressure and stress, at some cost to working memory when things are calm.",
  },
  {
    key: "between",
    genotype: "AG",
    title: "A bit of both",
    protein: "Val/Met",
    body: "You have one valine copy and one methionine copy, so your enzyme sits in the middle. This is the most common result: roughly half of people of European ancestry have it, and the share varies by ancestry.",
  },
  {
    key: "worrier",
    genotype: "AA",
    title: "Worrier",
    protein: "Met/Met",
    body: "Both your copies have methionine at position 158. That version is slower, so dopamine lingers longer. In the model, that suits focus and memory when things are calm, with more sensitivity to stress and pain.",
  },
];

function placement(item) {
  const v = item.variants?.[0];
  if (!v) return h("p", { class: "muted" }, "dbSNP lists no GRCh38 placement for this rsID.");
  return h(
    "dl",
    { class: "raw" },
    h("div", {}, h("dt", {}, "Chromosome"), h("dd", {}, v.chromosome.replace(/^chr/, ""))),
    h("div", {}, h("dt", {}, "Position (GRCh38)"), h("dd", {}, v.position.toLocaleString("en-US"))),
    h("div", {}, h("dt", {}, "Ref / alt"), h("dd", {}, `${v.reference} / ${v.alternates.join(", ") || "none"}`)),
    h("div", {}, h("dt", {}, "Alt copies"), h("dd", {}, v.dosage == null ? "unknown" : String(v.dosage))),
  );
}

function letters(genotype) {
  return h("span", { class: "genotype", "aria-label": `Genotype ${[...genotype].join(" ")}` }, [...genotype].map((b) => h("span", { "aria-hidden": "true" }, b)));
}

function comtResult(item, dosage) {
  const r = COMT[dosage];
  return h(
    "article",
    { class: `result result--${r.key}`, tabindex: "-1" },
    h("p", { class: "kicker" }, "Your COMT rs4680 call"),
    h("div", { class: "result-head" }, letters(r.genotype), h("div", {}, h("h3", {}, r.title), h("p", { class: "protein" }, r.protein))),
    h(
      "ol",
      { class: "scale", "aria-label": "Where you sit on the scale" },
      COMT.map((c, i) =>
        h(
          "li",
          { class: `scale-stop scale-stop--${c.key}`, "aria-current": i === dosage ? "true" : false },
          h("span", { class: "scale-gt" }, c.genotype),
          h("span", { class: "scale-name" }, c.title),
        ),
      ),
    ),
    h("p", {}, r.body),
    h("p", { class: "caveat" }, "One gene among many, with a small effect that depends on context. Not a diagnosis. ", h("a", { href: "#limits" }, "Read the limits")),
    h("details", {}, h("summary", {}, `Raw call: ${item.genotype ?? "no call"}`), placement(item)),
  );
}

function rawResult(item) {
  return h(
    "article",
    { class: "result result--raw", tabindex: "-1" },
    h("p", { class: "kicker" }, `Your ${item.rs_id} call`),
    h("div", { class: "result-head" }, item.genotype ? letters(item.genotype) : h("span", { class: "genotype genotype--none" }, "no call"), h("div", {}, h("h3", {}, item.genotype ? "As your file reports it" : "Your file has no call here"))),
    placement(item),
    h("p", { class: "caveat" }, "This page interprets rs4680 only. Other SNPs show the file's own call, on the strand the file uses, without interpretation."),
  );
}

function showResult(result, rsid) {
  const item = (result.items || []).find((i) => i.rs_id === rsid);
  if (!item) {
    show(
      notice(
        "info",
        `${rsid} is not on your chip`,
        "Your file does not include this SNP. Chips test about 600,000 of the millions of known SNPs, and each chip version picks a different set. Try another rsID.",
      ),
    );
    return;
  }
  const dosage = rsid === FEATURED ? comtDosage(item) : null;
  const view = dosage == null ? rawResult(item) : comtResult(item, dosage);
  show(view);
  view.focus({ preventScroll: true });
}

// ---- Flow ------------------------------------------------------------------

async function lookup() {
  const rsid = normalizeRsid(rsidInput.value);
  if (!rsid) {
    rsidInput.setAttribute("aria-invalid", "true");
    rsidInput.focus();
    return;
  }
  rsidInput.value = rsid;
  busy = true;
  try {
    showReading();
    let result = await wallet.getSnps([rsid]);
    if (result?.status === "pending") {
      showPending();
      result = await wallet.getSnps([rsid], { wait: true });
    }
    busy = false;
    if (result?.status === "unavailable") showUnavailable(result.reason, result.message);
    else if (result?.status === "ready") showResult(result, rsid);
    else showError({ message: "The Wallet answered in a way this page does not understand." });
  } catch (e) {
    busy = false;
    handleError(e);
  }
}

function showUnavailable(reason, message) {
  show(notice("warn", "This file can't be read here", REASONS[reason] || message || "The Wallet has no raw calls for this file.", walletLink()));
}

function showError(e) {
  show(notice("error", "Something went wrong", e?.message || "Unknown error.", retryButton()));
}

function handleError(e) {
  busy = false;
  const code = e?.code || "";
  const reason = e?.reason || (REASONS[code] ? code : null);
  if (reason) return showUnavailable(reason, e.message);
  switch (code) {
    case "waitlisted":
      return show(
        notice("info", "You're on the waitlist", "Your Haplotype Wallet account is waiting for approval. We'll email you when it is ready, then come back and press the button again."),
      );
    case "cancelled":
      return showCancelled();
    case "popup_blocked":
      return show(notice("warn", "Your browser blocked the Wallet window", "Allow popups for this site, then press the button again."));
    case "token_expired":
      wallet = null;
      greetEl.hidden = true;
      return show(notice("info", "Your session ended", "For safety the connection lasts 15 minutes. Connect again to read another SNP."));
    case "timeout":
      return show(notice("warn", "This is taking longer than expected", "Your file is still on its way. Try again in a minute.", retryButton()));
    default:
      return showError(e);
  }
}

function showCancelled() {
  show(notice("info", "No problem", "You closed the Wallet window. Press the button whenever you're ready."));
}

function retry() {
  if (wallet) lookup();
  else {
    showIdle();
    connectEl.querySelector("button, a")?.focus();
  }
}

function greet(user) {
  const who = user?.name || user?.email;
  if (!who) return;
  greetEl.textContent = `Hi, ${user.name ? user.name.split(" ")[0] : who}`;
  greetEl.title = user.email || "";
  greetEl.hidden = false;
}

function mount(HaplotypeConnect) {
  HaplotypeConnect.button("#connect-button", {
    clientId: SETTINGS.clientId,
    env: ENV,
    require: "uploaded",
    scopes: ["samples:read", "variants:read"],
    onProgress: (p) => {
      if (p?.user) greet(p.user);
      if (STAGES[p?.stage]) showReading(p.stage);
    },
    onConnect: (w) => {
      wallet = w;
      greet(w.user);
      lookup();
    },
    onError: handleError,
    onCancel: showCancelled,
  });
}

// ---- Wiring ----------------------------------------------------------------

$("#lookup").addEventListener("submit", (e) => {
  e.preventDefault();
  if (busy) return;
  if (wallet) return lookup();
  // Not connected yet: the connect button is the next step.
  const rsid = normalizeRsid(rsidInput.value);
  if (!rsid) return rsidInput.setAttribute("aria-invalid", "true");
  rsidInput.value = rsid;
  connectEl.querySelector("button, a")?.focus();
});
rsidInput.addEventListener("input", () => rsidInput.removeAttribute("aria-invalid"));
document.querySelectorAll("[data-rsid]").forEach((chip) =>
  chip.addEventListener("click", () => {
    rsidInput.value = chip.dataset.rsid;
    rsidInput.removeAttribute("aria-invalid");
    if (wallet && !busy) lookup();
    else rsidInput.focus();
  }),
);
// The click that opens the Wallet window. connect.js reports nothing until the window
// closes, so the page shows its own "finish in the window" state. Any click inside the
// container counts, in case the button lives in a shadow root.
$("#connect-button").addEventListener("click", () => {
  if (!wallet && !busy) showPopup();
});

const params = new URLSearchParams(location.search);
if (params.has("code") && params.has("state")) document.body.dataset.callback = "yes";

const mock = params.get("mock");
if (mock) {
  document.body.dataset.mock = mock;
  mount(createMock(mock, params.get("reason") || "not_snp_array"));
} else {
  const s = document.createElement("script");
  s.src = SETTINGS.script;
  s.onload = () => mount(window.HaplotypeConnect);
  s.onerror = () =>
    show(notice("error", "Couldn't load the Haplotype Wallet button", "Check your connection and reload the page.", h("button", { type: "button", class: "btn btn--ghost", onclick: () => location.reload() }, "Reload")), { connect: false });
  document.head.append(s);
}
showIdle();

// ---- Mock (only with ?mock=...) ---------------------------------------------
// Scenarios: new, ready, worrier, between, pending, notfound, unavailable (&reason=...),
// waitlisted, cancelled, blocked, error, expired. All data is fake.

function createMock(scenario, reason) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const dosage = { ready: 0, warrior: 0, new: 1, between: 1, pending: 1, worrier: 2 }[scenario] ?? 0;
  const user = { id: "user_mock", email: "mock.user@example.com", name: scenario === "new" ? null : "Mock User" };
  let pendingCalls = scenario === "new" ? 1 : scenario === "pending" ? 1 : 0;

  function answer(rsids) {
    const base = { sample_id: "mock-sample-0000", readiness: "uploaded", message: "Mock answer.", items: [], not_found: [] };
    if (scenario === "unavailable") return { ...base, status: "unavailable", reason };
    if (pendingCalls > 0) return { ...base, status: "pending" };
    for (const rs of rsids) {
      if (scenario === "notfound") base.not_found.push(rs);
      else if (rs === FEATURED)
        base.items.push({ rs_id: rs, genotype: ["GG", "AG", "AA"][dosage], variants: [{ chromosome: "chr22", position: 19963748, reference: "G", alternates: ["A"], dosage }] });
      else base.items.push({ rs_id: rs, genotype: "TT", variants: [{ chromosome: "chr0", position: 123456, reference: "C", alternates: ["T"], dosage: 2 }] });
    }
    return { ...base, status: "ready" };
  }

  return {
    button(selector, opts) {
      const btn = h("button", { type: "button", class: "mock-connect" }, h("span", { class: "mock-glyph", "aria-hidden": "true" }), "Connect Haplotype Wallet");
      document.querySelector(selector).append(btn);
      btn.addEventListener("click", async () => {
        btn.disabled = true;
        await sleep(scenario === "new" ? 2500 : 1200);
        btn.disabled = false;
        const fail = (code, message) => Object.assign(new Error(message), { code });
        if (scenario === "cancelled") return opts.onCancel();
        if (scenario === "waitlisted") return opts.onError(fail("waitlisted", "Waitlisted."));
        if (scenario === "blocked") return opts.onError(fail("popup_blocked", "Popup blocked."));
        if (scenario === "error") return opts.onError(fail("token_exchange_failed", "The sign-in could not be completed. Please try again."));
        opts.onProgress({ stage: "uploaded", sample_id: "mock-sample-0000" });
        await sleep(900);
        opts.onConnect({
          user,
          listSamples: async () => [],
          getSnps: async (rsids, { wait } = {}) => {
            await sleep(700);
            if (scenario === "expired") throw fail("token_expired", "Expired.");
            if (wait && pendingCalls > 0) {
              await sleep(scenario === "pending" ? 8000 : 3500);
              pendingCalls = 0;
            }
            return answer(rsids);
          },
        });
      });
    },
  };
}
