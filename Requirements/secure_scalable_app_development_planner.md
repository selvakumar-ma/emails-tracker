# Secure & Scalable App Development Planner

## A practical build plan to prevent common vibe-coding failures

**Purpose:** Use this planner before, during, and after building an
application with AI coding tools. It is designed for web apps, mobile
apps, APIs, and SaaS products. Adapt the stack and controls to the
actual project.

> **Core rule:** Do not treat generated code as production-ready until
> it has been reviewed, tested, secured, monitored, and backed up.

------------------------------------------------------------------------

## 1. Project definition and system design

### 1.1 Define the product before coding

-   [ ] Write the problem the app solves and who will use it.
-   [ ] List the main user journeys and business rules.
-   [ ] Define user roles and what each role can and cannot do.
-   [ ] Identify sensitive data: personal information, credentials,
    payment data, business records, and uploaded files.
-   [ ] Define expected usage now and at 10x and 100x growth.
-   [ ] Set measurable performance targets (for example, API latency and
    availability).
-   [ ] Identify legal, privacy, and industry requirements that apply.

### 1.2 Create the architecture

-   [ ] Draw a system architecture diagram before implementation.
-   [ ] Separate frontend, backend/API, database, file storage, and
    background jobs.
-   [ ] Keep business rules in trusted backend services, not only in the
    frontend.
-   [ ] Define API contracts, request/response formats, and error
    formats.
-   [ ] Choose a supported, maintained technology stack.
-   [ ] Define development, staging, and production environments.
-   [ ] Document major technical decisions and why they were made.

**Architecture review questions** - Can the backend enforce every
important permission? - Can one component fail without taking down the
whole app? - Can database changes be deployed safely? - Can the system
be monitored and restored? - What happens when traffic or data grows
10x?

------------------------------------------------------------------------

## 2. Security planner

Use a recognised secure-development baseline such as OWASP ASVS and the
OWASP Top 10. Security must be designed into every layer.

### 2.1 Secrets and API keys

-   [ ] Never put private API keys, database credentials, service-role
    keys, or signing secrets in frontend code.
-   [ ] Store secrets in environment variables or a managed secrets
    service.
-   [ ] Ensure `.env` and secret files are excluded from Git.
-   [ ] Commit a `.env.example` containing placeholder values only.
-   [ ] Rotate any secret that was ever exposed.
-   [ ] Use separate credentials for development, staging, and
    production.
-   [ ] Give each credential only the permissions it needs.

### 2.2 Authentication

-   [ ] Use a trusted authentication implementation or a carefully
    reviewed standard protocol.
-   [ ] Hash passwords with a modern password-hashing algorithm such as
    Argon2id or bcrypt using appropriate settings.
-   [ ] Never store plaintext passwords or reversible password
    encryption.
-   [ ] Use secure, HTTP-only, appropriately configured cookies when
    using cookie-based sessions.
-   [ ] Set session expiry and provide secure logout and session
    revocation.
-   [ ] Add multi-factor authentication for administrators and other
    high-risk accounts.
-   [ ] Protect password reset and account recovery flows against abuse.
-   [ ] Apply login throttling and safe account-enumeration responses.

### 2.3 Authorization and role checks

-   [ ] Deny access by default.
-   [ ] Check permissions on the server for every protected operation.
-   [ ] Verify both the user's role and their access to the specific
    resource.
-   [ ] Never trust a user ID, role, shop ID, tenant ID, or price
    supplied by the client without server-side verification.
-   [ ] Enforce tenant or organization isolation in every database
    query.
-   [ ] Test that one user cannot read, edit, export, or delete another
    user's data.
-   [ ] Protect admin functions separately and audit privileged actions.

### 2.4 Database and injection protection

-   [ ] Use parameterized queries or a safe ORM query API.
-   [ ] Never build SQL by concatenating untrusted input.
-   [ ] Validate input types, lengths, formats, and allowed values on
    the server.
-   [ ] Use database constraints for important data integrity rules.
-   [ ] Give the application database account only required privileges.
-   [ ] Do not expose database credentials or direct database access to
    untrusted clients.
