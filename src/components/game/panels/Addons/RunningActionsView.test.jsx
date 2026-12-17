import { vi, describe, it, expect, beforeEach } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import { renderWithProviders } from '../../../../setupTests';

// The Actions panel's Running view: a GM sees and stops running actions without debug mode.

vi.mock('../../../../helpers/transport', () => ({
  ActiveWebHelper: { getAsync: vi.fn(), postAsync: vi.fn() },
}));

import { ActiveWebHelper as WebHelper } from '../../../../helpers/transport';
import { RunningActionsView, runTree, formatDuration } from './RunningActionsView';

const now = Date.now();
const iso = (msAgo) => new Date(now - msAgo).toISOString();
const runs = [
  { runId: 'root', actionName: 'cast', parentRunId: null, startedBy: 'Alice', startedAt: iso(65000), state: 'WaitingForInput', currentStep: 'ExecuteAction' },
  { runId: 'sub', actionName: 'ask target', parentRunId: 'root', startedBy: null, startedAt: iso(60000), state: 'WaitingForInput', currentStep: 'RequestUserInput' },
  { runId: 'hook', actionName: 'on join', parentRunId: null, startedBy: null, startedAt: iso(1000), state: 'Completed', finishedAt: iso(500) },
];

describe('runTree', () => {
  it('puts sub-actions under their caller, newest runs first', () => {
    const tree = runTree(runs);
    expect(tree.map((n) => n.run.runId)).toEqual(['hook', 'root']);
    expect(tree[1].children.map((n) => n.run.runId)).toEqual(['sub']);
  });

  it('lists a sub-action on its own once its caller is gone', () => {
    expect(runTree([runs[1]]).map((n) => n.run.runId)).toEqual(['sub']);
  });
});

it('formats durations', () => {
  expect(formatDuration(5400)).toBe('5s');
  expect(formatDuration(65000)).toBe('1m 5s');
  expect(formatDuration(3720000)).toBe('1h 2m');
});

describe('RunningActionsView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    WebHelper.getAsync.mockResolvedValue(runs);
    WebHelper.postAsync.mockResolvedValue({});
  });

  it('shows who started each run and its sub-actions, and stops a run after confirming', async () => {
    renderWithProviders(<RunningActionsView />);

    expect(await screen.findByText('cast')).toBeInTheDocument();
    expect(screen.getByText(/Started by Alice/)).toBeInTheDocument();
    expect(screen.getByText('↳ ask target')).toBeInTheDocument();
    expect(screen.getByText(/Started by a trigger or the game/)).toBeInTheDocument();

    // Only running top-level runs can be stopped.
    const stops = screen.getAllByRole('button', { name: /Stop/ });
    expect(stops).toHaveLength(1);
    fireEvent.click(stops[0]);
    expect(WebHelper.postAsync).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Stop it' }));

    await waitFor(() => expect(WebHelper.postAsync).toHaveBeenCalledWith('addon/KillAction?runId=root', null));
  });

  it('says when nothing runs', async () => {
    WebHelper.getAsync.mockResolvedValue([]);
    renderWithProviders(<RunningActionsView />);
    expect(await screen.findByText('No actions are running.')).toBeInTheDocument();
  });
});
