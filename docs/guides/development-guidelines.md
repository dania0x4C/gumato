# Development Guidelines

## 1. Scope
- This repository manages a farm commerce platform.
- Implementation starts after architecture and conventions are fixed.

## 2. Repository Layout
- backend: API server and domain contexts.
- frontend: web client and route groups.
- docs: project guides and standards.

## 3. Naming Rules
- Directory names use kebab-case.
- TypeScript files use kebab-case.
- Classes use PascalCase.
- Variables and functions use camelCase.
- Constants use UPPER_SNAKE_CASE.

## 4. API Conventions
- Customer APIs use /api.
- Admin APIs use /api/admin.
- DTOs must be split between customer and admin responses.
- Sensitive fields are only returned in admin DTOs.

## 5. Domain Conventions
- Context-first structure under backend/src/contexts.
- Entity, DTO, service, controller are grouped by context.
- Payment strategy must be interface-first.

## 6. Formatting Rules
- Use Prettier with repository root configuration.
- Use LF line endings in all text files.
- Keep one statement per line for readability.
- Keep import ordering stable and grouped.

## 7. Branch and Commit Rules
- Branch prefix: feat/, fix/, chore/, docs/, refactor/, test/.
- Commit format: type(scope): summary.
- Keep one logical change per commit.

## 8. Environment Rules
- Never commit real .env files.
- Commit only .env.example templates.
- Secrets must be injected from runtime environment.

## 9. Review Checklist
- Naming rule compliance.
- API path and role separation.
- DTO separation for sensitive data.
- Formatting consistency.
- No unrelated file changes.
