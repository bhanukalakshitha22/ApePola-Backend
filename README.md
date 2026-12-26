# ApePola backend

One NestJS project (a modular monolith) that runs as two containers: **api** answers the website, **worker** does the background jobs.

## Start it on your computer

You need Docker Desktop and Node.js 24.

1. `npm install`
2. Copy `.env.example` to `.env` and set your own `JWT_SECRET` and `CODE_SECRET`.
3. `docker compose up -d --build`

| Open | What it is |
|---|---|
| http://localhost:4000/api/docs | Every API address, with a form to try it |
| http://localhost:8025 | The emails. Nothing is really sent on your computer |
| `docker compose logs -f worker` | The SMS texts, and the background jobs |

Make yourself the first administrator. Register and verify your account first, then:
`docker compose exec api node dist/grant-role.js you@example.com admin`

To write code, stop the two containers with `docker compose stop api worker`, then run `npm run start:dev` and, in a second window, `npm run start:worker`.

### With the real Azure, Office 365 and Notify.lk

The Docker `api` and `worker` always use local copies of these services. To use the real ones from `.env`:

1. `docker compose stop api worker`
2. `npm run migrate` (also after every update, because it adds new tables)
3. `npm run start:dev`, and in a second window `npm run start:worker`

## Put it on a server

[deploy/README.md](deploy/README.md) explains one Azure server for the backend and the website, with GitHub Actions.

## How files are uploaded

Photos and documents go from the browser straight to Azure. The API gives only a link and gets only a key, so big files never use its memory.

1. `POST /api/uploads` with `{ "count": 1 }` (up to 5) gives a `key`, a `url` and `headers` for each file.
2. The browser sends the file: `PUT url`, with those headers. The link works for 15 minutes, for one new file.
3. Send the key in the request that needs the file:

| Request | Where the key goes |
|---|---|
| Product photo, shop logo or cover, bank slip, seller document, delivery photo, banner | `"fileKey": "..."` |
| Chat message, return, answer to a return, custom order request, ticket, ticket message | `"files": [{ "key": "...", "name": "plan.pdf" }]`, up to 5 |

```js
const [{ key, url, headers }] = await api.post('/uploads', { count: 1 });
const sent = await fetch(url, { method: 'PUT', headers, body: file });
if (!sent.ok) throw new Error('The upload did not work');
await api.post(`/seller/products/${id}/images`, { fileKey: key });
```

Then the API reads the start of the file and its size in Azure (images up to 5 MB, PDF up to 10 MB), and Azure copies it to its own place. A key works only for the person who uploaded the file. The worker deletes uploads after a day.

## How a product goes live

1. `POST /api/seller/products` saves a draft.
2. `POST /api/seller/products/:id/images` adds an uploaded photo. Then put its ID in `images` with `PATCH /api/seller/products/:id`.
3. `POST /api/seller/products/:id/submit` sends it for a check.
4. An administrator opens `GET /api/admin/product-checks` and approves or rejects it.
5. Customers see it at `GET /api/products/:slug`.

A later change of the name, photos, description or category is checked again. Price, stock and availability change at once.
To change stock, send `change` (+5 or -2) or, after counting, `stock`. `change` is safer, because an order at the same moment is not lost.

## How an order works

1. The customer fills the cart: `PUT /api/me/cart/items/:variantId`. A visitor's cart stays in the browser, and `POST /api/cart/quote` gives its prices.
2. `POST /api/me/cart/quote` gives the prices, delivery choices and a `version`.
3. `POST /api/me/orders` sends that `version` with the address and payment method. If anything changed, the answer is `CART_CHANGED` with the new prices.
4. The order waits for payment, and its stock is held: 30 minutes for card and LankaQR, 24 hours for a bank slip.
5. When it is paid, each shop gets its own parcel in `GET /api/seller/orders`: `accept`, then `ready` (pickup) or `send`, then `delivered`.

The worker looks every minute for unpaid orders, orders without an answer in 24 hours, and finished return periods. Every 5 minutes it looks for returns that nobody answers.

An administrator must add the courier companies first: `POST /api/admin/couriers`.

## How money works

**The customer pays** with `POST /api/me/orders/:number/pay`:

- Card or LankaQR: the answer has `form.url` and `form.fields`. The website sends them as a normal HTML form, and the customer pays on PayHere's page. The order is paid only when PayHere's own signed message arrives at `POST /api/payhere/notify`, never because the success page opened.
- Bank: the answer has ApePola's bank account. `GET /api/me/orders/:number/bank-account` shows it again without changing the order. The customer sends the slip with `POST /api/me/orders/:number/slip`, and finance checks it in `/api/admin/slips`.

**The seller earns** when the parcel is delivered. The money is *pending* until the return time is over and the real PayHere fee is known, then *available*. `GET /api/seller/balance` and `/api/seller/statement` show it, and `POST /api/seller/payouts` asks for it.

**Finance** (the `finance` role, an administrator needs it too):

