import { describe, it, expect } from 'vitest';
import { crc32 } from '../../../../helpers/zipStore';
import { buildClaudeDesktopExtension, extensionManifest } from './claudeDesktopExtension';

// Reads a stored (uncompressed) zip back: name → text, checking each entry's CRC.
function unzip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder();
  const files = {};
  let at = 0;
  while (view.getUint32(at, true) === 0x04034b50) {
    const crc = view.getUint32(at + 14, true);
    const size = view.getUint32(at + 18, true);
    const nameLength = view.getUint16(at + 26, true);
    const name = decoder.decode(bytes.subarray(at + 30, at + 30 + nameLength));
    const data = bytes.subarray(at + 30 + nameLength, at + 30 + nameLength + size);
    expect(crc32(data)).toBe(crc);
    files[name] = decoder.decode(data);
    at += 30 + nameLength + size;
  }
  expect(view.getUint32(bytes.length - 22, true)).toBe(0x06054b50);
  expect(view.getUint16(bytes.length - 12, true)).toBe(Object.keys(files).length);
  return files;
}

const info = { id: '3f2a9c1e-0000-4000-8000-000000000000', name: 'Mira in Ashfall' };

describe('Claude Desktop extension', () => {
  it('computes the standard CRC-32', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('packs a manifest and the bridge into a .mcpb', () => {
    const { fileName, bytes } = buildClaudeDesktopExtension('https://gm.example:8214/mcp', info);
    const files = unzip(bytes);

    expect(fileName).toBe('nordvik-3f2a9c1e.mcpb');
    expect(Object.keys(files)).toEqual(['manifest.json', 'server/index.js']);
    expect(files['server/index.js']).toContain('NORDVIK_TOKEN');
    expect(JSON.parse(files['manifest.json'])).toEqual(extensionManifest('https://gm.example:8214/mcp', info));
  });

  it('asks for the token at install instead of carrying it', () => {
    const manifest = extensionManifest('http://192.168.1.5:8213/mcp', info);

    expect(manifest.manifest_version).toBe('0.3');
    expect(manifest.display_name).toBe('NordvikManager: Mira in Ashfall');
    expect(manifest.server.mcp_config).toEqual({
      command: 'node',
      args: ['${__dirname}/server/index.js'],
      env: { NORDVIK_URL: 'http://192.168.1.5:8213/mcp', NORDVIK_TOKEN: '${user_config.token}' },
    });
    expect(manifest.user_config.token).toMatchObject({ type: 'string', sensitive: true, required: true });
  });

  it('names a connection without an id after its name', () => {
    expect(extensionManifest('https://x/mcp', { name: 'Zoë & Co' }).name).toBe('nordvik-zoe-co');
  });
});
