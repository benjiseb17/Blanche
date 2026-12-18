// Fonction serverless (Vercel) : renvoie la note et les avis Google de la fiche
// de Blanche Sebahoun. La clé Google reste côté serveur (variable d'environnement).
const PLACES_BASE = 'https://places.googleapis.com/v1';
const FIELDS = 'id,displayName,rating,userRatingCount,googleMapsUri,reviews';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const ALLOWED_ORIGINS = [
  'https://benjiseb17.github.io',
  'http://localhost:4173',
];

let cache = null;

function cors(origin) {
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    Vary: 'Origin',
  };
}

function toPayload(place, placeId) {
  const avis = (place.reviews || [])
    .map((r) => ({
      auteur: (r.authorAttribution && r.authorAttribution.displayName) || 'Patiente Google',
      note: r.rating || 0,
      texte: ((r.text && r.text.text) || (r.originalText && r.originalText.text) || '').trim(),
      date: r.relativePublishTimeDescription || '',
      publie: r.publishTime ? Date.parse(r.publishTime) : 0,
    }))
    .filter((r) => r.texte.length > 0)
    .sort((a, b) => b.publie - a.publie)
    .map(({ auteur, note, texte, date }) => ({ auteur, note, texte, date }));

  return {
    nom: (place.displayName && place.displayName.text) || '',
    note: place.rating == null ? null : place.rating,
    nombreAvis: place.userRatingCount || 0,
    lien: place.googleMapsUri || null,
    lienAvis: 'https://search.google.com/local/writereview?placeid=' + encodeURIComponent(placeId),
    avis,
  };
}

module.exports = async function handler(req, res) {
  const headers = cors(req.headers.origin);
  Object.entries(headers).forEach(([k, v]) => res.setHeader(k, v));

  if (req.method === 'OPTIONS') return res.status(204).end();

  const apiKey = process.env.GOOGLE_PLACES_API_KEY;
  const placeId = process.env.GOOGLE_PLACE_ID;
  if (!apiKey || !placeId) return res.status(503).json({ error: "Service d'avis non configuré" });

  res.setHeader('Cache-Control', 'public, s-maxage=21600, stale-while-revalidate=86400');

  if (cache && Date.now() - cache.at < CACHE_TTL_MS) return res.status(200).json(cache.data);

  try {
    const r = await fetch(`${PLACES_BASE}/places/${encodeURIComponent(placeId)}?languageCode=fr`, {
      headers: { 'X-Goog-Api-Key': apiKey, 'X-Goog-FieldMask': FIELDS },
    });
    if (!r.ok) throw new Error('Places ' + r.status);
    const place = await r.json();
    const name = ((place.displayName && place.displayName.text) || '').toLowerCase();
    if (!/blanche|sebahoun/.test(name)) {
      console.error('Fiche Google inattendue:', name);
      return res.status(404).json({ error: 'Fiche inattendue' });
    }
    const data = toPayload(place, placeId);
    cache = { at: Date.now(), data };
    return res.status(200).json(data);
  } catch (e) {
    console.error('Erreur avis Google:', e);
    return res.status(502).json({ error: 'Impossible de récupérer les avis' });
  }
};
