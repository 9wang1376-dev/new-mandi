// Vercel serverless function: POST /api/ideas
// Needs an environment variable ANTHROPIC_API_KEY (set it in Vercel > Project > Settings > Environment Variables).
// The prompt is built here, on the server, so the key can't be used for anything else.

const clean = (v, max) => String(v || "").replace(/[^\p{L}\p{N} &,+().'-]/gu, "").slice(0, max);

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ code: "method" });
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return res.status(500).json({ code: "no_key" });

  const b = req.body || {};
  const names = (Array.isArray(b.names) ? b.names : []).slice(0, 8).map(n => clean(n, 40)).filter(Boolean);
  if (!names.length) return res.status(400).json({ code: "bad_request" });
  const state = clean(b.state, 40), region = clean(b.region, 40), season = clean(b.season, 20), months = clean(b.months, 20);
  const known = clean(b.known, 600) || "none";

  const prompt = `You suggest home-cooked dishes. Give exactly 3 dishes that use ALL of these as main ingredients together: ${names.join(", ")}. Pantry staples (oil, spices, onion, garlic, rice, flour, dal, yoghurt) may be added. The cook lives in ${state}, India, and it is ${season.toLowerCase()} (${months}). Don't repeat these, which they already have: ${known}. Dish 1: from ${region} or nearby. Dish 2: from elsewhere in India. Dish 3: from another country's cuisine. Prefer real, known dishes; if no classic uses all of them, give a sensible home-style dish with a plain descriptive name. Reply with JSON only, no other text: [{"name":"dish name","from":"region or country","time":"like 30 min","line":"one short sentence on what it is and how the ingredients are used"}]`;

  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: "claude-haiku-4-5-20251001", max_tokens: 700, messages: [{ role: "user", content: prompt }] })
    });
    if (r.status === 429) return res.status(429).json({ code: "rate_limited" });
    if (!r.ok) return res.status(502).json({ code: "upstream" });
    const data = await r.json();
    const text = (data.content || []).map(c => c.text || "").join("");
    const m = text.match(/\[[\s\S]*\]/);
    const dishes = m ? JSON.parse(m[0]) : [];
    return res.status(200).json({ dishes: Array.isArray(dishes) ? dishes.slice(0, 3) : [] });
  } catch (e) {
    return res.status(500).json({ code: "server" });
  }
};
