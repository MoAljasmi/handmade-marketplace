# Baytna (بيتنا) – Handmade Products Marketplace

**INT424 E-Commerce – Final Project (Project 3: Handmade Products Marketplace)**

Baytna ("our home" in Arabic) is an online marketplace that brings the products of home businesses in the UAE together in one place: handmade jewelry, decorations, candles, accessories and gifts. Its tagline is «من بيوتهم إلى بيتك» ("from their homes to yours"). Customers can search the catalogue, browse the home businesses, buy products, follow their orders and review the items they bought. Home businesses register on the site, and once an administrator approves them they add and manage their own products.

The website is bilingual: Arabic (right to left, the default) and English (left to right). The language switch in the header and footer changes the whole interface, including the product data, and the choice is remembered on the visitor's device.

| | |
|---|---|
| **GitHub repository** | https://github.com/MoAljasmi/handmade-marketplace |
| **Live website (GitHub Pages)** | https://moaljasmi.github.io/handmade-marketplace/ |
| **Branches** | `main` is the published version (GitHub Pages builds from `main` / root); `staging` is where changes are tested before they are published |
| **Database** | Supabase project (PostgreSQL, Auth, Storage, REST API); the full script is in [`database/database.sql`](database/database.sql) |

## Team

| Name | Student ID |
|---|---|
| Mohammed Aljasmi | 202120214 |
| Mohamad Ahmad Altamimi | 202210797 |
| Ahmed Burhan | 202220266 |
| Omar Ashraf Salem | 202120085 |
| Abdulrahman Bamadhaf | 202210848 |

## Main features

- **Home page**: categories, featured products and home businesses read from the database. The sign-up banner is hidden from customers who are logged in, and the "Sell on Baytna" banner from customers who already have a home business.
- **Product catalogue from Supabase**: products, categories, prices, stock and ratings are read from the database (nothing is hardcoded).
- **Categories, search, filters and sorting**: keyword search, category filter, sort by price, rating, date or name.
- **Smart search**: several keywords at once (every word must match), price range, minimum rating, "in stock only", plus one-click shortcuts such as "In stock under AED 100". All filters run as database queries.
- **Product details** with stock status, materials, the home business that made it and related products.
- **Home businesses**: a page that lists every home business and a page for each one with its emirate, description, products, prices and ratings, read from the `businesses` and `product_catalog` tables in Supabase.
- **Sell on Baytna** (`sell.html`): a logged-in customer registers a home business (name in Arabic and English, emirate, description) and accepts the conditions for selling. The request starts as *Under review*; the owner can follow it and edit the details there, and a rejected request goes back for review when it is edited. One business per account.
- **Manage business** (`account.html`): once the business is approved, its owner edits the business details (names, emirate, descriptions) from their account and reaches My products and the business page from there.
- **My products** (`my-products.html`): the owner of an approved business adds, edits and deletes their own products (category, names and descriptions in both languages, materials, price, stock), uploads product photos to Supabase Storage and sees their units sold and revenue. The page also lists the orders that include their products (order number, date, products and quantities, emirate and status). When the products are prepared the seller presses **Ready for pickup** (one click); the page never shows the customer's name, phone or address, because Baytna collects the products and delivers them. Products that were already ordered cannot be deleted (foreign key), so the seller sets their stock to 0 instead.
- **Registration and login** with Supabase Auth.
- **Shopping cart** saved in `localStorage`, with prices and stock re-checked against the database.
- **Checkout**: the order is saved in `orders` and the products in `order_items`; the database sets the real prices, checks and reduces stock and calculates totals (5% VAT included, AED 15 delivery, free from AED 200).
- **Order confirmation** page and **My account** page (order history, cancel a pending order, edit saved details).
- **Reviews and ratings** (Project 3 additional feature): only verified buyers can review, one review per product, and customers can edit or delete their own review.
- **Analytics dashboard** for administrators: total sales, orders, average order value, customers, home businesses, ratings, revenue by category, revenue over the last 14 days, orders by status, best sellers, top rated and low-stock products with a restock form. Administrators also approve or reject the home business requests here.
- **Order management** (dashboard): administrators see every order with the delivery details and its products grouped by home business, so an order with products from several businesses shows which ones are ready and which are still preparing. When a business marks its products ready, the administrator records the pickup from it (one click). The first ready business moves the order to *Processing*; after the last pickup it becomes *Out for delivery*, and the administrator marks it *Delivered*. Orders can be cancelled until they are out for delivery (the products go back in stock). The **To do** filter shows the orders waiting for a pickup or a delivery. Database rules allow only these steps. Customers see the status in My account, and sellers see it on My products.
- **Confirm window**: actions that can't be undone (cancelling an order, rejecting a business, deleting a product) open one small window to confirm, instead of asking for a second click.
- **Arabic and English**: one click switches the language and the page direction (RTL / LTR). Products, categories and makers are stored in both languages in the database.
- **Real product photos** and the Baytna visual identity (palm green, warm ivory and clay; Noto Kufi Arabic, Noto Sans Arabic and Noto Sans).
- **Responsive design** for mobile, tablet and desktop (checked at 360, 768 and 1440 px), visible keyboard focus and 44 px touch targets.

