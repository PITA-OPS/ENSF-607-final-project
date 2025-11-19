MindPlanner Backend – Create Event + Payments Stub
==================================================

Files included:
- backend/migrations/20251118_create_payments.js
- backend/models/PaymentModel.js
- backend/controllers/EventController.createEvent.js
- backend/routes/eventRoutes.createEvent.js

Integration steps:
1. Copy the migration into your migrations folder and run:
   npx knex migrate:latest

2. Copy PaymentModel.js into backend/models (or merge its functions).

3. Merge createEvent from EventController.createEvent.js into your existing
   EventController.js and ensure it's exported.

4. Merge the POST /events route from eventRoutes.createEvent.js into your
   existing eventRoutes.js and mount it under /api in your main server.
