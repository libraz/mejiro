import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

/**
 * Runs `scripts/check-api-surface.mjs` so the public-interface conventions are
 * enforced on every test run: the vocabulary and structure rules over the
 * whole surface, and React/Vue parity of components and hooks.
 */

const REPO_ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const SCRIPT = fileURLToPath(new URL('../../../scripts/check-api-surface.mjs', import.meta.url));

interface CheckRun {
  /** Process exit status; 0 means no violation. */
  status: number | null;
  /** Report printed by the script, `violations N` followed by one line per violation. */
  output: string;
}

const PROBE = fileURLToPath(new URL('./api-surface-probe.ts', import.meta.url));

function runCheck(...args: string[]): CheckRun {
  const result = spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

describe('public API surface conventions', () => {
  let surface: CheckRun;
  let parity: CheckRun;

  beforeAll(() => {
    surface = runCheck('--all');
    parity = runCheck('--parity');
  }, 120_000);

  it('reports no vocabulary or structure violation over the whole surface', () => {
    expect(surface.output).toMatch(/^violations 0$/mu);
    expect(surface.status).toBe(0);
  });

  it('reports no React/Vue parity difference', () => {
    expect(parity.output).toMatch(/^violations 0$/mu);
    expect(parity.status).toBe(0);
  });
});

describe('rule coverage on fixture declarations', () => {
  let fixture: CheckRun;

  beforeAll(() => {
    fixture = runCheck('--probe', PROBE);
  }, 120_000);

  /** True when `rule` is reported for the declaration or member `name`. */
  const reported = (rule: string, name: string): boolean =>
    new RegExp(`\\s${rule} ${name}[.(\\s\\[:]`, 'u').test(fixture.output);

  it('vocabulary/page-width: span number', () => {
    expect(reported('vocabulary/page-width', 'BadMembers.span')).toBe(true);
    expect(reported('vocabulary/page-width', 'badSpanParam\\(span\\)')).toBe(true);
    expect(reported('vocabulary/page-width', 'BadProps.props.span')).toBe(true);
    expect(fixture.output).not.toMatch(/page-width (GoodMembers|GoodProps)/u);
  });

  it('vocabulary/full-bleed: fill boolean', () => {
    expect(reported('vocabulary/full-bleed', 'BadMembers.fill')).toBe(true);
    expect(reported('vocabulary/full-bleed', 'BadProps.props.fill')).toBe(true);
    expect(fixture.output).not.toMatch(/full-bleed (GoodMembers|GoodProps)/u);
  });

  it('vocabulary/lookup: peek', () => {
    expect(reported('vocabulary/lookup', 'BadMembers.peek')).toBe(true);
    expect(fixture.output).not.toMatch(/lookup GoodMembers/u);
  });

  it('vocabulary/annotation: notes names', () => {
    for (const member of ['notesButton', 'notesTitle', 'notesEmpty'])
      expect(reported('vocabulary/annotation', `BadMembers.${member}`)).toBe(true);
    expect(fixture.output).not.toMatch(/annotation GoodMembers/u);
  });

  it('vocabulary/search: selectionFind and excerptLength', () => {
    expect(reported('vocabulary/search', 'BadMembers.selectionFind')).toBe(true);
    expect(reported('vocabulary/search', 'BadMembers.excerptLength')).toBe(true);
    expect(fixture.output).not.toMatch(/search GoodMembers/u);
  });

  it('vocabulary/count: plural counts without Count', () => {
    expect(reported('vocabulary/count', 'BadMembers.pagesLeft')).toBe(true);
    expect(reported('vocabulary/count', 'BadMembers.remainingPages')).toBe(true);
    expect(fixture.output).not.toMatch(/count GoodMembers/u);
  });

  it('adapter/type-reexport: core type used but not exported', () => {
    expect(reported('adapter/type-reexport', 'BookOptions')).toBe(true);
    expect(reported('adapter/type-reexport', 'MejiroReaderPreferences')).toBe(false);
  });

  it('vocabulary/message-key-collision: key equals a non-string member', () => {
    expect(reported('vocabulary/message-key-collision', 'MejiroMessages.pageNumber')).toBe(true);
    expect(reported('vocabulary/message-key-collision', 'MejiroMessages.remainingPages')).toBe(
      false,
    );
  });

  it('vue/slots-typed: undeclared slots and inline payloads', () => {
    expect(reported('vue/slots-typed', 'UndeclaredSlots.slots.header')).toBe(true);
    expect(reported('vue/slots-typed', 'InlineSlots.slots.cell')).toBe(true);
    expect(fixture.output).not.toMatch(/slots-typed (NamedSlots|DefaultSlot)/u);
  });

  it('vocabulary/predicate: boolean return without is/has/can/should', () => {
    expect(reported('vocabulary/predicate', 'matches')).toBe(true);
    expect(reported('vocabulary/predicate', 'narrows')).toBe(true);
    expect(reported('vocabulary/predicate', 'isMatch')).toBe(false);
    expect(reported('vocabulary/predicate', 'useProbeHook')).toBe(false);
  });

  it('structure/positional-boolean: boolean parameter', () => {
    expect(reported('structure/positional-boolean', 'boolFlag\\(loud\\)')).toBe(true);
    expect(reported('structure/positional-boolean', 'boolOptional\\(loud\\)')).toBe(true);
    expect(reported('structure/positional-boolean', 'boolOptions')).toBe(false);
  });

  it('structure/positional-same-type: same primitive, coordinate pairs exempt', () => {
    expect(reported('structure/positional-same-type', 'sameNumbers')).toBe(true);
    expect(reported('structure/positional-same-type', 'sameStrings')).toBe(true);
    for (const name of [
      'mixedPrimitives',
      'coordinatePair',
      'deltaPair',
      'deltaNamedPair',
      'clientPair',
      'sampleAt',
    ])
      expect(reported('structure/positional-same-type', name)).toBe(false);
  });
});
