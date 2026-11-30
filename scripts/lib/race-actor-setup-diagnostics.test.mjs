import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createFixtureDiagnostics, fixtureDiagnostic } from './fixture-diagnostics.mjs';
import { runtimeDiagnosticLines } from './runtime-diagnostics.mjs';

// Exercise the real fixture helpers and actor-to-user wiring without starting the stack.
const fixture = 'test-feat-003-runtime.mjs';
const source = readFileSync(`scripts/${fixture}`, 'utf8');
function excerpt(start, end) {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from);
  if (from < 0 || to <= from) throw new Error('Race fixture excerpt unavailable.');
  return source.slice(from, to);
}
const execute = new Function(
  'dependencies',
  `const { browserClient, diagnostics, diagnosticsEnabled, process, fixtureDiagnostic } = dependencies;
   const passwordBoundary = null, providerMode = false, churnMode = false;
   const password = 'private-fixture-value', currentTotp = () => 'private-fixture-value', runId = 'synthetic';
   ${excerpt('function reportDiagnostic(', 'function enterStage(')}
   ${excerpt('async function signIn(', 'async function invokeFunction(')}
   ${excerpt('function createVerifiedRaceActor(', 'async function runBrowserOnboarding(')}
   return async (users) => { ${excerpt('const actors = await Promise.allSettled([', '  for (const actor of actors)')} return actors; };`,
);
const steps = [
  'password-sign-in',
  'totp-enrollment',
  'totp-challenge-and-verify',
  'aal2-assurance',
  'session-readback',
];
const actors = ['race-actor-one', 'race-actor-two'];
const privateValue = 'private-fixture-value';

function observe({ failAt = [], denyAt = [], enabled = true } = {}) {
  const lines = [];
  const calls = [[], []];
  const failure = new Error(privateValue);
  const session = { access_token: privateValue };
  let nextClient = 0;
  function browserClient() {
    const index = nextClient++;
    function call(step, result, denied) {
      calls[index].push(step);
      if (failAt[index] === step) throw failure;
      return denyAt[index] === step ? denied : result;
    }
    return {
      auth: {
        signInWithPassword: () =>
          call(steps[0], { data: { session } }, { data: { session: null } }),
        mfa: {
          enroll: () =>
            call(
              steps[1],
              { data: { id: privateValue, totp: { secret: privateValue } } },
              { error: failure },
            ),
          challengeAndVerify: () => call(steps[2], {}, { error: failure }),
          getAuthenticatorAssuranceLevel: () =>
            call(steps[3], { data: { currentLevel: 'aal2' } }, { data: { currentLevel: 'aal1' } }),
        },
        getSession: () => call(steps[4], { data: { session } }, { data: { session: null } }),
      },
    };
  }
  const run = execute({
    browserClient,
    fixtureDiagnostic,
    diagnosticsEnabled: enabled,
    diagnostics: createFixtureDiagnostics('FEAT-003', {
      enabled,
      write: (line) => lines.push(line),
    }),
    process: { stdout: { write: (line) => lines.push(line.trimEnd()) } },
  });
  return {
    result: run({ raceAdminOne: { email: privateValue }, raceAdminTwo: { email: privateValue } }),
    calls,
    lines,
    failure,
    session,
  };
}

describe('normal onboarding race actor setup', () => {
  it('keeps successful setup in order and emits only the existing enter/pass lines', async () => {
    const h = observe();
    for (const result of await h.result) {
      expect(result.status).toBe('fulfilled');
      expect(result.value.session).toBe(h.session);
    }
    expect(h.calls).toEqual([steps, steps]);
    expect(h.lines.sort()).toEqual(
      actors
        .flatMap((actor) =>
          ['enter', 'passed'].map((event) => fixtureDiagnostic('FEAT-003', actor, event)),
        )
        .sort(),
    );
  });

  it.each(steps)('attributes the failed contract check at %s to actor two only', async (step) => {
    const h = observe({ denyAt: [undefined, step] });
    expect((await h.result).map((r) => r.status)).toEqual(['fulfilled', 'rejected']);
    expect(h.calls).toEqual([steps, steps.slice(0, steps.indexOf(step) + 1)]);
    expect(h.lines.filter((line) => line.includes('event=boundary'))).toEqual([
      fixtureDiagnostic('FEAT-003', actors[1], 'boundary', step),
    ]);
    expect(h.lines.join('\n')).not.toContain(privateValue);
    expect(runtimeDiagnosticLines(fixture, h.lines.join('\n'))).toEqual(h.lines);
  });

  it('keeps concurrent failures separate and rethrows the original error', async () => {
    const h = observe({ failAt: [steps[4], steps[1]] });
    for (const result of await h.result) expect(result.reason).toBe(h.failure);
    expect(h.lines.filter((line) => line.includes('event=boundary'))).toEqual([
      fixtureDiagnostic('FEAT-003', actors[1], 'boundary', steps[1]),
      fixtureDiagnostic('FEAT-003', actors[0], 'boundary', steps[4]),
    ]);
    expect(h.lines.join('\n')).not.toContain(privateValue);
  });

  it('respects disabled diagnostics and drops forged actor, feature, event or detail', async () => {
    const h = observe({ enabled: false, failAt: [steps[0]] });
    expect((await h.result)[0].reason).toBe(h.failure);
    expect(h.lines).toEqual([]);
    const line = fixtureDiagnostic('FEAT-003', actors[0], 'boundary', steps[0]);
    const forged = [
      line.replace(actors[0], 'completion-race'),
      line.replace('003', '004'),
      line.replace('boundary', 'failed'),
      line.replace(steps[0], privateValue),
    ];
    expect(runtimeDiagnosticLines(fixture, forged.join('\n'))).toEqual([]);
  });
});
