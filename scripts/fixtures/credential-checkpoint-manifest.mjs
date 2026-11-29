import { pathToFileURL } from 'node:url';
import { proofStorageImage } from './credential-proof-storage.mjs';

const registry = 'https://public.ecr.aws';
const repository = 'supabase/storage-api';
const manifestUrl = registry + '/v2/' + repository + '/manifests/';
const accept = [
  'application/vnd.oci.image.index.v1+json',
  'application/vnd.docker.distribution.manifest.list.v2+json',
  'application/vnd.oci.image.manifest.v1+json',
  'application/vnd.docker.distribution.manifest.v2+json',
].join(', ');

export async function checkStorageManifests(request = fetch) {
  const tag = /^public\.ecr\.aws\/supabase\/storage-api:(v\d+\.\d+\.\d+)$/.exec(
    proofStorageImage,
  )?.[1];
  if (!tag) return 'pin: unexpected reference';
  const options = { redirect: 'error', signal: AbortSignal.timeout(15000) };
  let stage = 'anonymous registry access';
  try {
    const grant = await request(
      registry +
        '/token/?service=public.ecr.aws&scope=' +
        encodeURIComponent('repository:' + repository + ':pull'),
      options,
    );
    if (!grant.ok) return stage + ': HTTP ' + grant.status;
    const { token } = await grant.json();
    if (typeof token !== 'string' || !token) return stage + ': missing token';
    const headers = { Accept: accept, Authorization: 'Bearer ' + token };
    stage = 'tag manifest';
    const index = await request(manifestUrl + tag, { ...options, headers });
    if (!index.ok) return stage + ': HTTP ' + index.status;
    const manifests = (await index.json()).manifests;
    if (!Array.isArray(manifests)) return stage + ': missing index';
    const target = manifests.find(
      (entry) => entry?.platform?.os === 'linux' && entry.platform.architecture === 'amd64',
    );
    if (!target) return stage + ': linux/amd64 absent';
    if (typeof target.digest !== 'string' || !/^sha256:[0-9a-f]{64}$/.test(target.digest))
      return stage + ': invalid descriptor';
    stage = 'linux/amd64 manifest';
    const manifest = await request(manifestUrl + target.digest, { ...options, headers });
    if (!manifest.ok) return stage + ': HTTP ' + manifest.status;
    const layers = (await manifest.json()).layers;
    return Array.isArray(layers) && layers.length > 0 ? 'passed' : stage + ': missing layers';
  } catch {
    return stage + (options.signal.aborted ? ': timeout' : ': transport or unreadable response');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await checkStorageManifests();
  console.log('Pinned Storage registry check: ' + result + '.');
  if (result !== 'passed') process.exitCode = 1;
}
