// MailGate site actions. Pure browser DNS reads over DNS-over-HTTPS.
// No server, no credentials, no writes.

const DOH = [
  { name: "cloudflare", url: "https://cloudflare-dns.com/dns-query" },
  { name: "google", url: "https://dns.google/resolve" },
];

async function doh(type, name) {
  const errors = [];
  for (const resolver of DOH) {
    const u = new URL(resolver.url);
    u.searchParams.set("name", name);
    u.searchParams.set("type", type);
    try {
      const res = await fetch(u, { headers: { accept: "application/dns-json" }, cache: "no-store" });
      if (!res.ok) { errors.push(`${resolver.name}: HTTP ${res.status}`); continue; }
      const data = await res.json();
      return { resolver: resolver.name, status: data.Status, answers: data.Answer || [], authority: data.Authority || [], errors };
    } catch (e) {
      errors.push(`${resolver.name}: ${e.message}`);
    }
  }
  return { resolver: null, status: null, answers: [], authority: [], errors };
}

function rrset(res, type) {
  return res.answers.filter((a) => a.type === type).map((a) => String(a.data).replace(/^"|"$/g, ""));
}

function normaliseDomain(input) {
  let d = String(input || "").trim().toLowerCase();
  if (d.includes("@")) d = d.split("@").pop();
  d = d.replace(/^https?:\/\//, "").replace(/^\/\//, "");
  d = d.split("/")[0].split("?")[0].split(":")[0];
  d = d.replace(/\.$/, "");
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(d)) {
    throw new Error("That is not a bare domain name. Give me something like example.com.");
  }
  return d;
}

export async function checkDomain(rawDomain) {
  const domain = normaliseDomain(rawDomain);
  const started = Date.now();

  const [mx, a, spf, dmarc] = await Promise.all([
    doh("MX", domain),
    doh("A", domain),
    doh("TXT", domain),
    doh("TXT", `_dmarc.${domain}`),
  ]);

  if (!mx.resolver && !a.resolver) {
    return {
      domain,
      verdict: "DNS_ERROR",
      reason: "Every DNS-over-HTTPS resolver failed, so nothing was read. This is not a statement about the domain.",
      resolverErrors: mx.errors,
      checkedAt: new Date().toISOString(),
    };
  }

  const nullMx = rrset(mx, 15).some((r) => r.trim() === "0 ." || r.trim() === ". ");
  const mxHosts = rrset(mx, 15).map((r) => {
    const parts = r.split(/\s+/);
    return { priority: Number(parts[0]), host: parts.slice(1).join(" ") };
  }).filter((r) => r.host);
  const aRecords = rrset(a, 1);
  const txt = rrset(spf, 16);
  const spfRecord = txt.find((t) => /^v=spf1/i.test(t)) || null;
  const dmarcTxt = rrset(dmarc, 16);
  const dmarcRecord = dmarcTxt.find((t) => /^v=DMARC1/i.test(t)) || null;

  let verdict;
  let reason;
  if (mx.status === 3 || a.status === 3) {
    verdict = "NXDOMAIN";
    reason = "The domain does not exist in DNS, so no address at it can receive mail.";
  } else if (nullMx) {
    verdict = "NULL_MX";
    reason = "The domain publishes a null MX record (0 .), the standard way to say it accepts no mail at all. Do not send.";
  } else if (mxHosts.length > 0) {
    verdict = "DELIVERABLE";
    reason = `The domain publishes ${mxHosts.length} MX record${mxHosts.length === 1 ? "" : "s"}, so a send can be delivered. This does not prove the mailbox exists.`;
  } else if (aRecords.length > 0) {
    verdict = "NO_MX";
    reason = "The domain resolves to a web address but publishes no MX record. Mail falls back to that address, the server never speaks SMTP, and the sender retries for days instead of getting a clean bounce. Do not send.";
  } else {
    verdict = "NO_MX";
    reason = "No MX record and no address record. Nothing here can receive mail. Do not send.";
  }

  return {
    domain,
    verdict,
    reason,
    mx: mxHosts,
    a: aRecords,
    spf: spfRecord,
    dmarc: dmarcRecord,
    resolvers: { mx: mx.resolver, a: a.resolver, spf: spf.resolver, dmarc: dmarc.resolver },
    latencyMs: Date.now() - started,
    checkedAt: new Date().toISOString(),
    doesNotProve: [
      "that a specific mailbox exists",
      "that a person reads the address",
      "that the receiving server will not filter the message as spam",
    ],
  };
}

export function registerActions(actions) {
  actions.register({
    name: "check_domain",
    description: "Reads live DNS for a domain (MX, A, SPF, DMARC) and returns a verdict on whether email can land there.",
    inputSchema: {
      type: "object",
      properties: {
        domain: { type: "string", minLength: 3, maxLength: 253, title: "Domain", description: "A bare domain name, for example example.com" },
      },
      required: ["domain"],
    },
    outputSchema: {
      type: "object",
      properties: {
        domain: { type: "string" },
        verdict: { type: "string" },
        reason: { type: "string" },
        latencyMs: { type: "integer" },
      },
      required: ["domain", "verdict", "reason"],
    },
    effect: "read",
    availability: "bridge",
    callerOrigins: ["*"],
    timeoutMs: 25000,
    async execute(values) {
      return checkDomain(values.domain);
    },
  });
}
