# tool-api-starter — your bot's custom tools

Give your WhatsApp bot abilities of your own — like Actions on a GPT. This is
**one Vercel function** (`api/tool.js`) that implements four example tools:

- **`dad_joke`** — zero setup, proves the pipe works
- **`generate_image`** — text prompt → image in the chat (needs `GEMINI_API_KEY`)
- **`save_to_notion`** — save a note to your own Notion database (needs `NOTION_API_KEY` + `NOTION_DATABASE_ID`)
- **`search_notion`** — read notes back from that database

This is the Week 3 class starter: you'll put it on **GitHub**, deploy it on
**Vercel**, wire it into your bot on the **console**, and connect it to your
own **database**. Every ability you'll ever add is one more `case` in this file.

## The shape

```
WhatsApp → your bot (Claude) → POST this endpoint → your code → any API you have a key for
```

The bot only ever sees a tool's **name** + **description**. When it decides a
tool applies, it POSTs `{ tool, input, caller }` to your endpoint and relays
whatever you return.

## 1 · GitHub — make it your repo

Click **Use this template → Create a new repository** at the top of this repo
(or fork it). Now it's *your* repo — that's what Vercel deploys, and every push
redeploys automatically.

## 2 · Vercel — deploy it (~3 min, free)

1. [vercel.com/new](https://vercel.com/new) → **Import** your new GitHub repo.
2. Framework preset: **Other**. Leave everything default → **Deploy**.
3. You get a URL like `https://your-tools.vercel.app`. Your endpoint is
   `https://your-tools.vercel.app/api/tool`.

Test it — no keys needed for `dad_joke`:

```bash
curl -X POST https://your-tools.vercel.app/api/tool \
  -H 'content-type: application/json' \
  -d '{"tool":"dad_joke","input":{}}'
```

You should get `{"result":"…a joke…"}`. **Your tool API is live on the internet.**

## 3 · Console — wire it into your bot

On your bot page, under **Custom tools → + Add custom tool**, add one row per ability:

| field | value |
|---|---|
| name | `dad_joke` |
| description | `Tell a random dad joke. Use when the caller asks for a joke or wants a laugh.` |
| apiUrl | `https://your-tools.vercel.app/api/tool` |

Save the bot, then text it *"tell me a joke"* — it calls your endpoint and
replies. **That round trip is the whole lesson.** Add more tools by adding more
rows with the same `apiUrl` and a different `name` + `description`.

## 4 · Connect your own database (Notion)

The `save_to_notion` / `search_notion` tools turn a Notion database into your
bot's memory. The code auto-detects your database's title property, so it works
with **any** database you share — nothing to hard-code.

1. **Create an integration:** [notion.so/my-integrations](https://www.notion.so/my-integrations)
   → New integration → copy the **Internal Integration Secret**.
2. **Make a database** in Notion (a plain table works). Open it as a full page,
   click **•••  → Connections → Connect to** your integration.
3. **Get the database id:** it's the 32-character string in the database URL:
   `notion.so/<workspace>/`**`<32 chars>`**`?v=…`
4. In Vercel → **Settings → Environment Variables**, add `NOTION_API_KEY` and
   `NOTION_DATABASE_ID`, then **redeploy** (Deployments → ⋯ → Redeploy).
5. Add two custom tools on the console (same `apiUrl`):
   - `save_to_notion` — *"Save a note or reminder to my Notion database. Use when the caller says remember this, save this, or add to my notes."*
   - `search_notion` — *"Look up notes in my Notion database. Use when the caller asks what did I save or to find a note."*

Now text your bot *"remember I parked on level 3"* → it lands in your Notion
database. *"what did I save?"* → it reads it back. **Your bot is talking to your
own data.**

> The same pattern connects anything: Google Sheets, your own backend, a smart
> home API. Inside a `case`, call that service with a key you store in Vercel,
> and return `{ result }`. Notion is just the example.

## Env vars

| var | for | where |
|---|---|---|
| `GEMINI_API_KEY` | `generate_image` | [aistudio.google.com](https://aistudio.google.com) → Get API key (free) |
| `NOTION_API_KEY` | notion tools | [notion.so/my-integrations](https://www.notion.so/my-integrations) |
| `NOTION_DATABASE_ID` | notion tools | the 32-char id in your database URL |
| `TOOL_API_TOKEN` | *(optional)* lock the endpoint | set any secret; paste the same value into the bot's **bearer token** field |

## Contract (for adding your own tools)

```
POST { "tool": "<name>", "input": {…}, "caller": "<sender digits>" }
 →  { "result": "text" }                              text reply
 →  { "mediaBase64": "…", "mimeType": "image/png" }   media into the chat
 →  { "mediaUrl": "https://…" }                       media into the chat
 →  { "error": "…" }                                  relayed as a failure
```

Always return **HTTP 200** — put failures in `"error"`, not the status code.
Keep responses under ~4000 characters of text and 5 MB of media, and answer
within 20 seconds (the bot's timeout).

---

Odyssean Academy — WhatsApp Bot Masterclass, Week 3. Never put a key in code or
chat; keys live only in Vercel's environment variables.
