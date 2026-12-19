# MailGate

A pre-send gate for agent email. Before an agent writes to an address, MailGate reads the domain's live DNS in the visitor's browser and says whether mail can land there at all.

Open Agentic Web Challenge entry, built to the [minimum viable specification](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/worldwide_agentic_web_mvp_spec.md) (MVP Profile 0.3).

## Why

An email to a domain with no MX record does not bounce. The sending server falls back to the domain's A record, connects to a web server that does not speak SMTP, and retries for days. The sender sees delay notices, never a failure, and the mail silently does not arrive. We lost four days to two such domains before building this check.

## What it does

- **Keyless check.** Type a domain (or paste an address). No account, no API key, no server. The page reads MX, A, SPF (TXT) and DMARC (`_dmarc` TXT) over DNS-over-HTTPS, Cloudflare first, Google as fallback.
- **Verdicts.** `DELIVERABLE` (MX present), `NO_MX` (resolves but no mail server: the retry trap), `NULL_MX` (RFC 7505 `0 .`, accepts no mail), `NXDOMAIN`, `DNS_ERROR`.
- **Agent mode.** A two-agent network (`mailgate_guide` -> `domain_checker`) explains the result in plain words. It runs on the visitor's own key: the site pays for nothing and stores nothing.
- **Callable by peers.** `check_domain` is a registered site action with `effect: read`, `availability: bridge` and `callerOrigins: ["*"]`, so another agentic site's agent can ask MailGate about a domain before it sends, after its own visitor's consent.

## What it does not prove

That a specific mailbox exists, that a person reads the address, or that the receiving server will not filter the message as spam. A clean verdict is the floor, not permission.

## Files

| File | Purpose |
| --- | --- |
| `agent-manifest.json` | Networks, router metadata, peer policy, action catalog |
| `mailgate.network.json` | Resolved Neuro SAN network (data only) |
| `js/site-actions.js` | The `check_domain` action and the DNS logic |
| `site.js` | The keyless check panel |
| `links.json` | Peer-network link map |

## Run it

Any static host. Build with the reference toolchain:

```
python -m nsdeploy mailgate.hocon --site-dir ./site --action-module /js/site-actions.js \
  --static-bundle --out ./out --no-serve --use-ts-package false
```

## Licence

MIT. The DNS logic is 150 lines and worth stealing.