| Address | Work |
|---|---|
| `/api/admin/slips` | The list has the customer's name, and says when the order was cancelled meanwhile. Look at the slip, then `approve` with the bank reference, or `reject` |
| `/api/admin/refunds` | `approve`. PayHere refunds go out at once. For a bank refund, `approve` first, so the buyer cannot change the account any more, then make the transfer, then `paid` with the reference. When it did not work: `failed`, then `approve` to try again, or `use-bank` to ask the buyer for a new account |
| `/api/admin/bank-accounts` | Check a shop's bank account: `approve` or `reject`. A shop can ask for a payout only after this |
| `/api/admin/payouts` | `start`, make the bank transfer, then `paid` with the reference. Or `reject` |
| `/api/admin/payments` | Search payments. Enter a fee by hand if PayHere cannot be asked |

If a refund stays `processing`, PayHere gave no clear answer. Look in the PayHere portal first. Then send `paid` with its number, or `failed` to try again.

The worker asks PayHere every minute for real fees and for payments whose message got lost.

Administrators change the commission at `/api/admin/commission-rates` and the Business price at `/api/admin/plans/business`.

## How wholesale works

Only businesses with an active Business plan can use `/api/b2b/...`. ApePola keeps the records. The businesses pay each other, and there is no commission.

1. A seller adds wholesale prices with `POST /api/b2b/offers`. Others find them with `GET /api/b2b/businesses`.
2. A buyer asks for a price with `POST /api/b2b/inquiries`, or publishes what it needs with `POST /api/b2b/requirements`. The worker then tells every supplier who fits, and they see it in `GET /api/b2b/opportunities`.
3. Both sides talk in `/api/b2b/conversations`. The supplier sends a quotation there.
4. `POST /api/b2b/quotations/:id/accept` makes one wholesale order. The supplier moves it with `next`, and only the buyer can send `delivered`.
5. Then each side can write one review.

Support staff see reports in `/api/admin/business-reports`. They can read a chat only after `start`, and only until `close`. Every look is saved in the audit log.

### Live chat

Messages are sent and read with normal requests. Socket.IO only says "something is new", so a message can never reach the wrong person:

```js
const socket = io(`${API}/chat`, { path: '/api/socket.io', auth: { token: accessToken } });
socket.on('message', ({ conversationId, seq }) => { /* GET /api/b2b/conversations/:id/messages?after=... */ });
socket.on('read', ({ conversationId, by, seq }) => {});
socket.on('order', ({ orderId, status }) => {});
```

The connection ends when the access token ends. Connect again with a new token, then load what is new with `after`.

With several API containers, use only the `websocket` transport, or a load balancer that keeps a visitor on the same container.

## After the order

**Reviews.** A customer writes one review for each delivered product: `POST /api/me/reviews`. The shop can reply once. Anyone logged in can report a review, and an administrator decides in `/api/admin/reviews`: `keep`, `hide` or `show`, always with a reason. `GET /api/seller/reviews?list=to-answer` gives the reviews with words that the shop has not answered.

**Returns.** The customer has 7 days, or 24 hours for fresh food:

1. `GET /api/me/returns/options?parcelId=` says what can be returned and until when. `POST /api/me/returns` sends the reason, the text and photos.
2. The seller answers within 2 days: `refund`, `replace` or `refuse`. A refund of only a part needs the customer's agreement.
3. If the seller refuses or does not answer, support decides in `/api/admin/returns`.
4. The refund then goes to finance in `/api/admin/refunds`, like every other refund.

Every return says who is next in `waitingFor`, and the lists can filter by it (`seller`, `customer`, `support` or `nobody`).

The seller's money waits while a return is open. If the courier broke the product and the seller has proof, ApePola pays the customer, and finance gets the money back from the courier in `/api/admin/courier-claims`.

**Support.** `POST /api/me/tickets`, answered in `/api/admin/tickets`. The staff list takes `list=answer`, `waiting`, `escalated` or `resolved`. A customer's ticket about the payment, delivery or return of a parcel also holds the seller's money for that parcel until it is `resolved`.

## How a custom order works

1. The seller switches it on for a product: `PUT /api/seller/products/:id/custom-order`.
2. The customer asks: `POST /api/me/custom-requests`.
3. The seller sends an `offer`. `offer/preview` shows the commission first.
4. The customer sends `accept`, then `checkout`. This makes a normal order with the agreed price, which is paid as usual.
5. The seller sees the full address, and starts, only after the payment.

Both lists take `waitingFor=seller`, `customer` or `nobody`, and their answer has `counts` for each.

## The home page, pages and reports

| Address | Work |
|---|---|
| `/api/home` | Banners and featured products. Change them in `/api/admin/banners` and `/api/admin/featured-products` |
| `/api/pages/:slug` | Terms, privacy and other policies. They are empty until an administrator writes them in `/api/admin/pages/:slug`. Old versions are kept |
| `/api/admin/categories`, `/api/admin/towns` | Add or change categories and towns |
| `/api/seller/report`, `/api/seller/statement.csv` | A seller's own numbers |
| `/api/admin/reports`, `/api/admin/reports/commissions.csv` | The whole marketplace, for administrators and finance |
| `/api/admin/orders` | Every order, read only, for all staff. Search by order number, name, phone or email |
| `/api/admin/users` | People, their roles, suspend and let in again. The shop of a suspended owner is hidden until the owner is let in again |
| `/api/admin/audit-logs` | Who did what. Filter by thing, day or person |

