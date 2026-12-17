# Security

Twillby treats sponsor credentials, account sessions and payment state as separate trust boundaries.

- Better Auth sessions protect signed-in routes.
- Sponsor credentials are scoped to one integration and campaign.
- Role checks and ownership checks protect business, customer, expert and operator resources.
- Spending caps are checked before reservation and again before dispatch.
- An uncertain payment keeps its original reservation and is reconciled by its original hash. The worker does not redispatch it.
- SQL uses parameterized queries and migrations define ownership and uniqueness constraints.
- Testnet keys and payment records are retained as evidence. Production secrets are supplied outside the repository.

Report security issues privately to the project owner. Do not include credentials or payment invoices in a report.
