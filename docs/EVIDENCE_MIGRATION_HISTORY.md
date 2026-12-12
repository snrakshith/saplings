# Evidence migration history

Historical release snapshots (260 files) are removed from this branch. The complete originals remain in [the pinned pre-migration revision](https://github.com/snrakshith/saplings/tree/dbe413a7ff87a627745a485fd46559558f1cbe91/docs/evidence). They describe past source revisions and are not current qualification evidence.

- [history-v0.10.0](https://github.com/snrakshith/saplings/tree/dbe413a7ff87a627745a485fd46559558f1cbe91/docs/evidence/history-v0.10.0)
- [history-v0.11.0](https://github.com/snrakshith/saplings/tree/dbe413a7ff87a627745a485fd46559558f1cbe91/docs/evidence/history-v0.11.0)
- [history-v0.12.0](https://github.com/snrakshith/saplings/tree/dbe413a7ff87a627745a485fd46559558f1cbe91/docs/evidence/history-v0.12.0)
- [history-v0.13.0](https://github.com/snrakshith/saplings/tree/dbe413a7ff87a627745a485fd46559558f1cbe91/docs/evidence/history-v0.13.0)
- [history-v0.14.0](https://github.com/snrakshith/saplings/tree/dbe413a7ff87a627745a485fd46559558f1cbe91/docs/evidence/history-v0.14.0)
- [history-v0.15.0](https://github.com/snrakshith/saplings/tree/dbe413a7ff87a627745a485fd46559558f1cbe91/docs/evidence/history-v0.15.0)
- [history-v0.16.0](https://github.com/snrakshith/saplings/tree/dbe413a7ff87a627745a485fd46559558f1cbe91/docs/evidence/history-v0.16.0)
- [history-v0.4.0](https://github.com/snrakshith/saplings/tree/dbe413a7ff87a627745a485fd46559558f1cbe91/docs/evidence/history-v0.4.0)
- [history-v0.5.0](https://github.com/snrakshith/saplings/tree/dbe413a7ff87a627745a485fd46559558f1cbe91/docs/evidence/history-v0.5.0)
- [history-v0.6.0](https://github.com/snrakshith/saplings/tree/dbe413a7ff87a627745a485fd46559558f1cbe91/docs/evidence/history-v0.6.0)
- [history-v0.7.0](https://github.com/snrakshith/saplings/tree/dbe413a7ff87a627745a485fd46559558f1cbe91/docs/evidence/history-v0.7.0)
- [history-v0.8.0](https://github.com/snrakshith/saplings/tree/dbe413a7ff87a627745a485fd46559558f1cbe91/docs/evidence/history-v0.8.0)
- [history-v0.8.1](https://github.com/snrakshith/saplings/tree/dbe413a7ff87a627745a485fd46559558f1cbe91/docs/evidence/history-v0.8.1)
- [history-v0.8.2](https://github.com/snrakshith/saplings/tree/dbe413a7ff87a627745a485fd46559558f1cbe91/docs/evidence/history-v0.8.2)
- [history-v0.8.3](https://github.com/snrakshith/saplings/tree/dbe413a7ff87a627745a485fd46559558f1cbe91/docs/evidence/history-v0.8.3)
- [history-v0.8.4](https://github.com/snrakshith/saplings/tree/dbe413a7ff87a627745a485fd46559558f1cbe91/docs/evidence/history-v0.8.4)
- [history-v0.9.0](https://github.com/snrakshith/saplings/tree/dbe413a7ff87a627745a485fd46559558f1cbe91/docs/evidence/history-v0.9.0)

## Current qualification

The default operator manifest is now `scripts/release/evidence/release-gates.json`. All required gates remain pending until source-bound evidence is independently reviewed as applicable. Preflight output is now written to the ignored `quality-results/evidence/checks/` directory and uploaded by CI. The remaining 21 files have been retired from the former directory; the two substantive SaaS audit records are preserved in `docs/technical-specifications/`. Platform config JSON and preflight output are generated under ignored `quality-results/evidence/`. No historical PASS is carried forward as a new approval.

## Merge blockers

- Run a complete tracked-file reference scan for historical snapshot paths and repair active references using pinned links.
- Verify all repository consumers and repair any remaining active references before merge.
- Run build, tests, documentation checks, release preflight, and release gate negative tests; confirm scripts do not recreate retired paths.
