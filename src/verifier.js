// Replays recorded runs. Kept in its own Durable Object so a long replay has CPU time to finish.
import { replay } from '../shared/sims/replay.js';

export class Verifier {
  async fetch(request) {
    if (request.method !== 'POST') return new Response('Not found', { status: 404 });
    const { game, seed, log, ticks } = await request.json();
    const out = replay(game, seed, log, ticks);
    if (!out) return new Response('Bad run', { status: 422 });
    return Response.json({ score: out.score, won: out.won });
  }
}
