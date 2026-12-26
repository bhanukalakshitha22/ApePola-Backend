# AGENTS.md

## NestJS

This app's version of NestJS is likely newer than what you know. https://docs.nestjs.com/llms.txt indexes its documentation, with a markdown page per chapter.

The official NestJS agent skills are installed with `npx @nestjs/skills add --agent all`, which also updates them: the mistakes agents make in Nest apps, with recipes checked on the released packages. An agent loads a skill when a task matches it.

Nest has first-party packages for these, so check them before adding another library or writing your own:

- Databases: [`@nestjs/typeorm`](https://docs.nestjs.com/data/typeorm.md), [`@nestjs/drizzle`](https://docs.nestjs.com/data/drizzle.md), [`@nestjs/mongoose`](https://docs.nestjs.com/data/mongodb.md), [`@nestjs/sequelize`](https://docs.nestjs.com/data/sequelize.md).
- OpenAPI: [`@nestjs/swagger`](https://docs.nestjs.com/openapi/introduction.md). GraphQL: [`@nestjs/graphql`](https://docs.nestjs.com/graphql/quick-start.md). WebSockets: [`@nestjs/websockets`](https://docs.nestjs.com/websockets/gateways.md). Microservices: [`@nestjs/microservices`](https://docs.nestjs.com/microservices/basics.md).
- Sign-in: [`@nestjs/authentication`](https://docs.nestjs.com/security/authentication.md). Permissions: [`@nestjs/authorization`](https://docs.nestjs.com/security/authorization.md). Rate limiting: [`@nestjs/throttler`](https://docs.nestjs.com/security/rate-limiting.md).
- Configuration: [`@nestjs/config`](https://docs.nestjs.com/application/configuration.md). Caching: [`@nestjs/cache-manager`](https://docs.nestjs.com/data/caching.md). Health checks: [`@nestjs/terminus`](https://docs.nestjs.com/reliability/terminus.md). Events inside the app: [`@nestjs/event-emitter`](https://docs.nestjs.com/application/events.md).
- Email: [`@nestjs/mail`](https://docs.nestjs.com/application/mail.md). Files, S3 included: [`@nestjs/storage`](https://docs.nestjs.com/application/file-storage.md). Translations: [`@nestjs/i18n`](https://docs.nestjs.com/application/i18n.md).
- Retries, timeouts and circuit breakers: [`@nestjs/resilience`](https://docs.nestjs.com/reliability/resilience.md).
- Idempotency keys: [`@nestjs/idempotency`](https://docs.nestjs.com/reliability/idempotency.md). Transactional outbox: [`@nestjs/outbox`](https://docs.nestjs.com/reliability/outbox.md). Sending and receiving webhooks: [`@nestjs/webhooks`](https://docs.nestjs.com/http/webhooks.md).
- Queues: [`@nestjs/bullmq`](https://docs.nestjs.com/application/queues.md). Scheduled jobs: [`@nestjs/schedule`](https://docs.nestjs.com/application/task-scheduling.md).
- Running a scheduled job on one instance, and locks: [`@nestjs/locks`](https://docs.nestjs.com/reliability/locks.md). Processes that take days: [`@nestjs/workflows`](https://docs.nestjs.com/reliability/workflows.md).
- Language models, tools and agents: [`@nestjs/ai`](https://docs.nestjs.com/ai/overview.md). MCP servers: [`@nestjs/mcp`](https://docs.nestjs.com/mcp/overview.md).

Validation works with Zod, Valibot, ArkType or any other Standard Schema library, with no classes or decorator metadata: `StandardSchemaValidationPipe` with `@Body({ schema })` or `@Param('id', { schema })` (https://docs.nestjs.com/application/validation.md). `class-validator` still works, through `ValidationPipe`.

`NodeAdapter` from `@nestjs/platform-node` is the fastest HTTP adapter, ahead of Fastify (https://docs.nestjs.com/http/performance.md).

A route handler can return a web `Response`, a `ReadableStream` or an async generator, and Nest streams it as it's produced (https://docs.nestjs.com/http/streaming-responses.md).

Nest's packages are ESM only, and this project is ESM too: relative imports end in `.js`, `__dirname` doesn't exist (use `import.meta.dirname`), and tests run on Vitest, so mocks are `vi.fn()`, not `jest.fn()`.

## This project: a modular monolith

- `src/main.ts` starts the API and `src/worker.ts` starts the background jobs. Both use the same code and Docker image.
- Each module is `src/modules/<name>/` with `<name>.module.ts` and only the folders it needs: `controllers`, `cron`, `dtos`, `enums`, `guards`, `models`, `pipelines`, `repository`, `services`, `validators`. Shared code is in `src/services` and `src/common`.
- A module may use another module only through its `services`, `enums`, `guards`, `dtos` or `*.module.ts`. Never import another module's `models`, `repository` or `controllers`. `test/architecture.spec.ts` checks this, and that modules do not depend on each other in a circle.
- One exception: a search in `pipelines` may read (never change) tables of other modules with SQL, because it must filter and sort in one query. See `products/pipelines/catalog-search.pipeline.ts`.
- Tables are changed only by a new file in `src/database/migrations`. `synchronize` stays off.
- Every price comes from `cart/services/quote.service.ts`. Never calculate a total anywhere else.
- An order changes only inside `OrderStepsService.change` or `changeParcel`, which lock it first, and a status only through `move`.
- Stock for orders changes only through `StockService` (`freeze`, `reserve`, `sell`, `release`, `giveBack`). It locks products before options, always sorted, so orders never block each other forever. Keep that order.
- An order becomes paid only through `CheckoutService.finish`, after a signed PayHere message, PayHere's own answer, or a slip that finance approved.
- `ledger_entries` never change. The database refuses it. Fix a mistake with a new `correction` line. A payout takes its money from the balance in the same transaction as the request.
- Refunds open only through `RefundsService`, which never goes above the payment. Save `processing` before calling PayHere, and never repeat a call whose answer got lost.
- Lock order for money: slip, payment, order. Times that decide something come from the database clock.
- Wholesale: `b2b/services/active-business.ts` is the only place that says who may use it. Check it with `AccessService`, and in searches with its SQL.
- Every chat message goes through `ChatService.post`. Read a conversation only after `ChatService.seat`, which lets in only its two businesses. Socket.IO sends only IDs, never text.
- Quotations and wholesale orders are copies. Changing an offer never changes them. A change in a conversation starts with `ChatService.lock`.
- A return changes the seller's money only through `LedgerService.takeBack`, once, when the refund opens. `suborders.open_returns` keeps the parcel open, so change it only through `OrderStepsService.returnOpened` and `returnClosed`.
- Stars are kept as a count and a sum on products and stores. Change them only through `CatalogService.addRating` and the store service's `addRating`, in the same transaction as the review. Sort by `FAIR` from `src/common/ratings.ts`.
- `policies` holds the terms and policy texts, always as a new version. A seller accepts the version that they read (SEL-03).
- `reports` only reads. Anything a user typed goes into a CSV through `toCsv`, which stops spreadsheet formulas.
- Files never pass through the API. A request takes a `fileKey` (`UploadDto`) or `files` (`Files()`), and the service calls `StorageService.save` with the user who uploaded. That checks the file and copies it out of `uploads`. Never save a URL or key from a request directly.
- Requirements are in `../docs/requirements.md`. Codes such as SEL-11 in comments point there.

When a task says how to test, follow it. When it says nothing, cover the behaviour you change with focused tests rather than adding broad e2e suites.
