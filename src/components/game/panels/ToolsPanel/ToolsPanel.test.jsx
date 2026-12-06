import React from 'react';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { renderWithProviders } from '../../../../setupTests';

vi.mock('@hlorenzi/react-dockable', () => ({
  useContentContext: () => ({ setTitle: vi.fn(), setPreferredSize: vi.fn() }),
}));
vi.mock('../../../uiComponents/base/BasePanel', () => ({ BasePanel: ({ children }) => <div>{children}</div> }));
vi.mock('../../../uiComponents/hooks/useBattleMapName', () => ({ default: () => 'Map' }));
let dims = { width: 300, height: 800 };
vi.mock('../../../uiComponents/hooks/useDimensions', () => ({ useDimensions: () => dims }));
vi.mock('../../../uiComponents/hooks/useCustomLayers', () => ({ useCustomLayers: () => ({ layers: [] }) }));
const noTools = [];
vi.mock('../../../BattleMap/mapToolsStore', () => ({ getMapTools: () => noTools, subscribeMapTools: () => () => {} }));

let canEdit = false;
vi.mock('../../../../contexts/PermissionsContext', () => ({
  usePermissions: () => ({ hasEntityPermission: () => canEdit }),
}));

const sendCommand = vi.fn();
const sendCommandAsync = vi.fn();
vi.mock('../../../../ClientMediator', () => ({
  default: {
    sendCommand: (...args) => sendCommand(...args),
    sendCommandAsync: (...args) => sendCommandAsync(...args),
    sendCommandWaitForRegisterAsync: vi.fn(),
    register: vi.fn(),
    unregister: vi.fn(),
  },
}));

import { ToolsPanel } from './ToolsPanel';
import { AddTextOptions } from './AddTextOptions';
import { AreaOptions } from './AreaOptions';

beforeEach(() => {
  dims = { width: 300, height: 800 };
  localStorage.clear();
  sendCommandAsync.mockReset();
  sendCommand.mockReset();
  sendCommand.mockImplementation((panel, command) => {
    if (command === 'GetSelectedMap') return { id: 'map-1' };
    if (command === 'GetCreateElement') return { fill: 'red', stroke: 'black', radius: 100, fontSize: 40 };
    return undefined;
  });
});

describe('ToolsPanel — Sketch', () => {
  it('a player who cannot edit the map gets Sketch, but not the drawing or shape tools', () => {
    canEdit = false;
    renderWithProviders(<ToolsPanel battleMapId="bm-1" />);

    expect(screen.getByText('Sketch')).toBeInTheDocument();
    expect(screen.queryByText('Paint')).toBeNull();
    expect(screen.queryByText('Circle')).toBeNull();
  });

  it('Sketch turns on free drawing in sketch mode', async () => {
    canEdit = true;
    renderWithProviders(<ToolsPanel battleMapId="bm-1" />);

    await userEvent.click(screen.getByText('Sketch'));

    expect(sendCommand).toHaveBeenCalledWith('BattleMap', 'SetFreeDrawMode',
      expect.objectContaining({ contextId: 'bm-1', enabled: true, sketch: true }));
  });
});

describe('ToolsPanel — Area', () => {
  const started = () => sendCommandAsync.mock.calls.filter(([, command, data]) => command === 'SetSimpleCreateMode' && data.enabled).at(-1)?.[2];

  it('replaces Rectangle and Circle: one Area tool, a dashed translucent rectangle by default', async () => {
    canEdit = true;
    renderWithProviders(<ToolsPanel battleMapId="bm-1" />);
    expect(screen.queryByText('Rectangle')).toBeNull();
    expect(screen.queryByText('Circle')).toBeNull();

    await userEvent.click(screen.getByText('Area'));

    const data = started();
    expect(data).toMatchObject({ contextId: 'bm-1', type: 'Area', withSizing: 'box' });
    expect(data.element.type).toBe('rect');
    expect(data.element.strokeDashArray).toEqual([12, 8]);
    expect(data.element.fill.endsWith(',0.25)')).toBe(true);
  });

  it('starts as last set in this browser: a polygon drawn a click per corner', async () => {
    canEdit = true;
    localStorage.setItem('nm_drawToolSettings', JSON.stringify({ Area: { shape: 'polygon', style: 'solid', color: 'rgba(10,20,30,1)' } }));
    renderWithProviders(<ToolsPanel battleMapId="bm-1" />);

    await userEvent.click(screen.getByText('Area'));

    const data = started();
    expect(data.withSizing).toBe('points');
    expect(data.element.type).toBe('polygon');
    expect(data.element.fill).toBe('rgba(10,20,30,1)');
    expect(data.element.strokeDashArray).toBeNull();
  });
});

describe('Area options', () => {
  it('another shape is remembered and starts the tool again with it', async () => {
    renderWithProviders(<AreaOptions battleMapId="bm-1" fallbackColor="rgba(200,0,0,1)" />);

    await userEvent.click(screen.getByRole('button', { name: 'Circle' }));

    expect(JSON.parse(localStorage.getItem('nm_drawToolSettings')).Area.shape).toBe('circle');
    const restarted = sendCommandAsync.mock.calls.at(-1)[2];
    expect(restarted).toMatchObject({ withSizing: 'radius', type: 'Area' });
  });

  it('a style change restyles the shape being drawn, without starting over', async () => {
    const element = { fill: 'x' };
    sendCommand.mockImplementation((panel, command) => (command === 'GetCreateElement' ? element : undefined));
    renderWithProviders(<AreaOptions battleMapId="bm-1" fallbackColor="rgba(200,0,0,1)" />);

    await userEvent.click(screen.getByRole('button', { name: 'Solid' }));

    expect(element).toMatchObject({ fill: 'rgba(200,0,0,1)', stroke: 'rgba(0,0,0,1)', strokeDashArray: null });
    expect(sendCommandAsync).not.toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem('nm_drawToolSettings')).Area.style).toBe('solid');
  });
});

describe('Text options — sized by dragging, no static size field', () => {
  it('the text options have no font size field', () => {
    renderWithProviders(<AddTextOptions battleMapId="bm-1" />);
    expect(screen.queryByDisplayValue('40')).toBeNull();
  });
});

// Icon buttons were a fixed 50px with 5px margins: a panel narrower than that scrolled
// sideways and cut them off. In a narrow column they shrink to the panel's width.
describe('ToolsPanel — narrow', () => {
  it('a narrow, tall panel gets the icon column whose buttons shrink to fit', () => {
    dims = { width: 48, height: 800 };
    const { container } = renderWithProviders(<ToolsPanel battleMapId="bm-1" />);

    expect(container.querySelector('.nm_toolsIcons')).not.toBeNull();
  });

  it('a short, wide panel keeps its row of fixed-size icons', () => {
    dims = { width: 600, height: 120 };
    const { container } = renderWithProviders(<ToolsPanel battleMapId="bm-1" />);

    expect(container.querySelector('.nm_toolsIcons')).toBeNull();
  });
});
