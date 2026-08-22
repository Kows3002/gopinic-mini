# GoPicnic Trip Explorer & Booking MVP

A complete React, Express, MongoDB, OpenStreetMap/Leaflet and Razorpay Test Mode implementation for curated Chennai day trips.

## Run locally

1. Copy `backend/.env.example` to `backend/.env` and add MongoDB/Razorpay test credentials.
2. In `backend`, run `npm install` and `npm run dev`.
3. In `frontend`, run `npm install` and `npm run dev`.
4. Open the Vite URL shown in the terminal.

The app supports a local demo mode when no secrets are present. It seeds in-memory data and completes a labelled simulated payment so evaluators can exercise the full flow. Set `MONGODB_URI`, `RAZORPAY_KEY_ID`, and `RAZORPAY_KEY_SECRET` for persistence and Razorpay Test Checkout. Never use production credentials.

## Requirement coverage

- Trip explorer: three seeded trips with name, destination, date, departure, price/person, joining count, capacity, seats left and View Trip action.
- Explore map: Leaflet/OpenStreetMap markers use approximate destinations—not people’s locations—and expose trip, joining, date, time and price information.
- Trip details: schedule, pickup, booking progress, approximate destination map and Join/Pay experience.
- Booking: customer name/email/mobile, bounded passenger selector, server-side availability check, server-owned price calculation and stored booking.
- Payment: backend-created Razorpay order, Checkout launch and backend HMAC signature verification before confirmation. Duplicate attempts are rejected.
- Database: MongoDB Trip and Booking models; each booking embeds the required user fields. Seed trips are inserted on first connection.
- Concurrency: MongoDB claims seats with one conditional `findOneAndUpdate` using `$expr` and `$inc`. If two customers request the last two seats, only the first update can match; the other gets HTTP 409. An automated two-request regression test covers this.
- Admin: create and edit trip name, destination, date, departure, pickup, price, capacity and coordinates. New trips immediately update the board and map.
- Errors: missing trip/booking, invalid passengers, sold out, over-capacity, payment cancellation, verification failure, invalid capacity changes and duplicates have explicit messages/status codes.

## API

- `GET /api/health`
- `GET /api/trips`
- `GET /api/trips/:id`
- `POST /api/trips`
- `PUT /api/trips/:id`
- `POST /api/bookings`
- `GET /api/bookings/:id`
- `POST /api/payment/create`
- `POST /api/payment/verify`

## Verification

Run `npm test` in `backend`, and `npm run lint` plus `npm run build` in `frontend`.

## Submission details

- Live website: add deployed frontend URL
- GitHub repository: add repository URL
- Admin/test credentials: no login required in this time-boxed MVP; “Host a trip” is the demo admin console

Before production, add admin authorization, expire unpaid seat holds, validate contact fields more strictly, rate-limit payment endpoints and restrict CORS.
