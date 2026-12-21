// Pairing for the Teleprompter: the two browsers swap their connection details here once,
// then talk directly over the local network (WebRTC). Nothing of the script passes through here.
// The teleprompter is a file opened from disk, so it calls here from another origin (CORS open; nothing secret here).
// No login: a 6-digit code shown on the teleprompter is the meeting point; entries expire in 10 minutes.
import { getStore } from '@netlify/blobs';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' };
const TTL = 10 * 60 * 1000, MAX = 60 * 1024;
const json = (status, body) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...CORS } });

export async function handle(req, store) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const url = new URL(req.url);
  const code = url.searchParams.get('code') || '';
  const slot = url.searchParams.get('slot') || '';
  if (!/^\d{6}$/.test(code)) return json(400, { error: 'Código inválido.' });
  if (!['offer', 'answer'].includes(slot) && req.method !== 'DELETE') return json(400, { error: 'Slot inválido.' });
  const key = `${code}-${slot}`;
  if (req.method === 'POST') {
    const body = await req.text();
    if (body.length > MAX) return json(413, { error: 'Grande demais.' });
    let data; try { data = JSON.parse(body); } catch { return json(400, { error: 'JSON inválido.' }); }
    await store.setJSON(key, { at: Date.now(), data });
    return json(200, { ok: true });
  }
  if (req.method === 'GET') {
    const v = await store.get(key, { type: 'json' });
    if (!v || Date.now() - v.at > TTL) return json(200, { data: null });
    return json(200, { data: v.data, at: v.at });
  }
  if (req.method === 'DELETE') {
    await Promise.all(['offer', 'answer'].map(s => store.delete(`${code}-${s}`).catch(() => {})));
    return json(200, { ok: true });
  }
  return json(405, { error: 'Método não aceito.' });
}

export default async (req) => {
  try { return await handle(req, getStore({ name: 'tp-signal', consistency: 'strong' })); }
  catch (e) { return json(500, { error: 'Falha no pareamento: ' + (e?.message || e) }); }
};
