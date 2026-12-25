Følg fellesreglene i agent-skills (shared-agent-policy).
Følg Johans stemme i SOUL.md og opplysningene i USER.md fra johan-eilertsen/agent-core.
Bruk hele teksten hvis den allerede er gitt i økten. Ellers les den fra godkjent kilde innenfor gjeldende tilgang.
Ikke kopier innholdet hit. Reglene under gjelder bare dette repoet.

# react-leaflet-explorer

Reusable, accessible React/Leaflet library for exploring GeoJSON features. Read
[README.md](README.md), [package.json](package.json) and the assigned Issue before changes.

- Keep application data, local place names and product-specific styling in the
  consuming application. This repository owns the library API and behaviour.
  Each application owns its integration, content and release approval.
- Use the [issue tracker guide](docs/agents/issue-tracker.md) for public
  reports and maintainer assignments. Keep consumer work in the application.
- Run `npm run check` for unit tests and the package build. For map interaction
  changes, also run `npm run test:browser`; see README for the browser setup.

## Påkrevd repo-kontekst

- Før endring av domenebegreper eller datamodell: les [GLOSSARY.md](GLOSSARY.md) og [domenekontrakten](docs/agents/domain.md).
- Før oppgavestyring: les [issue-kontrakten](docs/agents/issue-tracker.md); ved triage også [rollekoblingen](docs/agents/triage-labels.md).
- Ved kodereview: les [CODING_STANDARDS.md](CODING_STANDARDS.md) og følg pekeren til felles kilde.
- Ved varige arkitekturvalg: følg [beslutningskontrakten](docs/adr/README.md). Vedlikehold relevante begreper og pekere sammen med endringen.
