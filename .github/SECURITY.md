# Security policy

## Reporting a vulnerability

Please do not open a public issue for a security problem. Use **Report a vulnerability** on the
repository's Security tab (GitHub's private vulnerability reporting). Say what you found, how to
reproduce it and what an attacker could do with it. The report is acknowledged as soon as the
maintainer sees it, and you will be told when it is fixed.

## What is covered

The latest release. The parts a report is most useful for:

- the room server (`apps/server`): the WebSocket protocol, room passwords, seat and host handling,
  the HTTP API and the metrics endpoint;
- the page (`apps/web`): script injection through names, room texts, imported replays, boards or
  settings files, and the service worker;
- the deployment files (`deploy/`, `Dockerfile`, `compose.yaml`): a default that leaves a service open.

## What the project collects

Operators read [docs/PRIVACY.md](../docs/PRIVACY.md) for the usage data the server can store (no IP
addresses are kept).