## Try PayHere on your computer

1. Make a free sandbox account at sandbox.payhere.lk and add your app there. The Merchant Secret comes after they approve it.
2. Put the values in `.env` (see `.env.example`). Keep `PAYHERE_MODE=sandbox`.
3. PayHere must reach your computer for its messages, so `API_URL` must be a public address, for example from a tunnel. Without it the message is lost, and the worker finds the payment a few minutes later if `PAYHERE_APP_ID` and `PAYHERE_APP_SECRET` are set. `API_URL` must still have a value.

## Tests

| Command | What it checks |
|---|---|
| `npm test` | The rules, and that modules stay separate. No database needed |
| `npm run sample-data` | Adds 10 sample shops and 31 products to an empty development database, to look at the website. Refuses in production, and when there is already a shop |
| `npm run sample-owner -- you@example.com village-craft-house` | Gives one sample shop to your own verified account, to try the seller's pages. Refuses in production, and never touches a real shop |
| `npm run test:e2e` | The real API. Each test file gets its own fresh database, `apepola_test...`, and never the real PayHere. If only "newest first" checks fail, in other places each time, the clock of Docker is jumping: restart Docker Desktop |

## Folders

```
src/
  main.ts, worker.ts      start the api and the worker
  config/                 reads and checks .env
  common/                 shared decorators, validators and error messages
  database/               table changes (migrations), and places, categories and plans
  services/               database, redis, storage (Azure Blob), mail (Office 365), sms (Notify.lk), payhere, realtime (Socket.IO)
  modules/<name>/         controllers, cron, dtos, enums, guards, models, pipelines, repository, services, validators
```

| Module | Its work |
|---|---|
| auth | Register, codes, login, passwords |
| users, roles | Profile, addresses, suspending, staff roles |
| sellers | Applications, documents, badges, bank accounts |
| stores | Public shops, permanent links, QR codes |
| products | Products, photos, options, stock, quantity prices, checks by an administrator, search, favourites |
| cart | Saved cart, and the one calculation of all prices |
| orders | Orders, parcels for each shop, status changes, invoice, packing slip, time limits |
| delivery | What each shop offers, delivery charges, couriers, pickup places |
| payments | Records of payments, bank slips and refunds |
| settlements | Seller balances, statements, payouts |
| checkout | Paying for orders and plans, PayHere's messages, checking slips |
| promotions, commissions | Promo codes, commission rates |
| subscription | Standard and Business plans |
| b2b | Who may use wholesale, business directory, wholesale offers, blocking |
| chat | Private chat between two businesses, files, live messages, reports |
| buying-requirements | What a business wants to buy, and finding suppliers who fit |
| quotations | Asking for a price, quotations, accepting them |
| wholesale-orders | Wholesale orders and the reviews between businesses |
| reviews | Customer reviews, and checking every reported review |
| returns | Returns, replacements, claims from couriers |
| custom-orders | Requests, offers, and making them an order |
| support | Tickets |
| content | Banners, featured products |
| policies | Terms and policy texts. Every change is a new version |
| reports | Numbers and CSV files |
| notifications | In-app messages, email, SMS |
| audit-logs | Who did what. Nobody can change it |
| uploads | Upload links, and deleting old uploads |
| geo, taxonomy, health | Places, categories, "is it running?" |

**Rule:** a module uses another module only through its `services`, `enums`, `guards` or `dtos`, never its `models` or `repository`. `npm test` fails if someone breaks this.

## Real services

| Setting | Where to find it |
|---|---|
| `AZURE_STORAGE_CONNECTION_STRING` | Azure portal > your storage account > Access keys. "Allow Blob anonymous access" must be on for shop photos. The `private` and `uploads` containers always stay closed. **Uploads from the website need a CORS rule**: storage account > Resource sharing (CORS) > Blob service. Allowed origins: the address of your website, for example `http://localhost:3000`. Allowed methods: `PUT`. Allowed headers: `x-ms-blob-type,content-type`. Exposed headers: empty. Max age: `3600` |
| `SMTP_...` | `smtp.office365.com`, port 587. `SMTP_FROM` must be the same mailbox. Check that your account still allows SMTP with a password |
| `NOTIFY_...` | Notify.lk settings page. You need your own approved Sender ID |
| `PAYHERE_...`, `API_URL` | PayHere portal: Integrations gives the Merchant ID and Secret, Settings > API Keys gives the App ID and Secret. For real money use `PAYHERE_MODE=live`, and ask PayHere to allow your server's address |
| `BANK_...` | ApePola's own account, shown to customers. When `BANK_ACCOUNT_NUMBER` is empty, bank transfer is off |
| `TRUST_PROXY` | How many proxies are in front of the api, usually 1. Without it, all visitors share one login limit |

`docker-compose.yml` is for your computer only. Its passwords are public.
