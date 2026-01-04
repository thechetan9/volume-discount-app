# Volume Discount App

A Shopify app that enables merchants to create "Buy 2, get X% off" volume discounts. Built with React Router, MongoDB, and Shopify Functions (MERN stack).

## Features

- **Volume Discounts**: Automatic "Buy 2, get X% off" discounts
- **Product Selection**: Choose specific products via the admin UI product picker
- **Theme Integration**: Dynamic widget displays discount on product pages
- **Admin UI**: Easy-to-use interface for configuring discounts

---

## Screenshots

### Admin Configuration Panel

Configure discount percentage and select products directly from the Shopify Admin.

![Admin Configuration](docs/admin-config.png)

### Storefront Widget

Customers see the volume discount offer on product pages.

![Storefront Widget](docs/storefront-widget.png)

---

## Architecture

```mermaid
flowchart TB
    subgraph Shopify["☁️ Shopify Platform"]
        Admin["🏪 Shopify Admin"]
        Storefront["🛒 Storefront"]
        Checkout["💳 Checkout"]
        Metafield[("📦 Shop Metafield<br/>volume_discount.rules")]
    end

    subgraph App["📱 Volume Discount App"]
        ReactRouter["⚛️ React Router<br/>(Admin UI)"]
        MongoDB[("🍃 MongoDB<br/>Session Storage")]
        Function["⚡ Shopify Function<br/>(Discount Logic)"]
        ThemeBlock["🎨 Theme Block<br/>(PDP Widget)"]
    end

    Admin -->|"OAuth + Config"| ReactRouter
    ReactRouter -->|"Store Sessions"| MongoDB
    ReactRouter -->|"Save Config"| Metafield

    Storefront -->|"Read Config"| Metafield
    ThemeBlock -->|"Display Offer"| Storefront

    Checkout -->|"Apply Discount"| Function
    Function -->|"Read Rules"| Metafield
```

### Data Flow

1. **Configuration**: Merchant configures discounts in Admin UI → saved to Shop Metafield
2. **Storefront Display**: Theme Block reads metafield → shows discount widget on PDP
3. **Checkout**: Shopify Function reads metafield → applies automatic discount

---

## Prerequisites

Before you begin, ensure you have:

