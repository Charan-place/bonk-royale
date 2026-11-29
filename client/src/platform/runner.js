// Drives a deterministic simulation at its fixed tick rate and records every input change, which is
// exactly what the server needs to replay the run.
export function createRunner(sim, seed, readCode, onStep) {
  const state = sim.create(seed);
  const log = [];
  let code = 64; // "no input", the same starting value the server assumes
  let acc = 0;
  return {
    state,
    log,
    advance(dt) {
      acc = Math.min(acc + dt, 0.25);
      while (acc >= 1 / sim.HZ && !state.over) {
        acc -= 1 / sim.HZ;
        const next = readCode(state);
        if (next !== code) {
          log.push([state.t, next]);
          code = next;
        }
        sim.step(state, code);
        onStep(state);
      }
    },
    /** How far we are between two ticks, for smooth drawing. */
    alpha: () => (state.over ? 0 : acc * sim.HZ),
  };
}
