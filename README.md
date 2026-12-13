# CodeBot-Phone

This repository has the CodeBot phone app (iPhone and Android) and its over-the-air update service.

CodeBot is split into 4 repositories:

- [ibrahimbisen/CodeBot](https://github.com/ibrahimbisen/CodeBot): the Mac app (and the shared packages)
- [ibrahimbisen/CodeBot-Phone](https://github.com/ibrahimbisen/CodeBot-Phone): the phone app
- [ibrahimbisen/CodeBot-Servers](https://github.com/ibrahimbisen/CodeBot-Servers): the servers
- [ibrahimbisen/CodeBot-Extension](https://github.com/ibrahimbisen/CodeBot-Extension): the browser extension

## Contents

- `apps/mobile`: the phone app (Expo / React Native).
- `apps/mobile-updates`: the over-the-air update service (Cloudflare Worker).
- `scripts/`: phone build, release and test scripts (`mobile-*.ts`, `publish-mobile-release.ts`). Some end-to-end tests also need the Mac app code; run those in a checkout that has both.
- `packages/`: copies of the shared packages. See [SHARED-PACKAGES.md](SHARED-PACKAGES.md).

The history of these folders comes from the Mac app repository.

## Check

```sh
bun install --ignore-scripts
bun run typecheck
```

License: PolyForm Noncommercial 1.0.0 (see LICENSE and NOTICE).
