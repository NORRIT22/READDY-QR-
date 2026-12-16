// Readdy server-side ElevenLabs TTS proxy.
// Set ELEVENLABS_API_KEY in Vercel Project Settings > Environment Variables.
const VOICES = {
  fr: "592QbnMQfByEAOJe8maw", // Charles Pestel — French male, neutral accent
  en: "JBFqnCBsd6RMkjVDRZzb", // George — British male
  es: "Gt1GM8o1xgB1WOksdTeT"  // Salva — Castilian Spanish male
};

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: "ElevenLabs is not configured on this deployment" });
  }

  const body = req.body || {};
  const text = typeof body.text === "string" ? body.text.trim() : "";
  const lang = ["fr", "en", "es"].includes(body.lang) ? body.lang : "en";

  if (!text || text.length > 1800) {
    return res.status(400).json({ error: "Text must contain 1–1800 characters" });
  }

  try {
    const upstream = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${VOICES[lang]}?output_format=mp3_44100_128`,
      {
        method: "POST",
        headers: {
          "xi-api-key": apiKey,
          "Content-Type": "application/json",
          "Accept": "audio/mpeg"
        },
        body: JSON.stringify({
          text,
          model_id: "eleven_multilingual_v2",
          voice_settings: {
            stability: 0.48,
            similarity_boost: 0.78,
            style: 0.12,
            use_speaker_boost: true
          }
        })
      }
    );

    if (!upstream.ok) {
      const detail = await upstream.text().catch(() => "");
      console.error("ElevenLabs TTS error:", upstream.status, detail.slice(0, 500));
      return res.status(upstream.status === 429 ? 429 : 502).json({
        error: upstream.status === 429 ? "ElevenLabs rate limit reached" : "Speech generation failed"
      });
    }

    const audio = Buffer.from(await upstream.arrayBuffer());
    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Content-Length", String(audio.length));
    res.setHeader("Cache-Control", "private, max-age=3600");
    return res.status(200).send(audio);
  } catch (error) {
    console.error("ElevenLabs proxy error:", error);
    return res.status(502).json({ error: "Speech service temporarily unavailable" });
  }
};