- **Node.js** 18+ installed ([download](https://nodejs.org/))
- **pnpm** package manager (`npm install -g pnpm`)
- **Shopify CLI** (`pnpm install -g @shopify/cli`)
- **MongoDB** (local or cloud - see setup below)
- **Shopify Partner Account** (free - see setup below)

---

## Step 1: Shopify Partner Account Setup

1. Go to [partners.shopify.com](https://partners.shopify.com/) and sign up (free)
2. Once logged in, click **Apps** in the left sidebar
3. Click **Create app** → **Create app manually**
4. Enter app name: `Volume Discount App`
5. Note your **Client ID** and **Client Secret** (you'll need these for production)

## Step 2: Create a Development Store

1. In Partner Dashboard, go to **Stores** → **Add store**
2. Select **Development store**
3. Choose **Create a store to test and build**
4. Fill in store details:
   - Store name: `your-name-dev-store`
   - Password: Create a password for store access
5. Click **Save**

Your dev store URL will be: `https://your-name-dev-store.myshopify.com`

## Step 3: MongoDB Setup

### Option A: Local MongoDB (for development)

1. Install MongoDB Community Edition:
   - **Mac**: `brew install mongodb-community` then `brew services start mongodb-community`
   - **Windows**: [Download installer](https://www.mongodb.com/try/download/community)
   - **Linux**: Follow [official docs](https://docs.mongodb.com/manual/installation/)

2. Verify it's running: `mongosh` (should connect to localhost:27017)

### Option B: MongoDB Atlas (free cloud - recommended)

1. Go to [mongodb.com/atlas](https://www.mongodb.com/atlas) and sign up (free tier available)
2. Create a new cluster (free M0 tier is fine)
3. Click **Connect** → **Connect your application**
4. Copy the connection string, it looks like:

   ```
   mongodb+srv://<YOUR_USERNAME>:<YOUR_PASSWORD>@cluster0.xxxxx.mongodb.net/?retryWrites=true&w=majority
   ```

5. Replace `<YOUR_USERNAME>` and `<YOUR_PASSWORD>` with your actual credentials
6. Add `/shopify_volume_discount` before the `?` for the database name:

   ```
   mongodb+srv://<YOUR_USERNAME>:<YOUR_PASSWORD>@cluster0.xxxxx.mongodb.net/shopify_volume_discount?retryWrites=true&w=majority
   ```

## Step 4: Project Setup

```bash
# Clone the repository
git clone <repository-url>
cd volume-discount-app

# Install dependencies
pnpm install

# Copy environment template
cp .env.example .env
```

## Step 5: Configure Environment Variables

Edit `.env` file:

```bash
# MongoDB Configuration
# For local MongoDB:
MONGODB_URI=mongodb://localhost:27017
MONGODB_DB_NAME=shopify_volume_discount

# For MongoDB Atlas (replace with your connection string):
# MONGODB_URI=mongodb+srv://username:password@cluster0.xxxxx.mongodb.net/shopify_volume_discount?retryWrites=true&w=majority
# MONGODB_DB_NAME=shopify_volume_discount
```

> **Note**: Shopify API keys are automatically injected by Shopify CLI during `pnpm dev`

## Step 6: Run the App

```bash
# Start development server
pnpm dev
```

The CLI will prompt you to:

1. Log in to your Shopify Partner account
2. Select or create an app
3. Select your development store

Once running, the app will be available at the URL shown in the terminal (usually `https://xxxxx.cloudflare-tunnel.com`)

## Step 7: Install App on Dev Store

1. After `pnpm dev` starts, it will show an install URL
2. Open that URL in your browser
3. Click **Install app** on your development store
4. You'll be redirected to the app admin interface

---

## How It Works

1. **Configure Discount**: In the app admin, set the discount percentage (1-80%)
2. **Select Products**: Use the product picker to choose which products get the discount
3. **Save Configuration**: Click "Save Configuration" to persist settings
4. **Add Theme Block**: In the theme editor, add the "Volume Discount" block to product pages
5. **Automatic Discounts**: Customers see discounts applied automatically when buying 2+ items

## Configuration Storage

The app stores discount configuration in a **shop metafield**:

| Property | Value |
|----------|-------|
| **Namespace** | `volume_discount` |
| **Key** | `rules` |
| **Type** | `json` |

**Metafield Structure:**

```json
{
  "products": ["gid://shopify/Product/123", "gid://shopify/Product/456"],
  "minQty": 2,
  "percentOff": 10
}
```

This can be accessed in Liquid as: `{{ shop.metafields.volume_discount.rules.value }}`

---

## Commands Reference

| Command | Description |
| ------- | ----------- |
| `pnpm install` | Install all dependencies |
| `pnpm dev` | Start development server with Shopify CLI |
| `pnpm build` | Build for production |
| `pnpm deploy` | Deploy app and extensions to Shopify |

## Environment Variables Reference

| Variable | Description | Required |
| -------- | ----------- | -------- |
| `MONGODB_URI` | MongoDB connection string | Yes |
| `MONGODB_DB_NAME` | Database name | Yes |
| `SHOPIFY_API_KEY` | Auto-set by Shopify CLI | No (auto) |
| `SHOPIFY_API_SECRET` | Auto-set by Shopify CLI | No (auto) |

---

## Adding the Theme Block (After App Install)

1. Go to **Online Store → Customize** in your Shopify admin
2. Navigate to a product page template
3. Click **Add block** in the product information section
4. Select **Volume Discount** from the app blocks
5. Save the theme

The widget automatically shows "Buy 2, get X% off" only for products configured in the app.

---

## Troubleshooting

### MongoDB Connection Error

- Ensure MongoDB is running: `mongosh` should connect
- Check your `MONGODB_URI` in `.env`
- For Atlas: ensure your IP is whitelisted in Network Access

### App Not Installing

- Make sure you're logged into Shopify CLI: `pnpm shopify auth logout` then `pnpm dev`
- Clear browser cookies for the dev store

### Discount Not Applying

- Ensure you've saved the configuration in the app
- Check that products are selected
- Verify the discount function is deployed: `pnpm deploy`

---

## Production Deployment

For deploying to production:

1. Deploy extensions: `pnpm deploy`
2. Host the app on a server (Heroku, Fly.io, Railway, etc.)
3. Set these environment variables on your host:
   - `MONGODB_URI` - Your production MongoDB connection string
   - `MONGODB_DB_NAME` - Database name
   - `SHOPIFY_API_KEY` - From Partner Dashboard
   - `SHOPIFY_API_SECRET` - From Partner Dashboard
   - `HOST` - Your production app URL

---

## Tech Stack

- **MongoDB**: Session storage and data persistence
- **Express/Node.js**: Server-side via React Router
- **React**: Admin UI with Polaris components
- **Shopify Functions**: Discount logic execution at checkout

## Resources

- [Shopify CLI Documentation](https://shopify.dev/docs/apps/tools/cli)
- [Shopify Functions Documentation](https://shopify.dev/docs/api/functions)
- [Theme App Extensions](https://shopify.dev/docs/apps/build/online-store/theme-app-extensions)
- [MongoDB Atlas](https://www.mongodb.com/atlas)
