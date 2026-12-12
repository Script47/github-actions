# github-actions

GitHub Actions for my projects, one per folder. Each folder's README shows how to use it.

## Actions

| Action | Description |
|---|---|
| [release](release/) | Tags the next version and publishes its GitHub release, from conventional commits |

## Conventions

These actions are opinionated: they cover what my projects need rather than every option, and they're hardened by default.

### Inputs and outputs

- Name inputs and outputs in lower case with hyphens, such as `dry-run`, as GitHub's own actions do.
- Take explicit inputs rather than patterns to interpret. For example, the release action takes each file to attach as a `path` with an optional `label`.
- Fail with a message that says what to fix, rather than carry on and do less. For example, the release action stops when a file it should attach is missing.

### Security

- Pin each third-party action by commit hash, with its version in a comment.
- Pass inputs to scripts through environment variables, never by writing `${{ }}` into a script.
- Give each job only the permissions it needs, and check out with `persist-credentials: false`.
- Pin each npm package to an exact version in a lockfile, and install with `--ignore-scripts`.

### Files

- Put each action in a folder named after it, with its `action.yaml`, its README, and any script it runs.
- Put a reusable workflow for an action in `.github/workflows/`, named after the action, since GitHub looks for reusable workflows only there.

## Versions

A project pins a released version:

```yaml
- uses: script47/github-actions/release@v1.0.0
```

A project changes only when it moves to a new version. Until `v1.0.0` is released, pin `@master`.

Commits to this repository are [conventional commits](https://www.conventionalcommits.org/), and the release action works out each version from them, as [release/README.md](release/README.md#versions-from-commits) describes.