-   [ ] Review raw SQL, search, filtering, sorting, and
    report-generation endpoints.

### 2.5 XSS, CSRF, CORS, and browser security

-   [ ] Render untrusted text as text, not executable HTML.
-   [ ] Sanitize HTML only when rich HTML is intentionally supported.
-   [ ] Use context-aware output encoding.
-   [ ] Add a suitable Content Security Policy and security headers.
-   [ ] Protect cookie-authenticated state-changing requests against
    CSRF.
-   [ ] Allow only known frontend origins in CORS; never use a wildcard
    with credentialed requests.
-   [ ] Restrict iframe, file, and content-loading behaviour to what the
    app requires.

### 2.6 File uploads

-   [ ] Allow only required file types and verify file content, not just
    the extension.
-   [ ] Set file-size and upload-rate limits.
-   [ ] Generate server-side file names; do not trust user-provided
    paths.
-   [ ] Store uploads outside executable web directories or in private
    object storage.
-   [ ] Check access before serving private files.
-   [ ] Scan files when the risk and product requirements justify it.
-   [ ] Prevent path traversal and unsafe file processing.

### 2.7 Abuse prevention and rate limits

-   [ ] Add rate limits to login, OTP, password reset, search, upload,
    and expensive API routes.
-   [ ] Apply request-size and execution-time limits.
-   [ ] Add pagination and maximum page sizes.
-   [ ] Protect expensive operations from automated abuse.
-   [ ] Use quotas and alerts for paid third-party services.
-   [ ] Consider bot protection where the threat model requires it.

### 2.8 Dependencies and supply chain

-   [ ] Use maintained packages from trusted sources.
-   [ ] Commit a lockfile and use reproducible installs.
-   [ ] Run dependency vulnerability scans in CI.
-   [ ] Remove unused and abandoned packages.
-   [ ] Review package permissions, install scripts, and unexpected
    dependency changes.
-   [ ] Upgrade vulnerable dependencies through tested changes, not
    blind production updates.

------------------------------------------------------------------------

## 3. Database design and data integrity

### 3.1 Schema planning

-   [ ] Identify entities, relationships, ownership, and lifecycle.
-   [ ] Define primary keys, foreign keys, unique constraints, and
    not-null constraints.
-   [ ] Define tenant or organization ownership where applicable.
-   [ ] Add indexes based on real query patterns and measured
    performance.
-   [ ] Avoid storing the same fact in multiple places unless
    consistency is designed.
-   [ ] Decide how deletions, retention, and archival should work.
-   [ ] Document important business invariants.

### 3.2 Migrations

-   [ ] Store schema changes as version-controlled migrations.
-   [ ] Test migrations against realistic data.
-   [ ] Prefer backward-compatible changes during rolling deployments.
-   [ ] Back up before high-risk migrations.
-   [ ] Define a recovery plan; do not assume every migration can simply
    be reversed.
-   [ ] Never make untracked manual production schema changes.

### 3.3 Query performance

-   [ ] Avoid N+1 query patterns.
-   [ ] Fetch only required columns and rows.
-   [ ] Add indexes based on query plans, not guesswork.
-   [ ] Use pagination for large result sets.
-   [ ] Set query timeouts and monitor slow queries.
-   [ ] Use transactions for operations that must succeed or fail
    together.
-   [ ] Load-test reports, dashboards, exports, and search endpoints.

------------------------------------------------------------------------

## 4. Backend reliability and scale

### 4.1 API and service design

-   [ ] Keep controllers/routes thin; put business logic in testable
    service modules.
-   [ ] Validate all input at the API boundary.
-   [ ] Return consistent status codes and structured errors.
-   [ ] Do not leak stack traces, secrets, SQL, or internal details to
    clients.
-   [ ] Make retryable operations idempotent where possible.
-   [ ] Set timeouts for external service calls.
-   [ ] Use bounded retries with backoff; avoid endless retry loops.
-   [ ] Move long-running work to background jobs.
-   [ ] Use queues with retry, dead-letter handling, and job visibility
    where needed.

### 4.2 Caching

-   [ ] Measure before adding a cache.
-   [ ] Cache only data with a clear freshness and invalidation
    strategy.
