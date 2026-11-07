# Adding the connector to Claude and ChatGPT

The MCP endpoint is **`https://lebanon-course-planner.vercel.app/mcp`**. Steps were checked against the vendors' docs on 2026-11-05; both products change often. Until sign-in is switched on, only the planning tools work; the saved-schedule tools say sign-in is not set up yet.

## Claude

Custom connectors are available on Free (one connector), Pro, Max, Ultra, Team and Enterprise plans.

**Personal plans:**
1. Go to **Customize > Connectors**.
2. Click **Add custom connector**.
3. Enter a name and the URL ending in `/mcp`.
4. Leave the OAuth client ID and secret empty.

You don't need a client ID. Claude identifies itself with a Client ID Metadata Document, which this server supports (it advertises `client_id_metadata_document_supported` and the `none` auth method). Dynamic Client Registration is the fallback.

**Team and Enterprise plans:** an Owner adds the connector under **Organization settings > Connectors**, then each member connects with their own account.

**What students see:** the catalog tools work immediately. The first time a student asks to save a schedule, Claude gets an HTTP 401 and opens our sign-in page, where they enter their university e-mail and then the link or code.

**For the operator:**
- Claude's OAuth callback is `https://claude.ai/api/mcp/auth_callback`. Claude Code uses `http://localhost/callback` on any port.
- Claude's egress IP ranges are listed at platform.claude.com/docs/en/api/ip-addresses, if you ever need to allowlist them.
- Claude's limits: about 150k characters per tool result and 240 s per tool call. Our results are far smaller.

## ChatGPT

1. Go to **chatgpt.com/plugins**, select **+**, then **Add custom MCP server**.
2. Enter a name and description, and the URL ending in `/mcp`.
3. Choose OAuth authentication.
4. Accept the risk warning and select **Create as a plugin**.
5. Review the discovered tools. Every tool declares explicit `readOnlyHint`, `destructiveHint` and `openWorldHint` booleans, plus `_meta.securitySchemes`: `noauth` for catalog tools and `oauth2` for saved schedules.
6. In a chat, type `@` and pick the plugin.

**Things to check on first live use:**
- **Which plans can add full MCP servers.** I could not verify this; the help page was unavailable.
- **How ChatGPT identifies itself.** We return the tool-level `_meta["mcp/www_authenticate"]` challenge when the User-Agent matches `CHATGPT_UA_PATTERN` (default `openai|chatgpt`). Confirm the real User-Agent and adjust the variable if needed.
- **The redirect URI.** If ChatGPT shows a redirect URI on the plugin's settings page, nothing needs registering: CIMD and DCR clients bring their own.

## Publishing to the directories (later)

Both directories require a published privacy policy and a support contact.

**Anthropic** also requires:
- A title and annotations on every tool (done).
- Documentation.
- Working test credentials.

**OpenAI** also requires:
- Identity verification.
- A demo account that needs **no e-mail verification**.

That conflicts with magic-link-only sign-in, so we would need a reviewer-only sign-in path. This is a decision for later.
