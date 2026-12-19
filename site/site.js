// MailGate: a keyless check panel. The DNS read needs no model and no key.
import { checkDomain } from "./js/site-actions.js";

const VERDICT_STYLE = {
  DELIVERABLE: { color: "#065f46", bg: "#d1fae5", label: "Mail can land" },
  NULL_MX:     { color: "#7f1d1d", bg: "#fee2e2", label: "Accepts no mail at all" },
  NO_MX:       { color: "#7f1d1d", bg: "#fee2e2", label: "No mail server" },
  NXDOMAIN:    { color: "#7f1d1d", bg: "#fee2e2", label: "Domain does not exist" },
  DNS_ERROR:   { color: "#78350f", bg: "#fef3c7", label: "Lookup failed" },
};

function el(tag, attrs = {}, text) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (text != null) n.textContent = text;
  return n;
}

function buildPanel() {
  const wrap = el("section", { id: "mailgate-panel", style: "margin:14px 0 6px;padding:14px 16px;border:1px solid #cbd5e1;border-radius:12px;background:#f8fafc;font-family:ui-sans-serif,system-ui,sans-serif" });
  wrap.append(el("h2", { style: "margin:0 0 4px;font-size:16px" }, "Check a domain before an agent sends to it"));
  wrap.append(el("p", { style: "margin:0 0 10px;font-size:13px;color:#475569" },
    "Live MX, A, SPF and DMARC read over DNS in this browser. No key, no account, nothing sent to MailGate."));

  const row = el("div", { style: "display:flex;gap:8px;flex-wrap:wrap" });
  const input = el("input", { type: "text", placeholder: "example.com or someone@example.com", "aria-label": "Domain to check", style: "flex:1;min-width:240px;padding:9px 11px;border:1px solid #94a3b8;border-radius:8px;font-size:14px" });
  const btn = el("button", { type: "button", style: "padding:9px 16px;border:0;border-radius:8px;background:#0ea5e9;color:#fff;font-size:14px;cursor:pointer" }, "Check");
  row.append(input, btn);
  wrap.append(row);
  const out = el("div", { id: "mailgate-result", style: "margin-top:12px;font-size:13px;line-height:1.5" });
  wrap.append(out);

  async function run() {
    const value = input.value.trim();
    if (!value) { out.textContent = "Give me a domain first."; return; }
    btn.disabled = true; btn.textContent = "Reading DNS..."; out.textContent = "";
    try {
      const r = await checkDomain(value);
      const s = VERDICT_STYLE[r.verdict] || { color: "#334155", bg: "#e2e8f0", label: r.verdict };
      out.innerHTML = "";
      const badge = el("div", { style: `display:inline-block;padding:4px 10px;border-radius:999px;font-weight:600;color:${s.color};background:${s.bg}` }, `${r.verdict} · ${s.label}`);
      out.append(badge);
      out.append(el("p", { style: "margin:8px 0 6px" }, r.reason));
      const facts = el("ul", { style: "margin:0;padding-left:18px;color:#334155" });
      const mx = (r.mx || []).map((m) => `${m.priority} ${m.host}`).join(", ") || "none";
      facts.append(el("li", {}, `MX: ${mx}`));
      facts.append(el("li", {}, `A: ${(r.a || []).join(", ") || "none"}`));
      facts.append(el("li", {}, `SPF: ${r.spf || "none"}`));
      facts.append(el("li", {}, `DMARC: ${r.dmarc || "none"}`));
      facts.append(el("li", {}, `Read in ${r.latencyMs} ms via ${(r.resolvers && r.resolvers.mx) || "DNS"}`));
      out.append(facts);
      if (r.doesNotProve) out.append(el("p", { style: "margin:8px 0 0;color:#64748b" }, "This does not prove " + r.doesNotProve.join(", ") + "."));
    } catch (e) {
      out.textContent = e.message;
    } finally {
      btn.disabled = false; btn.textContent = "Check";
    }
  }
  btn.addEventListener("click", run);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") run(); });
  return wrap;
}

export function customize({ root }) {
  if (!root || document.getElementById("mailgate-panel")) return;
  const panel = buildPanel();
  root.prepend(panel);
}
