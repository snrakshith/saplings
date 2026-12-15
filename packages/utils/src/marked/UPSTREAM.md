# Marked

Upstream markedjs/marked@v18.4.1; complete TypeScript library source, compiled locally. CLI not included.

- src/Hooks.ts (82e4b5345bb41a688687243bd65be1339aee3c1f)
- src/Instance.ts (1e1bc3e12737ed69c9aca748e9695a5fec49c4a9)
- src/Lexer.ts (14ce8e82b74458b450203a2b324b88cb291c3fdf)
- src/MarkedOptions.ts (69bb7c05c9ebcafbdc7a2cfb41b7e7ca260ae8e0)
- src/Parser.ts (65251ed011eb86c22289875171040204986f4171)
- src/Renderer.ts (76b058c520474d58c13e3ca7562ab80db6c22c34)
- src/TextRenderer.ts (c0aa8fd49b13a5bfca19fcee525db9927bfe48d9)
- src/Tokenizer.ts (53d6762393aa8204b8d432f0daa42d7fbb3d817d)
- src/Tokens.ts (afc5dd75ee433d9d91a39b831c8e48c3c6e6c584)
- src/defaults.ts (28314f367dbee6f8bb061baa1581c0dac20f65a6)
- src/helpers.ts (2e143671f0ba3ef089922ed448c92d3753e7784f)
- src/marked.ts (685e4728244b9e41b22c5502354d3ac3a836474d)
- src/rules.ts (4dc337901f3254c2556ce2c1346442c164fbaeca)
- LICENSE (4bd2d4a084987ab634893a29f72ff6d1a67bf658)

Local security hardening: inline comments use a direct grammar expression; link-label code-span alternatives require complete backtick runs to avoid ambiguous repeated backtracking. Markdown output remains unsanitized; callers must sanitize HTML for untrusted input.

PR #159 follow-up: link-label code-span tokens are captured atomically and consumed by backreference, with unmatched backtick runs restricted to the label end. Tokenizer preserves the original capture layout for URLs, titles, and references. Regression cases exercise inline links, images, reference links, literal backticks and malformed candidates.

PR #159 second follow-up: CodeQL still reported both repeated label patterns after the atomic-backreference attempt. Replaced both patterns with a deterministic scanner for nested brackets, escaped characters and backtick runs; URL/title and reference suffix parsing remain anchored. Retained native RegExp execution operations via a subclass (the scanner-backed rule's `.source` is no longer a representation of the label grammar). Existing global search token bounds remain in effect.
