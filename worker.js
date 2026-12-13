// BEATLINE: read-only Google Sheets API + existing static website.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/api/songs') {
      return env.ASSETS.fetch(request);
    }
    if (request.method !== 'GET') {
      return new Response(JSON.stringify({ success: false, error: 'Method not allowed' }), {
        status: 405,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Allow': 'GET' }
      });
    }
    if (!env.MUSICYEAR_API_URL) {
      return new Response(JSON.stringify({ success: false, error: 'API URL not configured' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
      });
    }
    try {
      const upstream = await fetch(env.MUSICYEAR_API_URL, { redirect: 'follow' });
      if (!upstream.ok) throw new Error('Upstream HTTP ' + upstream.status);
      const result = await upstream.json();
      if (!result || result.success !== true || !Array.isArray(result.songs)) {
        throw new Error('Unexpected API response');
      }
      return new Response(JSON.stringify({ success: true, songs: result.songs }), {
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
      });
    } catch (error) {
      console.error('Song API read failed:', error.message);
      return new Response(JSON.stringify({ success: false, error: 'Unable to load songs' }), {
        status: 502,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
      });
    }
  }
};
