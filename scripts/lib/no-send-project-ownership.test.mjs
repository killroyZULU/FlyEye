// @vitest-environment node
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { it, expect, vi } from 'vitest';
import { localNoSendProject } from './no-send-local-project.mjs';

vi.mock('node:child_process', () => ({ spawnSync: vi.fn() }));
vi.mock('./no-send-cli-artifact.mjs', () => ({ verifiedNoSendCliEnvironment: () => ({}) }));

it('preserves the credential fixture ownership receipt when startup stops before capture', () => {
  const missingReceipt = new Error('Synthetic ownership receipt incomplete.');
  const ownership = {
    networkLabel: ['--label', 'synthetic=owned'],
    networkCreated: vi.fn(),
    capture: vi.fn(),
    close: vi.fn(() => {
      throw missingReceipt;
    }),
  };
  const networkId = 'a'.repeat(64);
  let workspace;
  spawnSync.mockImplementation((executable, args) => {
    if (executable === 'docker') {
      if (args[0] === 'ps' || (['volume', 'network'].includes(args[0]) && args[1] === 'ls'))
        return { status: 0, stdout: '' };
      if (args[0] === 'network' && args[1] === 'create') {
        expect(args.slice(2, 4)).toEqual(ownership.networkLabel);
        return { status: 0, stdout: networkId + '\n' };
      }
    }
    if (executable === process.execPath && args[1] === 'start') {
      workspace = args[args.indexOf('--workdir') + 1];
      return { status: 1, stdout: '', stderr: 'synthetic startup failure' };
    }
    throw new Error('Unexpected synthetic command.');
  });
  const project = localNoSendProject(ownership);
  try {
    expect(() => project.start(true)).toThrow('No-send disposable command failed');
    expect(ownership.networkCreated).toHaveBeenCalledExactlyOnceWith(networkId);
    expect(ownership.capture).not.toHaveBeenCalled();
    const callsAfterStartup = spawnSync.mock.calls.length;
    expect(() => project.close()).toThrow(missingReceipt);
    expect(ownership.close).toHaveBeenCalledOnce();
    expect(spawnSync.mock.calls).toHaveLength(callsAfterStartup);
    expect(fs.existsSync(workspace)).toBe(true);
  } finally {
    // The helper allocated this temporary directory and every child invocation was mocked.
    if (workspace) fs.rmSync(workspace, { recursive: true });
  }
});
