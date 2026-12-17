# Deploying `scraper-vps-service` on Dedicated KVM 1 VPS (Ubuntu 24.04)

This server runs **completely isolated** from `lucohire.com` (KVM 2):
- Separate VPS + Separate IP + Separate Root Domain
- Own separate PostgreSQL database (`scraper_v2_db`)
- Enforces `robots.txt` + `1 request / 5 seconds` rate limit
- Pushes clean JSON via HTTPS API to LucoHire KVM 2 (`https://lucohire.com/api/v2-scraper/ingest`)

---

## 1. Install Node.js 22, PostgreSQL, Git, PM2, Nginx

```bash
sudo apt update && sudo apt upgrade -y
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs postgresql postgresql-contrib git nginx certbot python3-certbot-nginx
sudo npm install -g pm2
```

## 2. Create Separate PostgreSQL Database (`scraper_v2_db`)

```bash
sudo -u postgres psql -c "CREATE USER scraper_v2 WITH PASSWORD 'CHANGE_STRONG_DB_PASSWORD';"
sudo -u postgres psql -c "CREATE DATABASE scraper_v2_db OWNER scraper_v2;"
```

## 3. Clone Repo & Configure `.env`

```bash
cd /var/www
git clone <YOUR_NEW_GIT_REPO_URL> lucohire-scraper
cd lucohire-scraper/scraper-vps-service
npm install --omit=dev
cp .env.example .env
```

Update `scraper-vps-service/.env`:

```env
PORT=5050
SCRAPER_API_KEY=<GENERATE_STRONG_64_CHAR_SECRET>

DB_DRIVER=postgres
DATABASE_URL="postgresql://scraper_v2:CHANGE_STRONG_DB_PASSWORD@127.0.0.1:5432/scraper_v2_db"

LUCOHIRE_INGEST_URL=https://lucohire.com/api/v2-scraper/ingest

SCRAPER_SERVER_DOMAIN=your-scraper-domain.com
SCRAPER_SERVER_IP=<KVM1_PUBLIC_IP>
LUCOHIRE_SERVER_DOMAIN=lucohire.com
LUCOHIRE_SERVER_IP=2.25.163.175

RATE_LIMIT_MS=5000
```

## 4. Start with PM2

```bash
pm2 start src/server.js --name lucohire-scraper-v2
pm2 save
pm2 startup
```

## 5. Nginx Reverse Proxy + Free SSL (Separate Domain)

Point your new domain's DNS `A` record to `<KVM1_PUBLIC_IP>`, then create `/etc/nginx/sites-available/scraper`:

```nginx
server {
    listen 80;
    server_name your-scraper-domain.com;

    location / {
        proxy_pass http://127.0.0.1:5050;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/scraper /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d your-scraper-domain.com
```

## 6. Connect LucoHire KVM 2 (`backend/.env`)

On **LucoHire KVM 2** (`2.25.163.175`), set:

```env
SCRAPER_VPS_URL="https://your-scraper-domain.com"
V2_SCRAPER_API_KEY="<SAME_64_CHAR_SECRET>"
V2_SCRAPER_ALLOWED_IPS="<KVM1_PUBLIC_IP>"
```

Then restart LucoHire backend (`pm2 restart lucohire-glitch-backend --update-env`).