-   [ ] Set expiry limits and avoid caching private responses across
    users or tenants.
-   [ ] Define what happens when the cache is unavailable.
-   [ ] Do not treat cache contents as the source of truth for critical
    records.

### 4.3 Scaling strategy

-   [ ] Keep application instances stateless where practical.
-   [ ] Put user-uploaded files in object storage rather than local
    instance disks.
-   [ ] Use a load balancer when multiple app instances are needed.
-   [ ] Monitor database connections and use connection pooling
    appropriately.
-   [ ] Scale the database based on measured CPU, memory, I/O, storage,
    and query latency.
-   [ ] Add read replicas only when the workload and consistency
    requirements justify them.
-   [ ] Use a CDN for suitable static assets.
-   [ ] Set resource limits and autoscaling rules with sensible minimums
    and maximums.
-   [ ] Test bottlenecks before selecting a more complex architecture.

### 4.4 Multi-tenant SaaS safeguards (if applicable)

-   [ ] Decide the tenant isolation model and document its trade-offs.
-   [ ] Derive tenant identity from a verified session/token and trusted
    server-side membership data.
-   [ ] Apply tenant filters to every read, write, export, and
    background job.
-   [ ] Enforce isolation in the database as an additional layer where
    supported.
-   [ ] Include tenant-isolation tests in CI.
-   [ ] Prevent cross-tenant leakage through caches, logs, search
    indexes, file URLs, and analytics.
-   [ ] Define tenant provisioning, suspension, deletion, and data
    export workflows.

------------------------------------------------------------------------

## 5. Code quality and maintainability

-   [ ] Use a clear folder structure based on features or well-defined
    layers.
-   [ ] Keep modules small and give each module a clear responsibility.
-   [ ] Avoid duplicated business rules.
-   [ ] Use TypeScript strict mode where using TypeScript.
-   [ ] Avoid `any` unless justified and documented.
-   [ ] Define shared types and API contracts.
-   [ ] Handle loading, empty, success, and error states in the UI.
-   [ ] Use consistent naming, formatting, and lint rules.
-   [ ] Remove dead code, debug statements, and temporary test bypasses.
-   [ ] Require human review for security-sensitive generated code.
-   [ ] Do not accept an AI-generated fix without understanding the
    change and running relevant tests.

**AI coding rule:** Ask the AI to explain the files changed, risks
introduced, tests added, and assumptions made. Review the diff; do not
repeatedly prompt-fix production errors without finding the root cause.

------------------------------------------------------------------------

## 6. Testing planner

### 6.1 Required test layers

-   [ ] Unit tests for business rules and utility functions.
-   [ ] Integration tests for APIs, database operations, and service
    boundaries.
-   [ ] End-to-end tests for critical user journeys.
-   [ ] Authorization tests for every role and resource boundary.
-   [ ] Tenant-isolation tests, if multi-tenant.
-   [ ] Validation tests for malformed, missing, oversized, and
    unexpected input.
-   [ ] Regression tests for every fixed defect.
-   [ ] Migration tests for database changes.

### 6.2 Security test cases

-   [ ] Unauthenticated users cannot access protected endpoints.
-   [ ] Lower-privilege users cannot perform administrator actions.
-   [ ] Users cannot access another user's or tenant's records by
    changing an ID.
-   [ ] SQL-like input is handled safely.
-   [ ] Script/HTML input cannot execute in the browser.
-   [ ] Requests from unapproved origins are rejected as appropriate.
-   [ ] Login, reset, and OTP endpoints enforce limits.
-   [ ] Private files cannot be fetched by guessing a URL.
-   [ ] Expired or revoked sessions are rejected.

### 6.3 Quality gates

-   [ ] Tests pass in CI before merge.
-   [ ] Linting and type checks pass.
-   [ ] Dependency and secret scans pass.
-   [ ] Critical security tests pass.
-   [ ] No known critical/high vulnerability is released without an
    explicitly approved, documented risk decision.
-   [ ] Staging smoke tests pass before production deployment.

------------------------------------------------------------------------

## 7. Error handling, logging, and monitoring

