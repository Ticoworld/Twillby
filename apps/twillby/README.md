# Community economy foundation

This is an incomplete foundation, not a usable payment application. PostgreSQL schema and reservation code are present; no authentication service, product UI, provider deployment, or live Fiber adapter is provided yet. Do not apply the schema to existing runtime databases. Use a new isolated PostgreSQL database.

A pass is a treasury spending authorization, not owned money. `reserve` locks the programme and pass together, checks membership, publication, approval, destination, asset, price, expiry and limits, and retains a reservation. It does not dispatch payments or release reservations. The live treasury interface intentionally fails closed. A production implementation still needs authenticated authorization, verified capacity, invoice binding, durable dispatch and reconciliation, independent provider evidence, settlement and recovery handling before accepting requests.

Amounts are PostgreSQL `bigint` shannons and TypeScript `bigint` for calculations. Database migrations, concurrency tests and end-to-end tests require a fresh PostgreSQL instance. Never use existing Fiber node state as the application database.