## Technologies

| Technology | Used for |
|---|---|
| HTML5 | Page structure and forms |
| CSS3 | Layout, right-to-left and left-to-right support with logical properties, responsive design (`css/style.css`) |
| Google Fonts | Noto Kufi Arabic (Arabic headings), Noto Sans Arabic (Arabic text) and Noto Sans (English) |
| JavaScript | Application logic (`js/`) |
| Supabase (PostgreSQL) | Database, views, triggers and functions |
| Supabase Auth | Registration and login |
| Supabase Storage | Product photos uploaded by sellers (`product-images` bucket) |
| Supabase REST API | All reads and writes through `supabase-js` |
| Row Level Security | Protecting customer data and each seller's products |
| Chart.js | Dashboard charts |
| GitHub / GitHub Pages | Source control and hosting |

## Project structure

```
handmade-marketplace/
├── index.html               Home: categories and featured products
├── products.html            Shop: search, filters, sorting, smart search
├── product-detail.html      Product details, reviews and ratings
├── projects.html            Home businesses list
├── project.html             One home business and its products
├── about.html               About, delivery, payment and privacy
├── sell.html                Register a home business and the conditions for selling
├── my-products.html         Sellers: add, edit and delete their own products
├── login.html / register.html
├── cart.html                Shopping cart
├── checkout.html            Delivery details and payment method
├── order-confirmation.html  Order summary after checkout
├── account.html             Order history and saved details
├── dashboard.html           Analytics, orders and business approvals (administrators only)
├── css/style.css
├── js/
│   ├── config.js            Supabase URL and publishable key
│   ├── i18n.js              Arabic / English switch (tr, loc, applyLanguage)
│   ├── app.js               Supabase client, header, footer, helpers
│   ├── auth.js              Register and log in
│   ├── cart.js              Cart (localStorage) and cart page
│   ├── checkout.js          Saves orders and order items
│   ├── home.js / products.js / product-detail.js
│   ├── projects.js / project.js
│   ├── sell.js              Home business registration (INSERT / UPDATE businesses)
│   ├── business-form.js     Business form shared by sell.html and account.html
│   ├── my-products.js       Seller products (INSERT / UPDATE / DELETE product, Storage upload)
│   ├── account.js / confirmation.js / dashboard.js
├── images/brand/            Baytna logo kit (primary, reversed, mono, icon) and house pattern
├── images/categories/       Category illustrations
├── database/database.sql    Tables, RLS policies, triggers, functions and sample data
├── docs/erd.svg / .png / .pdf  Entity relationship diagram
├── docs/screenshots/        Screenshots of every page (desktop, tablet and mobile)
└── README.md
```

## Database structure

![Entity relationship diagram of the Baytna database](docs/erd.svg)

The ERD is also available as [PNG](docs/erd.png) and [PDF](docs/erd.pdf).

