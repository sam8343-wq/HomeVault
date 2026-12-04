# HomeVault

HomeVault is a mobile household inventory app. Household members can share rooms and inventory items through a Supabase account and invite-code workflow.

## Run the app

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env` and set your Supabase project URL and publishable key.
3. Run `npm start` and open the app on a supported device or simulator.

## Supabase setup

1. In Supabase, enable the Email authentication provider.
2. Add `homevault://**` to Authentication > URL Configuration > Redirect URLs. For web development, also add the local callback URL used by the dev server.
3. Open the SQL Editor and run [`supabase/setup_shared_households.sql`](supabase/setup_shared_households.sql).
4. Create an account in HomeVault. If email confirmation is enabled, tap the confirmation link to return to the app.
5. Create a household or enter an invite code shared by another household member. Share the displayed code so other members can join.

The SQL setup creates households, memberships, rooms, categories, and items. It enables row-level security so signed-in users can read and change records only for households they belong to. New households receive a starter category list.

The setup script stops if incompatible prototype `public.rooms` or `public.items` tables already exist. Back up and rename those tables before running the script; the setup does not delete or overwrite them.

## Current milestone

The app supports email sign-up and sign-in, creating or joining multiple households, switching between households, adding household rooms, adding categorized items to rooms, and viewing, searching, filtering, and sorting shared inventory.

## Project checks

- `npm run lint`
- `npx tsc --noEmit`
