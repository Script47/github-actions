# release

Tags the next version of a repository and publishes its GitHub release, using [semantic-release](https://github.com/semantic-release/semantic-release) and [conventional commits](https://www.conventionalcommits.org/).

- Reads the commits since the last version tag, and works out the next version from them.
- Tags that version as `v1.2.3`, and publishes a GitHub release whose notes list the changes.
- Attaches the files you list to the release.
- On a dry run, works out the next version and publishes nothing.

It never commits to your repository, and it doesn't comment on, or label, issues and pull requests.

## Usage

### A release with nothing to attach

Call the reusable workflow as a job of its own:

```yaml
name: Release

on:
  push:
    branches: [master]

jobs:
  release:
    uses: script47/github-actions/.github/workflows/release.yaml@v1.0.0
    permissions:
      contents: write
```

### A release with files to attach

Run the action as steps of the job that builds the files, so they aren't uploaded and downloaded again between jobs. The first step is a dry run that gives the build its version, and the last one tags the release and attaches the files:

```yaml
name: Release

on:
  push:
    branches: [master]

concurrency:
  group: release
  cancel-in-progress: false

jobs:
  release:
    runs-on: ubuntu-latest
    permissions:
      contents: write
    steps:
      - name: Checkout
        uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          fetch-depth: 0
          persist-credentials: false

      - name: Next version
        id: next
        uses: script47/github-actions/release@v1.0.0
        with:
          dry-run: true

      - name: Build
        run: make build VERSION="${VERSION:-dev}"
        env:
          VERSION: ${{ steps.next.outputs.version }}

      - name: Release
        uses: script47/github-actions/release@v1.0.0
        with:
          assets: |
            - path: dist/app.zip
              label: App
            - path: dist/licences.zip
```

Replace the build step with your own. The build runs on every push, so a broken build shows up straight away. When no release is due, the version is empty, and the build above uses `dev` instead.

## Inputs

| Input | Default | Description |
|---|---|---|
| `dry-run` | `false` | Work out the next version without tagging or publishing anything. |
| `assets` | none | The files to attach to the release, as a YAML list. |
| `github-token` | `${{ github.token }}` | The token that pushes the tag and publishes the release. |

Each item in `assets` has:

- `path`: the file's path from the repository's root. The file must exist when the release runs.
- `label`: optional. The text the release page shows for the file. Without a label, the page shows the file's name, such as `licences.zip` above.

An unknown key, or a path with no file, fails the step, so a release never goes out without one of its files.

The reusable workflow takes no inputs.

## Outputs

| Output | Description |
|---|---|
| `version` | The version released, or on a dry run the version that would be, such as `1.4.0`. It's empty when no release is due. |

The reusable workflow has the same output, for any later job that needs the version.

## Versions from commits

| Commit starts with | Version |
|---|---|
| `fix:` or `perf:` | patch (x.y.**z**) |
| `feat:` | minor (x.**y**.0) |
| `feat!:`, or any type with `!`, or a `BREAKING CHANGE:` footer | major (**x**.0.0) |
| `build:`, `chore:`, `ci:`, `docs:`, `refactor:`, `style:`, or `test:` | no release |

The first release is `1.0.0`.

## Your own config

By default, the action:

- releases from the repository's default branch;
- tags versions as `v1.2.3`;
- writes the release notes with the conventional commits preset;
- doesn't comment on, or label, issues and pull requests.

To change any of that, add a semantic-release config to your repository's root, such as `.releaserc.json`. The action then uses your config in full instead of its default.

- List the files to attach in your config's `@semantic-release/github` options. The action refuses the `assets` input alongside a config of your own.
- The action installs semantic-release's own plugins (commit-analyzer, release-notes-generator, github, and npm) and the `conventionalcommits` preset. Install any other plugin your config names in your repository.

## Requirements

- Check out the full history, with `fetch-depth: 0`, so the action can see the earlier tags and commits.
- Give the job the `contents: write` permission. A dry run needs it too, because semantic-release checks that it could push.
- Run it where Node is `^22.14.0 || >= 24.10.0`, as semantic-release 25 requires. The action uses the Node already on the runner, so it never changes the version your build uses. If the runner's Node is older, add `actions/setup-node` before the action.
- On a self-hosted runner, the reusable workflow needs runner 2.336.0 or newer. GitHub-hosted runners update themselves.
