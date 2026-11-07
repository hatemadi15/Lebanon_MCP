# Adding the connector to Claude and ChatGPT

The MCP endpoint is **`https://lebanon-course-planner.vercel.app/mcp`**. Steps were checked against the vendors' docs on 2026-11-05; both products change often.

## Claude

Custom connectors are available on Free (one connector), Pro, Max, Ultra, Team and Enterprise plans.

**Personal plans:**
1. Go to **Customize > Connectors**.
2. Click **Add custom connector**.
3. Enter a name, e.g. *Lebanon Course Planner*, and the URL `https://lebanon-course-planner.vercel.app/mcp`.
4. Under **Authentication**, choose **Sign in when needed**. Claude may mark **No sign-in** as *Detected*, because the planning tools work without an account; don't pick it, or saving schedules won't be able to ask you to sign in.
5. Under **OAuth client**, choose **Use Claude's published identity**.
6. Leave the client ID and secret empty, then click **Add**.

If your dialog shows a single screen with **Advanced settings** instead of these options, just enter the name and URL, leave the OAuth fields empty, and add it.

If you already added the connector with **No sign-in**, remove it and add it again with the settings above.

You don't need a client ID. Claude identifies itself with a Client ID Metadata Document, which this server supports (it advertises `client_id_metadata_document_supported` and the `none` auth method). Dynamic Client Registration is the fallback.

**Team and Enterprise plans:** an Owner adds the connector under **Organization settings > Connectors**, then each member connects with their own account.

**What students see:**
1. The planning tools work immediately, with no sign-in.
2. The first time a student asks to save a schedule, Claude shows a **Connect** card.
3. Connect opens the sign-in page. The student enters their university e-mail (`@mail.aub.edu`, `@aub.edu.lb`, `@lau.edu` or `@lau.edu.lb`), then opens the e-mailed link or types the 6-digit code in the same browser.
4. Claude retries the save automatically.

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