### 7.1 Error handling

-   [ ] Handle expected errors explicitly.
-   [ ] Use a central error-handling strategy.
-   [ ] Return safe, useful messages to users.
-   [ ] Preserve diagnostic details only in protected server-side logs.
-   [ ] Avoid swallowing errors silently.
-   [ ] Add timeouts and graceful failure behaviour for dependencies.

### 7.2 Logging

-   [ ] Log important application events and failures.
-   [ ] Use structured logs with timestamps, severity, and
    correlation/request IDs.
-   [ ] Record security events such as login failures and permission
    denials.
-   [ ] Never log passwords, access tokens, secret keys, or unnecessary
    sensitive data.
-   [ ] Restrict log access and define retention.
-   [ ] Make logs searchable during incident investigation.

### 7.3 Monitoring and alerts

-   [ ] Monitor availability, latency, error rates, and traffic.
-   [ ] Monitor database health, connection saturation, storage, and
    slow queries.
-   [ ] Monitor queue depth and failed background jobs.
-   [ ] Alert on unusual authentication failures and suspicious
    activity.
-   [ ] Configure actionable alerts with an owner and response
    procedure.
-   [ ] Test alerts instead of assuming they work.

------------------------------------------------------------------------

## 8. Backup, disaster recovery, and rollback

-   [ ] Define recovery point objective (RPO) and recovery time
    objective (RTO).
-   [ ] Automate database backups at a frequency matching the business
    risk.
-   [ ] Encrypt backups and restrict access.
-   [ ] Keep backups separate from the primary production environment.
-   [ ] Define retention and deletion policies.
-   [ ] Test restore procedures regularly in a safe environment.
-   [ ] Back up object storage and essential configuration where
    required.
-   [ ] Use staged or rolling deployments where appropriate.
-   [ ] Keep a documented rollback or forward-fix procedure.
-   [ ] Record who can initiate a production rollback.

**Important:** A backup is not proven until a restore has been tested.

------------------------------------------------------------------------

## 9. CI/CD and release process

### Pull request checks

-   [ ] Code review completed.
-   [ ] Unit, integration, and relevant end-to-end tests passed.
-   [ ] Type checks and linting passed.
-   [ ] Secret and dependency scans passed.
-   [ ] Database migration reviewed.
-   [ ] Configuration and environment changes reviewed.
-   [ ] Security impact considered.

### Deployment steps

1.  Merge only approved changes.
2.  Build an immutable release artifact.
3.  Deploy to staging.
4.  Run automated tests and smoke checks.
5.  Review migration and rollback readiness.
6.  Deploy to production using a controlled strategy.
7.  Monitor errors, latency, and key user journeys.
8.  Roll back or apply a verified fix if release health degrades.

-   [ ] Never deploy directly from an unreviewed local working
    directory.
-   [ ] Never use production data in development without appropriate
    masking and authorization.
-   [ ] Keep production access limited and auditable.

------------------------------------------------------------------------

## 10. Performance and load testing

-   [ ] Define realistic user journeys and traffic patterns.
-   [ ] Test expected peak traffic, not only average traffic.
-   [ ] Test gradual growth and sudden traffic spikes.
-   [ ] Measure p50, p95, and p99 response times.
-   [ ] Measure error rate, throughput, CPU, memory, and database load.
-   [ ] Test concurrent writes and transaction conflicts.
-   [ ] Test large lists, reports, exports, and uploads.
-   [ ] Identify the bottleneck before increasing infrastructure spend.
-   [ ] Repeat load tests after major architecture or query changes.

------------------------------------------------------------------------

## 11. Privacy and data governance

-   [ ] Collect only data the product needs.
-   [ ] Explain data use in a clear privacy notice.
-   [ ] Define retention and deletion rules.
-   [ ] Protect personal data in transit and at rest.
-   [ ] Restrict staff access to customer data.
-   [ ] Provide export or deletion workflows where required.
-   [ ] Avoid placing sensitive data in analytics, URLs, or logs.
-   [ ] Review third-party SDKs and data sharing.
-   [ ] Obtain appropriate consent where legally required.

------------------------------------------------------------------------