| Table | Purpose | Key columns |
|---|---|---|
| `category` | Product categories | `category_id` PK, `name`, `name_ar`, `slug` |
| `businesses` | Home businesses (sellers) | `business_id` PK, `owner_id` FK → customers (unique: one business per account), `name`, `name_ar`, `city`, `description`, `description_ar`, `status` (pending / approved / rejected), `reviewed_at` |
| `product` | Handmade products | `product_id` PK, `category_id` FK → category, `business_id` FK → businesses, `name`, `name_ar`, `price`, `stock`, `image_url` |
| `customers` | Customer profiles (1-to-1 with Supabase Auth users) | `customer_id` PK/FK → auth.users, `full_name`, `email`, `is_admin` |
| `orders` | Orders | `order_id` PK, `customer_id` FK → customers, `status`, shipping details, `subtotal`, `vat`, `delivery_fee`, `total` |
| `order_items` | Products in each order | `order_item_id` PK, `order_id` FK → orders, `product_id` FK → product, `quantity`, `unit_price`, `ready_at`, `picked_up_at` |
| `reviews` | Ratings and reviews | `review_id` PK, `product_id` FK → product, `customer_id` FK → customers, `rating` 1–5, `comment` |

Relationships: a category has many products; a customer owns at most one home business; a business has many products; a customer has many orders and reviews; an order has many order items; a product appears in many order items and has many reviews.

The view `product_catalog` joins products with their category, their business and their average rating, and is used by the shop, the smart search and the home business pages (it shows the business name as `artisan` / `artisan_ar`). The function `get_dashboard_stats()` returns the dashboard figures to administrators only, `get_seller_stats()` returns a seller's units sold and revenue for their own products only, `get_seller_orders()` returns the order lines of a seller's products without any customer details, `mark_order_ready()` lets a seller mark their products in an order as ready, `confirm_pickup()` lets an administrator record the pickup from one business (and moves the order to out for delivery after the last one), and `review_business()` lets an administrator approve or reject a pending business.

Text that customers read is stored twice: in English (`name`, `description`, `materials`) and in Arabic (`name_ar`, `description_ar`, `materials_ar`), in `product`, `businesses` and `category`. The website reads the column that matches the chosen language, and the smart search looks in both.

## REST API operations

