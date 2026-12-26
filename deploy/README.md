# Put ApePola on one Azure server

One virtual machine runs the website, the backend, the background jobs and Redis. The database and the files stay in Azure's own services. After the setup, every push to `main` is tested and goes to the server by itself.

Staging uses `apepola-staging.code-harbor.org` for the website and `apepola-staging-api.code-harbor.org` for the backend. `SERVER_IP` below is the server's public IP address.

## 1. Create the server

Azure portal > **Create a resource** > **Virtual machine**:

| Field | Choose |
|---|---|
| Region | The same as the database (Central US) |
| Image | Ubuntu Server 24.04 LTS, x64 |
| Size | 2 processors and 4 GB memory, such as **B2s** or **B2als_v2**. If Azure refuses one, take a similar one |
| Authentication | SSH public key, username `apepola`, **Generate new key pair** |
| Inbound ports | SSH (22), HTTP (80), HTTPS (443) |
| Disk | Standard SSD, 30 GB |

Azure gives you a `.pem` file once. Keep it safe. It opens the server.

Then open the server's **Public IP address** > **Configuration** and set **Static**.

Cloudflare > **DNS** > **Records** > **Add record**, twice: type `A`, names `apepola-staging` and `apepola-staging-api`, the server's IP address, and **DNS only** (grey cloud). The server gets its own HTTPS certificates, so both records must work before the first deployment.

## 2. Let the server use the database and the files

- Database > **Networking**: add the server's public IP address as start and end.
- Storage account > **Resource sharing (CORS)** > **Blob service**: allowed origin `https://apepola-staging.code-harbor.org`, methods `GET`, `PUT`, `HEAD`, `OPTIONS`, allowed headers `*`, exposed headers `*`, max age `3600`.

## 3. Prepare the server

In PowerShell on your computer, in the `backend` folder:

```powershell
scp -i C:\path\to\key.pem deploy/setup-server.sh apepola@SERVER_IP:
ssh -i C:\path\to\key.pem apepola@SERVER_IP "bash setup-server.sh"
```

Now copy `env.example` to a file outside this project, fill it in, and send it:

```powershell
scp -i C:\path\to\key.pem C:\path\to\server.env apepola@SERVER_IP:/opt/apepola/.env
```

`WEB_URL`, `API_URL`, `REDIS_URL` and `PORT` are not in this file, because `compose.yml` sets them.

## 4. Connect GitHub

Do this in **both** repositories: **Settings** > **Secrets and variables** > **Actions**.

| Kind | Name | Value |
|---|---|---|
| Secret | `DEPLOY_SSH_KEY` | Everything inside the `.pem` file |
| Variable | `DEPLOY_HOST` | `SERVER_IP` |
| Variable | `DEPLOY_USER` | `apepola` |
| Variable | `DEPLOY_KNOWN_HOSTS` | What `ssh-keyscan SERVER_IP` prints, without the lines that start with `#` |

Only in the website's repository, also:

| Kind | Name | Value |
|---|---|---|
| Variable | `SITE_HOST` | `apepola-staging.code-harbor.org` |
| Variable | `API_HOST` | `apepola-staging-api.code-harbor.org` |

Without `DEPLOY_HOST`, GitHub only tests and deploys nothing.

## 5. Deploy

Push the backend first. When it is green in **Actions**, push the website. Then open `https://apepola-staging-api.code-harbor.org/api/health`. It says `"database":"ok"` and `"redis":"ok"`.

Useful commands on the server, in `/opt/apepola`:

| Command | What it does |
|---|---|
| `docker compose ps` | What is running |
| `docker compose logs -f api worker` | What the backend writes |
| `docker compose up -d api worker` | Use a changed `.env` |
| `docker compose exec api node dist/grant-role.js you@example.com admin` | First administrator. Register and verify the account first |
| `docker compose run --rm -e NODE_ENV=development api node dist/sample-data.js` | Sample shops, only for a **test** database |

To go back to an older version, open its run in **Actions** and choose **Re-run all jobs**. The database does not go back.

## Before real customers

- Delete the database firewall rule `0.0.0.0 - 255.255.255.255`.
- Use a new, empty database, the real domain (`SITE_HOST` and `API_HOST` on the server, and the same two variables in the website's repository), and `SEARCH_ENGINES=on`. Then run the website's workflow again, because the address is part of its build.
- PayHere: only live keys work on this server. Sandbox keys stop the backend, on purpose.
