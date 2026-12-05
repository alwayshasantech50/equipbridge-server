# EquipBridge — Server

## Purpose

EquipBridge is an equipment rental platform that connects equipment owners with customers. This Express backend manages authentication, equipment listings, rental bookings, payments, and administrative features.

## Live Links

- Website: https://equipbridge-client.vercel.app
- Server: https://equipbridge-server.vercel.app

## Key Features

- Better Auth email/password authentication and Google login.
- JWT verification and Customer, Owner, and Admin authorization.
- Equipment creation with imgbb image uploads.
- Admin equipment approval, rejection, updates, and deletion.
- Server-side equipment search, filtering, and sorting.
- Customer favorites and rental history.
- Rental price calculations and date-specific availability checks.
- Temporary stock reservations using MongoDB transactions.
- Stripe Checkout and verified payment webhooks.
- Duplicate booking and payment protection.
- Secure user role management.
- Dynamic Owner and Admin dashboard analytics.

## npm Packages

### Dependencies

- express
- mongodb
- better-auth
- @better-auth/mongo-adapter
- jose
- stripe
- multer
- cors
- dotenv

### Development Dependency

- nodemon

## Local Setup

1. Clone the repository and run `npm install`.
2. Create a `.env` file in the project root.
3. Configure the environment variables listed below.
4. Run `npm run dev`.

The server runs locally at http://localhost:7000.

## Environment Variables

- PORT
- MONGODB_URI
- CLIENT_URL
- BETTER_AUTH_URL
- BETTER_AUTH_SECRET
- GOOGLE_CLIENT_ID
- GOOGLE_CLIENT_SECRET
- IMGBB_API_KEY
- STRIPE_SECRET_KEY
- STRIPE_WEBHOOK_SECRET

Keep secret values out of Git.

## Payment Testing

This assignment uses Stripe sandbox payments. No real money is charged.

The deployed webhook endpoint is:
https://equipbridge-server.vercel.app/api/stripe/webhook

The deployed endpoint and local Stripe CLI listener use different webhook signing secrets.

## Deployment

Hosted on Vercel with MongoDB Atlas.