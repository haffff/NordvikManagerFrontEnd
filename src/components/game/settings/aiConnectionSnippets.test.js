import { describe, it, expect } from 'vitest';
import { AI_APPS } from './aiConnectionSnippets';

const desktop = AI_APPS.find((app) => app.id === 'claude-desktop');
const argsFor = (url) => JSON.parse(desktop.snippet(url, 'nmat_x')).mcpServers.nordvik.args;

describe('Claude Desktop setup', () => {
  it('runs mcp-remote with the token', () => {
    expect(argsFor('https://gm.example/mcp')).toEqual(['-y', 'mcp-remote', 'https://gm.example/mcp', '--header', 'Authorization:Bearer nmat_x']);
  });

  it('lets mcp-remote use a plain http address', () => {
    expect(argsFor('http://192.168.1.5:8213/mcp')).toContain('--allow-http');
  });

  it('says where the config file is', () => {
    expect(desktop.where).toContain('%APPDATA%\\Claude\\');
    expect(desktop.where).toContain('~/Library/Application Support/Claude/');
  });
});
