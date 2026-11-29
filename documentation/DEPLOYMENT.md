# DEPLOYMENT GUIDE: SANATANA DHARMA

## 1. Architecture Overview
- **Frontend**: Next.js 14 App Router, hosted on Vercel or Node.js container.
- **Backend API**: Node.js/Express service, containerized with Docker, hosted on Render, Railway, or AWS ECS/App Runner.
- **Primary Database**: MongoDB Atlas (Replica Set with Mongoose).
- **In-Memory Cache & Rate Limiting**: Upstash Redis or AWS ElastiCache.
- **Object Storage**: AWS S3 or Cloudinary for asset storage.

---

## 2. Environment Variables

### Backend (`/backend/.env`)
```bash
PORT=5000
NODE_ENV=production
CLIENT_URL=https://sanatana-dharma.org
MONGODB_URI=mongodb+srv://<username>:<password>@cluster0.mongodb.net/sanatana_dharma?retryWrites=true&w=majority
REDIS_URL=redis://default:<password>@<host>:<port>
JWT_SECRET=super_secret_jwt_random_key_production_32_chars_min
JWT_EXPIRES_IN=7d
COOKIE_SECRET=super_secret_cookie_parser_random_key

# Payment Gateways (Optional / Production)
RAZORPAY_KEY_ID=rzp_live_xxxxxxxx
RAZORPAY_KEY_SECRET=xxxxxxxxxxxxxxxx
RAZORPAY_WEBHOOK_SECRET=xxxxxxxxxxxxxxxx
STRIPE_SECRET_KEY=sk_live_xxxxxxxx
STRIPE_WEBHOOK_SECRET=whsec_xxxxxxxx
```

### Frontend (`/frontend/.env.local`)
```bash
NEXT_PUBLIC_API_URL=https://api.sanatana-dharma.org/api/v1
NEXT_PUBLIC_APP_URL=https://sanatana-dharma.org
NEXT_PUBLIC_RAZORPAY_KEY_ID=rzp_live_xxxxxxxx
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_live_xxxxxxxx
```

---

## 3. Local Development with Docker Compose
To run MongoDB, Redis, the Backend, and the Frontend simultaneously:
```bash
docker-compose up --build
```
The frontend will be available at `http://localhost:3000` and the API at `http://localhost:5000/api/v1`.

---

## 4. Production Health Checks & Graceful Shutdown
- Health Check: `GET /api/v1/health`
- Graceful termination handles `SIGTERM` and `SIGINT` signals, closing database pools and active HTTP listeners before exiting.
