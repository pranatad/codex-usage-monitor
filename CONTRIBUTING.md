# Contributing

Thanks for helping improve Codex Usage Monitor.

## Before opening a pull request

1. Use synthetic fixtures. Never commit real Codex sessions or credentials.
2. Keep the server read-only and bound to loopback by default.
3. Do not add telemetry or network calls without explicit discussion.
4. Preserve the rule that prompt and response content never reaches the dashboard API.
5. Run:

   ```bash
   npm test
   npm run check
   ```

## Pricing updates

Update `pricing.json` only from official OpenAI model or pricing pages. Change the `as_of` date and include the source URL. Unknown prices should remain unknown rather than being inferred.

## Pull requests

Keep changes focused and explain privacy or compatibility implications. New parser behavior should include a synthetic test fixture.
