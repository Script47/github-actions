// Runs semantic-release for the release action. The action's inputs arrive as environment
// variables: DRY_RUN, ASSETS, and GITHUB_TOKEN.
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { cosmiconfig } from 'cosmiconfig';
import semver from 'semver';
import { parse } from 'yaml';

function fail(message) {
  // A workflow command needs %, CR, and LF escaped.
  const escaped = message.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
  console.log(`::error::${escaped}`);
  process.exit(1);
}

const cwd = process.cwd();

// semantic-release states the Node versions it supports. Check them first, so an old Node
// fails with a clear message rather than a stack trace.
const semanticReleasePackage = JSON.parse(
  readFileSync(new URL('./node_modules/semantic-release/package.json', import.meta.url), 'utf8'),
);
const nodeRange = semanticReleasePackage.engines.node;
if (!semver.satisfies(process.version, nodeRange)) {
  fail(
    `semantic-release ${semanticReleasePackage.version} needs Node ${nodeRange}, and this runner has ${process.version}. ` +
      'Add actions/setup-node with a supported version before this step.',
  );
}

const dryRunInput = process.env.DRY_RUN;
if (dryRunInput !== 'true' && dryRunInput !== 'false') {
  fail(`dry-run must be true or false, not "${dryRunInput}".`);
}
const dryRun = dryRunInput === 'true';

let shallow;
try {
  shallow = execFileSync('git', ['rev-parse', '--is-shallow-repository'], { cwd, encoding: 'utf8' }).trim();
} catch {
  fail(`${cwd} isn't a git repository. Check out the repository with actions/checkout before this step.`);
}
if (shallow === 'true') {
  fail(
    "The checkout is shallow, so semantic-release can't see the earlier tags and commits. " +
      'Set fetch-depth: 0 on actions/checkout.',
  );
}

const assets = parseAssets(process.env.ASSETS ?? '');

// A repository's own config, such as .releaserc.json, replaces the action's default in full.
const ownConfig = await cosmiconfig('release').search(cwd);
if (ownConfig && assets.length > 0) {
  fail(
    `This repository has its own semantic-release config, ${ownConfig.filepath}, which the action uses instead of its default. ` +
      'List the assets in that config, and remove the assets input.',
  );
}

if (!dryRun) {
  for (const { path } of assets) {
    const file = join(cwd, path);
    if (!existsSync(file) || !statSync(file).isFile()) {
      fail(`The asset ${path} doesn't exist. Build it before this step, or correct its path.`);
    }
  }
}

let options;
if (ownConfig) {
  console.log(`Using this repository's semantic-release config: ${ownConfig.filepath}`);
  options = { dryRun };
} else {
  options = {
    dryRun,
    branches: [await defaultBranch()],
    tagFormat: 'v${version}',
    plugins: [
      ['@semantic-release/commit-analyzer', { preset: 'conventionalcommits' }],
      ['@semantic-release/release-notes-generator', { preset: 'conventionalcommits' }],
      [
        '@semantic-release/github',
        { assets, successCommentCondition: false, failCommentCondition: false, releasedLabels: false },
      ],
    ],
  };
}

const { default: semanticRelease } = await import('semantic-release');

let result;
try {
  result = await semanticRelease(options, { cwd, env: process.env, stdout: process.stdout, stderr: process.stderr });
} catch (error) {
  fail(`semantic-release failed: ${error.message}`);
}

const version = result && result.nextRelease ? result.nextRelease.version : '';
appendFileSync(process.env.GITHUB_OUTPUT, `version=${version}\n`);

if (!version) {
  console.log('No release is due.');
} else if (dryRun) {
  console.log(`The next version is ${version}.`);
} else {
  console.log(`Released ${version}.`);
}

// Reads the assets input: a YAML list, each item with a path and an optional label.
function parseAssets(text) {
  if (text.trim() === '') {
    return [];
  }

  const example = 'For example:\n- path: dist/app.zip\n  label: App';

  let list;
  try {
    list = parse(text);
  } catch (error) {
    fail(`assets isn't valid YAML: ${error.message}`);
  }
  if (!Array.isArray(list)) {
    fail(`assets must be a YAML list, with one item for each file. ${example}`);
  }

  return list.map((item, index) => {
    const name = `assets item ${index + 1}`;
    if (item === null || typeof item !== 'object' || Array.isArray(item)) {
      fail(`${name} must have a path. ${example}`);
    }

    const unknownKeys = Object.keys(item).filter((key) => key !== 'path' && key !== 'label');
    if (unknownKeys.length > 0) {
      fail(`${name} has keys the action doesn't know: ${unknownKeys.join(', ')}. Use path, and optionally label.`);
    }

    if (typeof item.path !== 'string' || item.path.trim() === '') {
      fail(`${name} needs a path. ${example}`);
    }

    if (item.label === undefined) {
      return { path: item.path };
    }
    if (typeof item.label !== 'string' || item.label.trim() === '') {
      fail(`${name} has a label that isn't text. Quote it, or leave label out to show the file's name.`);
    }
    return { path: item.path, label: item.label };
  });
}

// The action releases from the repository's default branch, which the GitHub API reports.
async function defaultBranch() {
  const response = await fetch(`${process.env.GITHUB_API_URL}/repos/${process.env.GITHUB_REPOSITORY}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      'X-GitHub-Api-Version': '2022-11-28',
    },
  });
  if (!response.ok) {
    fail(`Couldn't read the repository's default branch from the GitHub API: ${response.status} ${response.statusText}.`);
  }
  const { default_branch: branch } = await response.json();
  return branch;
}
