# Code Style

## TypeScript
- Use explicit return types for exported functions.
- Prefer interfaces for public contracts.
- Avoid default exports.
- Keep files focused on one responsibility.

## NestJS
- Separate presentation, application, and domain concerns.
- Place guards and decorators in core.
- Keep controller thin and delegate to services.

## Next.js
- Use route groups for shop and admin separation.
- Keep data fetching isolated from presentational components.
- Place shared utilities in frontend/src/lib.

## Error Handling
- Use consistent error response shape.
- Do not expose internal stack traces to clients.

## Logging
- Use structured logs.
- Avoid logging secrets and personal data.
