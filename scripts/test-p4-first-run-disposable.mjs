// Linux only, with the retained @electric-sql/pglite 0.3.14 npm archive (Apache-2.0).
// node scripts/test-p4-first-run-disposable.mjs /absolute/path/to/engine.tgz
// The archive stays outside the application dependency graph. No installation, network or DB URL.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checkDisposableFirstRun } from './lib/p4-first-run-disposable-check.mjs';
import { readLifecycleMigrations } from './lib/local-lifecycle-migrations.mjs';

const archiveSha256 = '1e5a4ddec392f7edf604b5db8d679b822fab013c4004bbcb5ff58684d5712e38';
const archiveSize = 6803270;
const names = [
  'lost-ack',
  'lost-auth-read',
  'role-drift',
  'receipt-failure',
  'unowned-school',
  'foreign-auth',
];
const directory = fileURLToPath(new URL('../supabase/migrations', import.meta.url));

function verifiedArchive(file) {
  assert.equal(process.platform, 'linux');
  assert.equal(process.versions.node, '24.14.0');
  assert.equal(process.argv.length, 3);
  assert(path.isAbsolute(file));
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const info = fs.fstatSync(fd);
    assert(info.isFile() && info.size === archiveSize);
    const bytes = Buffer.alloc(archiveSize);
    assert.equal(fs.readSync(fd, bytes, 0, bytes.length, 0), bytes.length);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), archiveSha256);
    return bytes;
  } finally {
    fs.closeSync(fd);
  }
}

async function initialize(db) {
  // Provider catalogs inside an isolated PostgreSQL 17.5/WASM engine. This models
  // GoTrue/Storage rows for SQL integration; it does not run the GoTrue HTTP server.
  await db.exec(FIXTURE_CATALOGS);
  readLifecycleMigrations(directory); // verifies the entire migration source inventory
  for (const name of fs
    .readdirSync(directory)
    .filter((n) => n.endsWith('.sql'))
    .sort()) {
    let sql = fs.readFileSync(path.join(directory, name), 'utf8');
    if (name === '20260719000100_feat_001_identity_rbac.sql') {
      const extension = 'create extension if not exists pgcrypto with schema extensions;';
      assert(sql.includes(extension));
      sql = sql.replace(extension, ''); // pgcrypto is absent from the retained WASM build.
    }
    await db.exec(sql);
  }
}

const FIXTURE_CATALOGS = `
  create role anon; create role authenticated; create role service_role; create role supabase_auth_admin;
  create schema auth; create schema extensions; create schema storage;
  create table auth.users (id uuid primary key,email text unique,email_confirmed_at timestamptz,
    deleted_at timestamptz,banned_until timestamptz,is_anonymous boolean not null default false,
    role text default 'authenticated',aud text default 'authenticated',is_super_admin boolean default null,
    raw_app_meta_data jsonb not null default '{}');
  create table auth.mfa_factors(id uuid primary key,user_id uuid references auth.users(id),status text,
    factor_type text,created_at timestamptz,updated_at timestamptz);
  create table auth.sessions(id uuid primary key,user_id uuid references auth.users(id),factor_id uuid,aal text);
  create table auth.mfa_amr_claims(id uuid primary key,session_id uuid,authentication_method text,
    created_at timestamptz,updated_at timestamptz);
  create function auth.uid() returns uuid language sql as $$select null::uuid$$;
  create table storage.buckets (id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
  create table storage.objects(id uuid primary key,bucket_id text,name text,metadata jsonb);
  create function extensions.digest(text,text) returns bytea language sql as
    $$select pg_catalog.sha256(convert_to($1,'utf8')) where $2='sha256'$$;
  create function extensions.digest(bytea,text) returns bytea language sql as
    $$select pg_catalog.sha256($1) where $2='sha256'$$;`;

async function run() {
  const bytes = verifiedArchive(process.argv[2]);
  const parent = fs.realpathSync(os.tmpdir());
  const home = fs.mkdtempSync(path.join(parent, 'flyeye-p4-pglite-'));
  const identity = fs.lstatSync(home, { bigint: true });
  try {
    execFileSync(
      '/usr/bin/tar',
      [
        '--extract',
        '--gzip',
        '--file',
        '-',
        '--no-same-owner',
        '--no-same-permissions',
        '--directory',
        home,
      ],
      { input: bytes, stdio: ['pipe', 'ignore', 'ignore'], timeout: 15000 },
    );
    const { PGlite } = await import(pathToFileURL(path.join(home, 'package', 'dist', 'index.js')));
    for (const kind of names) {
      const db = new PGlite('memory://');
      let phase = 'initialize';
      try {
        await initialize(db);
        phase = 'recovery';
        await checkDisposableFirstRun(db, kind);
      } catch (error) {
        const proofLine = error?.stack?.match(/p4-first-run-disposable-check\.mjs:(\d+):\d+/)?.[1];
        console.error(kind, phase, 'failed at proof line', proofLine || 'unknown');
        throw error;
      } finally {
        await db.close();
        assert(db.closed);
      }
      console.log(kind + ': passed; disposable database closed');
    }
  } finally {
    assert.equal(fs.realpathSync(home), home);
    assert.equal(path.dirname(home), parent);
    const info = fs.lstatSync(home, { bigint: true });
    assert(
      info.isDirectory() &&
        info.dev === identity.dev &&
        info.ino === identity.ino &&
        info.uid === BigInt(process.geteuid()),
    );
    fs.rmSync(home, { recursive: true });
    assert(!fs.existsSync(home));
  }
}

try {
  await run();
} catch {
  console.error('Disposable first-run proof incomplete.');
  process.exitCode = 1;
}
