# 0001 Hosting on Vercel Hobby and Neon Free

Status: accepted, 9 December 2026

## Context
I want deploys as fast as Vercel's, no servers to manage, scale to zero and near-zero cost. Options were Vercel, Cloudflare Workers with Durable Objects, and Google Cloud Run.

## Decision
Next.js on Vercel Hobby, with Neon Postgres Free from the Vercel Marketplace.

## Consequences
- Every git push deploys, and every PR gets a preview URL. Nothing runs while idle.
- Both services pause at their free limits instead of billing, so hosting cannot cost money. The risk becomes the site pausing, which is why there's a daily usage check (ADR 0007).
- Hobby is for personal, non-commercial use, and its terms allow training on deployed content. Only original writing is deployed publicly. Move to Pro if the app ever goes commercial.
- Cloudflare Durable Objects would tell a stronger distributed-systems story but take longer to build. They're kept as a possible later version for the session layer.
- Cloud Run adds container setup with no benefit at this volume.
