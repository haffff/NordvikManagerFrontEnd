import { describe, it, expect } from 'vitest';
import { upgradeSteps, translateData, oldStepTypes } from './stepAliases';

const aliases = [
  { old: 'ChangeMap', new: 'Map', set: [{ field: 'Operation', value: 'Show' }], rename: [] },
  { old: 'OldThing', new: 'Thing', set: [], rename: [{ from: 'Target', to: 'Id' }] },
];

describe('stepAliases', () => {
  it('shows an old step in its new form', () => {
    const steps = [{ id: 'a', Type: 'ChangeMap', Data: { MapId: '%map%' } }];

    const { steps: out, count } = upgradeSteps(steps, aliases);

    expect(count).toBe(1);
    expect(out[0]).toEqual({ id: 'a', Type: 'Map', Data: { MapId: '%map%', Operation: 'Show' } });
    expect(steps[0].Type).toBe('ChangeMap'); // the input is left alone
  });

  it('upgrades steps inside If and For Each blocks', () => {
    const steps = [{
      id: 'if', Type: 'If', Data: {
        Condition: 'x',
        Then: [{ id: 't', Type: 'ForEach', Data: { Do: [{ id: 'd', Type: 'ChangeMap', Data: {} }] } }],
        Else: [{ id: 'e', Type: 'ChangeMap', Data: {} }],
      },
    }];

    const { steps: out, count } = upgradeSteps(steps, aliases);

    expect(count).toBe(2);
    expect(out[0].Data.Then[0].Data.Do[0].Type).toBe('Map');
    expect(out[0].Data.Else[0].Data.Operation).toBe('Show');
  });

  it('gives the same list back when nothing is old', () => {
    const steps = [{ id: 'a', Type: 'Map', Data: { Operation: 'Create' } }];

    const result = upgradeSteps(steps, aliases);

    expect(result.count).toBe(0);
    expect(result.steps).toBe(steps);
  });

  it('renames fields and replaces a set field, ignoring case', () => {
    expect(translateData(aliases[1], { target: 'x', Other: 1 })).toEqual({ Id: 'x', Other: 1 });
    expect(translateData(aliases[0], { operation: 'Delete' })).toEqual({ Operation: 'Show' });
  });

  it('reads the older map form of set and rename too', () => {
    expect(translateData({ set: { Operation: 'Show' }, rename: { Target: 'Id' } }, { Target: 'x' })).toEqual({ Id: 'x', Operation: 'Show' });
  });

  it('lists the old step types', () => {
    expect(oldStepTypes(aliases)).toEqual(['ChangeMap', 'OldThing']);
    expect(oldStepTypes(undefined)).toEqual([]);
  });
});
