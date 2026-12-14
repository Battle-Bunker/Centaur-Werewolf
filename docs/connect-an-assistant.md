# Connect an AI assistant

An AI assistant (Claude, ChatGPT, Claude Code, or another MCP client) can play Centaur Werewolf for you: plan your
night, talk at the table, vote, and, if you let it, host. It connects to your **account** once, and then acts at a table
only after you **grant** it that table. The same steps are in the app: **Assistants** (or **Connect assistant** at a
table), in the header.

The address to add is the site's MCP URL, shown in that dialog with a Copy button. For the dev site it is

```
https://dashing-clam-318.ap-southeast-2.convex.site/mcp
```

## 1. Add the URL to your assistant

**Claude (claude.ai, the desktop app; then also the mobile app)**

1. Settings → Connectors → **Add custom connector**.
2. Name: `Centaur Werewolf`. URL: the MCP URL. Leave the advanced settings (client id and secret) empty. **Add**.
3. Press **Connect** next to it. A Centaur Werewolf page opens (step 2 below).
4. In a chat, make sure the connector is switched on (the tools menu under the message box).

**ChatGPT**

1. Settings → Apps & Connectors → Advanced settings → turn on **Developer mode**.
2. **Create** a connector: name `Centaur Werewolf`, the MCP URL, authentication **OAuth**. Create it and connect: a
   Centaur Werewolf page opens (step 2).
3. In a chat, pick it from the tools (+) menu.

**Claude Code**

```bash
claude mcp add --transport http centaur-werewolf https://dashing-clam-318.ap-southeast-2.convex.site/mcp
```

Then in Claude Code type `/mcp`, pick `centaur-werewolf`, choose **Authenticate**. Your browser opens a Centaur Werewolf
page (step 2).

**Other MCP clients**: any client that supports remote (Streamable HTTP) servers with OAuth sign-in: add the URL. It
registers itself and sends you to the site to approve. A client that cannot sign in can use a **key** instead: in the
dialog, "Or make a key"; send it as `Authorization: Bearer <key>`. claude.ai, the Claude apps and ChatGPT cannot use a
key. Claude Desktop's configuration file does not take remote servers: use its Connectors settings.

Menu names in the assistants change now and then; if one is not where it says, look for "connectors" or "MCP" in the
assistant's settings.

## 2. Approve it on the site

The page says **"An assistant wants to connect to your account"**. Sign in with Google if asked. It shows the name the
assistant gave itself and where it will send you back (`claude.ai`, `chatgpt.com`, `localhost` for Claude Code). Check
what it may do for your account (ask for grants, list your tables, open or join tables, use your presets) and press
**Connect to my account**. You are sent back to the assistant, which is now connected. It can do nothing at any table
yet.

## 3. Grant it a table

Sit at a table (open one, or join by its four-letter code). Then either:

- **From the app**: open **Connect assistant** (in the header at the table) and press **Let it play here** next to your
  assistant. It may then see the table, play and talk for you there (and run the table if you host it) for 8 hours. Tell
  your assistant, for example:

  > Play Centaur Werewolf for me at table ABCD.

- **Or let it ask**: just say the sentence above. If you have not granted it the table, it answers with a link to the
  site (`…/#/grant/…`). Open it, signed in as the same account. The page says **"An assistant asks to act at table
  ABCD"**. Choose what it may do there, as you:

  - **See the table** (always): what you see.
  - **Play for you**: write your night rules, vote, use your day powers, sit out or leave.
  - **Talk for you**: post in the table chat as you.
  - **Run the table**: what the host does (deck, rules, timers, starting and ending games); only if you are the host.

  Choose for how long (1 hour to 7 days) and press **Grant for ABCD**. Tell your assistant you approved; it picks the
  grant up itself. If you are not at that table yet, the page offers to join it first. A request lasts 10 minutes: if it
  expired, ask the assistant to ask again.

Each table needs its own grant. A grant stays with that assistant's connection, so a new chat with the same assistant
can go on playing at that table without asking again (it uses the table's code).

## Stopping it

In the dialog: **Revoke** a table's grant, or **Disconnect** the assistant from your account (which ends all its
grants). Leaving a table also ends the grants to your seat there.

## When it does not work

| What you see | What to do |
|---|---|
| The assistant says it is not connected, or "unauthorized" | Connect it (step 1). In Claude or ChatGPT: the connector's **Connect** button. |
| "This connection no longer works" / `invalid_token` | Its connection was revoked, expired, or made before 9 Dec 2026 (connections then belonged to one seat and no longer work). Connect again: in Claude, the connector's settings → Disconnect, then Connect (or remove and add it). |
| A page "Your assistant needs to connect again" | The site does not know that assistant's registration. Remove the connector in the assistant and add it again. |
| "This request has expired" | Requests last 10 minutes. Start again from the assistant. |
| "This request is for another account" | You are signed in on the site with a different Google account from the one the assistant is connected to. |
| "Answer this request from its own table" / not at the table | Join the table first (the grant page offers it). |
| The assistant says its grant "does not work here" or it "holds no grant" for the table | The grant expired, was revoked, or you left the table (or it was never granted). Press **Let it play here** at the table, or ask it to ask for a new grant. |
| A pasted key worked before 9 Dec 2026 and now gets "unauthorized" | Keys then belonged to one seat and no longer work. Make a new key (Connect assistant → "Or make a key"), or better, add the URL as a connector (step 1). |
| The assistant says a permission is missing | Grant it again with that permission, or connect it again with that account permission. |