## 12. Production readiness checklist

Do not mark the app production-ready until every applicable critical
item is complete.

### Security

-   [ ] No exposed secrets or private keys.
-   [ ] Authentication and server-side authorization verified.
-   [ ] Tenant/resource isolation verified.
-   [ ] Input validation and injection protections tested.
-   [ ] Secure CORS, CSRF, cookie, and browser settings reviewed.
-   [ ] Rate limits and abuse controls enabled.
-   [ ] Dependencies scanned and vulnerabilities reviewed.

### Reliability

-   [ ] Central error handling implemented.
-   [ ] Logs and monitoring enabled.
-   [ ] Alerts tested.
-   [ ] Backups automated and restore tested.
-   [ ] Deployment and rollback procedure documented.

### Quality and scale

-   [ ] Critical unit, integration, and end-to-end tests pass.
-   [ ] Database migrations tested.
-   [ ] No known severe performance bottleneck.
-   [ ] Load test completed against the agreed target.
-   [ ] Staging smoke tests pass.
-   [ ] Support and incident ownership assigned.

### Sign-off

-   Product owner: \_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_
-   Engineering reviewer: \_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_
-   Security reviewer: \_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_
-   Release date/version: \_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_
-   Known risks accepted and documented:
    \_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_

------------------------------------------------------------------------

## 13. Suggested implementation order

Avoid trying to build every advanced feature on day one. Build in safe
layers.

  -----------------------------------------------------------------------
  Phase                   Focus                   Exit condition
  ----------------------- ----------------------- -----------------------
  1                       Requirements and threat Roles, data, flows,
                          model                   risks, and architecture
                                                  documented

  2                       Foundation              Environments,
                                                  configuration, project
                                                  structure, CI,
                                                  migrations

  3                       Identity and access     Authentication,
                                                  authorization,
                                                  tenant/resource
                                                  isolation tested

  4                       Core features           Business rules,
                                                  validation, database
                                                  constraints, API
                                                  contracts

  5                       Quality                 Unit, integration, E2E,
                                                  and security tests
                                                  passing

  6                       Operations              Logs, monitoring,
                                                  alerts, backups,
                                                  restore, rollback

  7                       Scale                   Load tests, query
                                                  tuning, caching or
                                                  horizontal scaling
                                                  where justified

  8                       Release                 Staging approval,
                                                  production checklist,
                                                  monitored deployment
  -----------------------------------------------------------------------

------------------------------------------------------------------------

## 14. Reusable AI coding prompt

Copy this prompt into your AI coding assistant before asking it to
implement a feature:

> Act as a senior software engineer and security-conscious reviewer.
> First inspect the existing project structure, stack, architecture,
> database schema, authentication, authorization, and tests. Do not
> rewrite or replace working systems without explaining why.
>
> Before coding, provide: 1. The files and components that need to
> change. 2. The data flow and API/database impact. 3. Security risks,
> including authentication, authorization, tenant isolation, injection,
> XSS, CSRF, secrets, and abuse limits where relevant. 4. Performance
> and scale implications. 5. A test plan covering success, failure,
> boundary, permission, and regression cases.
>
> Then implement the smallest maintainable change that follows the
> existing architecture. Keep secrets out of frontend code. Enforce
> permissions on the server for every protected operation. Validate
> untrusted input. Use safe database queries and transactions where
> needed. Handle errors without exposing internal details. Add or update
> tests.
>
> After implementation, run the available tests, lint, and type checks.
> Report the exact commands run and their results. Summarize changed
> files, security controls, tests, remaining risks, and any assumptions.
> Do not claim a check passed unless it was actually run. If a critical
> requirement cannot be verified, stop and clearly report it rather than
> pretending the feature is production-ready.

------------------------------------------------------------------------

## 15. Final engineering principle

**AI can accelerate implementation, but it does not remove engineering
responsibility.**

A production-quality app needs: - Clear architecture - Server-enforced
security - Reliable data design - Automated tests - Observable
operations - Tested backups and recovery - Measured performance - Human
review and accountable releases

Use this planner as a living document. Update it when the product,
threat model, technology, or scale changes.