| Operation | Table | Where |
|---|---|---|
| SELECT | `product_catalog`, `category` | Home, shop, product page, home businesses (`home.js`, `products.js`, `product-detail.js`, `projects.js`, `project.js`) |
| SELECT | `businesses` | Sell on Baytna and My account (own business), home business page, dashboard (pending requests with the owner's contact details) |
| SELECT | `orders` + `order_items` | My account, order confirmation, dashboard (all orders, administrators only) |
| INSERT | `orders`, `order_items` | Checkout (`checkout.js`) |
| INSERT | `reviews` | Product page – write a review |
| INSERT | `businesses` | Sell on Baytna – register a home business (`sell.js`) |
| INSERT | `product` | My products – add a product, with its photo uploaded to Storage (`my-products.js`) |
| UPDATE | `customers` | My account – save details; checkout – save address |
| UPDATE | `orders.status` | My account – cancel a pending order; dashboard – mark an order delivered or cancel it (administrators only) |
| UPDATE | `reviews` | Product page – edit your review |
| UPDATE | `product.stock` | Dashboard – restock (administrators only) |
| UPDATE | `businesses` | Sell on Baytna – edit a request under review; My account – Manage business after approval |
| UPDATE | `product` | My products – edit name, description, price, stock or photo |
| DELETE | `reviews` | Product page – delete your review |
| DELETE | `product` | My products – delete a product that was never ordered |
| RPC | `get_dashboard_stats`, `review_business`, `confirm_pickup`, `is_admin` | Dashboard, header |
| RPC | `get_seller_stats`, `get_seller_orders`, `mark_order_ready`, `has_approved_business` | My products, header |

## Screenshots

Screenshots of the main features are in [`docs/screenshots`](docs/screenshots). Pages were captured at 1440 px (desktop), 768 px (tablet) and 360 px (mobile), in Arabic and English.

![Home page in Arabic](docs/screenshots/01-home-desktop.png)

| # | Screenshot | What it shows |
|---|---|---|
| 1 | [Home (Arabic)](docs/screenshots/01-home-desktop.png) | Categories, featured products and home businesses from Supabase |
| 2 | [Home (English)](docs/screenshots/02-home-desktop-en.png) | The same page after the language switch (left to right) |
| 3 | [Home on mobile](docs/screenshots/03-home-mobile.png) | Responsive layout at 360 px |
| 4 | [Products](docs/screenshots/04-products-desktop.png) | Catalogue with search, category, price, rating, stock and sort filters |
| 5 | [Smart search: keywords](docs/screenshots/05-search-keywords.png) | "candle clay": every keyword must match, 1 product found |
| 6 | [Smart search: price range](docs/screenshots/06-search-price.png) | Candles between AED 80 and 120, cheapest first, 3 products found |
| 7 | [Smart search: rating and stock](docs/screenshots/07-search-rating-stock.png) | Rated 3 stars or more and in stock, 2 products found |
| 8 | [Products on mobile](docs/screenshots/08-products-mobile.png) | Filters and product grid at 360 px |
| 9 | [Product details](docs/screenshots/09-product-desktop.png) | Price, stock, maker, reviews and rating summary |
| 10 | [Product on mobile (English)](docs/screenshots/10-product-mobile-en.png) | Product page in English at 360 px |
| 11 | [Home businesses](docs/screenshots/11-projects-desktop.png) | Every approved home business with its product count and prices |
| 12 | [One home business](docs/screenshots/12-project-desktop.png) | A business page with its products |
| 13 | [About on tablet](docs/screenshots/13-about-tablet.png) | About, delivery, payment and privacy at 768 px |
| 14 | [Register](docs/screenshots/14-register-desktop.png) | Supabase Auth registration form |
| 15 | [Log in on mobile](docs/screenshots/15-login-mobile.png) | Supabase Auth login form |
| 16 | [Cart](docs/screenshots/16-cart-desktop.png) | Cart saved in localStorage, prices re-checked against the database |
| 17 | [Cart on mobile (English)](docs/screenshots/17-cart-mobile-en.png) | Cart at 360 px |
| 18 | [Sell on Baytna](docs/screenshots/18-sell-desktop.png) | Home business registration and the conditions for selling |
| 19 | [Checkout](docs/screenshots/19-checkout-desktop.png) | Delivery details, payment on delivery, totals with 5% VAT |
| 20 | [Order confirmation](docs/screenshots/20-order-confirmation.png) | Order saved in `orders` and `order_items` |
| 21 | [My account](docs/screenshots/21-account-desktop.png) | Saved details, the customer's business and order history |
| 22 | [My products](docs/screenshots/22-my-products-desktop.png) | Seller figures, own products and orders with the Ready for pickup step |
| 23 | [Add a product](docs/screenshots/23-add-product-form.png) | Seller form (INSERT into `product`, photo upload to Storage) |
| 24 | [Dashboard for a non-admin](docs/screenshots/24-dashboard-not-admin.png) | A customer who opens the dashboard link sees "Administrators only" |
| 25 | [GitHub repository](docs/screenshots/25-github-repo.png) | Public repository with the source code |
| 26 | [Live website](docs/screenshots/26-live-site.png) | The site served over HTTPS by GitHub Pages |
| 27 | [GitHub Pages settings](docs/screenshots/27-github-pages-settings.png) | Deployed from `main` / root, HTTPS enforced |
| 28 | [RLS policies](docs/screenshots/28-supabase-policies.png) | Row Level Security policies in Supabase |
| 29 | [Table editor](docs/screenshots/29-supabase-table-editor.png) | The `product` table in Supabase |
| 30 | [Analytics dashboard](docs/screenshots/30-dashboard-analytics.png) | Key figures, revenue by category, revenue over 14 days, orders by status, best sellers, top rated and low stock with a restock form |
| 31 | [Order management](docs/screenshots/31-dashboard-orders.png) | All orders with their products grouped by home business (customer names, phones and addresses replaced with sample values) |
| 32 | [Home business requests](docs/screenshots/32-dashboard-requests.png) | The approval list for new home businesses (empty when no request is waiting) |

## Setup instructions

### 1. Supabase

1. Create a project at https://supabase.com (keep the database password private).
2. Open **SQL Editor → New query**, paste the whole of `database/database.sql` and click **Run**. This creates the tables, RLS policies, triggers, functions, the `product-images` storage bucket and the sample data (13 approved home businesses with 20 products).
3. Go to **Project Settings → API** (or **API Keys**) and copy the **Project URL** and the **publishable** (or legacy **anon**) key.
4. Open `js/config.js` and replace `YOUR_PROJECT_URL` and `YOUR_PUBLISHABLE_OR_ANON_KEY`. Never use the service-role key.
5. In **Authentication → URL Configuration**, set the **Site URL** to the GitHub Pages address so confirmation e-mails open the live site. For quick testing you can turn off **Confirm email** under **Authentication → Sign In / Providers → Email**.
6. Register on the website, then make your account an administrator to open the dashboard:

   ```sql
   update public.customers set is_admin = true where email = 'your-email@example.com';
   ```

### 2. Run locally

Open the folder in GitHub Codespaces or VS Code and serve it with any static server, for example the **Live Server** extension, or:

```
python -m http.server 5500
```

Then open http://localhost:5500.

### 3. Deploy to GitHub Pages

Repository **Settings → Pages → Build and deployment → Deploy from a branch → `main` / `(root)` → Save**. After a minute the site is live at https://moaljasmi.github.io/handmade-marketplace/.

## Security review

| # | Risk | Why it is dangerous | How we prevent it |
|---|---|---|---|
| 1 | Exposing secret keys | The service-role key bypasses all security | Only the publishable key is in `config.js`; the service-role key and database password are never in the code |
| 2 | Reading other customers' data | Names, phones and addresses are personal data (UAE PDPL) | RLS: customers can only select their own row in `customers`, `orders` and `order_items` |
| 3 | Changing prices or totals from the browser | A user could pay AED 1 for any product | Column privileges block `unit_price`, `total` and `is_admin`; triggers copy the real price and calculate totals on the server |
| 4 | Modifying another user's orders, reviews, business or products | Fraud, fake activity, a seller changing a competitor's prices | RLS `with check (customer_id = auth.uid())`; a customer can only move their own order from `pending` to `cancelled`, a seller can only mark their own products in an order as ready (`mark_order_ready()`), only administrators can record a pickup (`confirm_pickup()`) or a delivery, the ready and pickup columns are not writable from the browser, and a trigger allows only the next step (no skipping, going back, shipping before every business handed over its products, or cancelling an order out for delivery); a seller can only add, edit or delete products of their own **approved** business (`owns_business()`), cannot move a product to another business or feature it, and cannot approve their own business (`status` is not writable; only `review_business()` for administrators changes it) |
| 5 | Fake reviews and script injection | Misleads customers; stored XSS can steal sessions | Reviews require a real purchase (RLS); one review per product; every value is HTML-escaped before display; input is validated in the form and by database `check` constraints |
| 6 | Uploading harmful or oversized files | Malware, storage abuse, overwriting other sellers' photos | The `product-images` bucket accepts only JPG, PNG and WebP up to 2 MB; storage policies allow uploads only into a folder named after the seller's own user id, and only for an approved business; `image_url` must start with `https://` or `images/` |
| 7 | Exposing seller identities | Visitors could link a shop to a customer account | Visitors are granted only the public columns of `businesses` (no `owner_id`); owner contact details are visible to administrators only |

## Notes

- Sellers upload photos of their own products, which are saved in Supabase Storage and linked through `image_url` in the `product` table.
- The interface text is written in the HTML in Arabic, with the English text in `data-en` attributes; text built in JavaScript uses `tr("عربي", "English")`, and database text uses `loc(row, "name")`, which picks `name_ar` or `name`.
- No real payments are processed. Customers pay by cash or card on delivery, and card numbers are never collected.
