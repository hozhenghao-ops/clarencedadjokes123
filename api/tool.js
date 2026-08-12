// Your bot's custom tools — the "Actions" of your WhatsApp bot.
//
// One Vercel function, one switch statement, one case per ability. Deploy it
// (GitHub → Vercel), then add a custom tool on the bot console pointing at
// this endpoint. The bot decides when to call each tool from its description.
//
// Contract the bot speaks:
//   POST { "tool": "<name>", "input": {…}, "caller": "<sender digits>" }
//   → 200 with JSON:
//       { "result": "text the bot reads back" }               — text reply
//       { "mediaBase64": "…", "mimeType": "image/png" }        — media into the chat
//       { "mediaUrl": "https://…" }                            — media into the chat
//       { "error": "what went wrong" }                         — relayed as a failure
//   (always answer 200 — put failures in "error", not the HTTP status.)
//
// Env vars (set the ones your tools need in Vercel → Project → Settings → Environment Variables):
//   GEMINI_API_KEY      generate_image      aistudio.google.com → Get API key (free)
//   NOTION_API_KEY      save/search notion  notion.so/my-integrations → new integration
//   NOTION_DATABASE_ID  save/search notion  the 32-char id in your database URL
//   TOOL_API_TOKEN      (optional) require  a shared secret; paste the same value into the bot's "bearer token"

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'POST only' })
    return
  }

  // Optional shared-secret gate. Set TOOL_API_TOKEN in Vercel to turn it on.
  const requiredToken = (process.env.TOOL_API_TOKEN || '').trim()
  if (requiredToken) {
    const header = req.headers.authorization || ''
    const provided = header.startsWith('Bearer ') ? header.slice(7).trim() : ''
    if (provided !== requiredToken) {
      res.status(401).json({ error: 'unauthorized' })
      return
    }
  }

  const { tool, input } = req.body || {}
  try {
    switch (tool) {
      case 'dad_joke':
        return res.status(200).json({ result: await dadJoke() })
      case 'generate_image':
        return res.status(200).json(await generateImage(input?.query || input?.prompt || ''))
      case 'save_to_notion':
        return res.status(200).json(await saveToNotion(input?.text || input?.query || ''))
      case 'search_notion':
        return res.status(200).json(await searchNotion(input?.query || ''))
      default:
        return res.status(200).json({ error: `this endpoint does not implement "${tool}"` })
    }
  } catch (err) {
    // Any throw becomes a clean failure the bot can relay, still HTTP 200.
    res.status(200).json({ error: err.message })
  }
}

// ── dad_joke: the simplest possible tool — no key, proves the pipe works ─────

async function dadJoke() {
  const res = await fetch('https://icanhazdadjoke.com/', { headers: { accept: 'text/plain' } })
  if (!res.ok) throw new Error(`joke API returned HTTP ${res.status}`)
  return (await res.text()).trim()
}

// ── generate_image: text prompt → image, sent into the chat as media ─────────

async function generateImage(prompt) {
  const clean = (prompt || '').trim()
  if (!clean) return { error: 'missing image prompt — pass it as "query"' }
  const apiKey = (process.env.GEMINI_API_KEY || '').trim()
  if (!apiKey) return { error: 'GEMINI_API_KEY is not set in this deployment' }

  const model = process.env.GEMINI_IMAGE_MODEL || 'gemini-2.5-flash-image'
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({ contents: [{ parts: [{ text: clean }] }] }),
    },
  )
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 300)
    return { error: `image API returned HTTP ${res.status}: ${detail}` }
  }
  const out = await res.json()
  const parts = out?.candidates?.[0]?.content?.parts ?? []
  const image = parts.find((p) => p.inlineData?.data)
  if (!image) return { error: 'the model returned no image — try rephrasing the prompt' }
  return {
    result: `image generated for: ${clean}`,
    mediaBase64: image.inlineData.data,
    mimeType: image.inlineData.mimeType || 'image/png',
  }
}

// ── Notion: connect your bot to your own database ────────────────────────────
// These two tools turn a Notion database into your bot's memory. The code
// auto-discovers your database's "title" property, so it works with ANY
// database you share with your integration — no schema to hard-code.

const NOTION_VERSION = '2022-06-28'

function notionHeaders() {
  const key = (process.env.NOTION_API_KEY || '').trim()
  if (!key) throw new Error('NOTION_API_KEY is not set in this deployment')
  return {
    Authorization: `Bearer ${key}`,
    'Notion-Version': NOTION_VERSION,
    'content-type': 'application/json',
  }
}

function notionDbId() {
  const id = (process.env.NOTION_DATABASE_ID || '').trim()
  if (!id) throw new Error('NOTION_DATABASE_ID is not set in this deployment')
  return id
}

// Find the name of the database's title-type property (Notion requires it on create).
async function notionTitleProp(dbId, headers) {
  const res = await fetch(`https://api.notion.com/v1/databases/${dbId}`, { headers })
  if (!res.ok) throw new Error(`notion: cannot read database (HTTP ${res.status}) — did you share it with the integration?`)
  const db = await res.json()
  const entry = Object.entries(db.properties || {}).find(([, v]) => v.type === 'title')
  if (!entry) throw new Error('notion: this database has no title property')
  return entry[0]
}

async function saveToNotion(text) {
  const clean = (text || '').trim()
  if (!clean) return { error: 'nothing to save — pass the note as "text"' }
  const headers = notionHeaders()
  const dbId = notionDbId()
  const titleProp = await notionTitleProp(dbId, headers)
  const res = await fetch('https://api.notion.com/v1/pages', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      parent: { database_id: dbId },
      properties: { [titleProp]: { title: [{ text: { content: clean.slice(0, 2000) } }] } },
    }),
  })
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 300)
    return { error: `notion save failed (HTTP ${res.status}): ${detail}` }
  }
  return { result: `Saved to your Notion database: "${clean.slice(0, 120)}"` }
}

async function searchNotion(query) {
  const headers = notionHeaders()
  const dbId = notionDbId()
  const titleProp = await notionTitleProp(dbId, headers)
  const q = (query || '').trim()
  const body = { page_size: 5, sorts: [{ timestamp: 'created_time', direction: 'descending' }] }
  if (q) body.filter = { property: titleProp, title: { contains: q } }
  const res = await fetch(`https://api.notion.com/v1/databases/${dbId}/query`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 300)
    return { error: `notion search failed (HTTP ${res.status}): ${detail}` }
  }
  const out = await res.json()
  const titles = (out.results || [])
    .map((page) => (page.properties?.[titleProp]?.title || []).map((t) => t.plain_text).join('').trim())
    .filter(Boolean)
  if (!titles.length) return { result: q ? `No notes match "${q}".` : 'Your database is empty.' }
  return { result: titles.map((t, i) => `${i + 1}. ${t}`).join('\n') }
}
