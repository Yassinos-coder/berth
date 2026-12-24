# Status pages and incidents

A status page shows the people who use your software what is up, what is not, and what you are doing about it. No sign-in is needed to read it.

## Create a page

Open **Settings → Networking → New status page** (owners and admins).

- **Title** and **Address**: the page is served at `/status/<address>` on the panel.
- **Services shown**: pick them one by one, and change the list later. Give a service a **public name** to hide its internal one.
- **Custom domain** (optional): see below.
- **Page is online**: turn it off to take the page down without losing its history.

## Custom domain

1. Add an `A` record for the domain, for example `status.example.com`, pointing at the **panel server**.
2. Enter the domain on the status page and save. Ports 80 and 443 must be open; the certificate is issued automatically.

That domain shows only the status page. The proxy answers 404 to everything else there, including the sign-in page and the API. A domain already used by the panel or by a proxy host is refused.

## Report an incident

Open **Incidents** in the sidebar and choose **Report incident** (owners, admins and deployers). Set the impact, the status and the affected services, and write the message visitors will read.

Post updates as you learn more. An update with the status **Resolved** closes the incident. The page shows open incidents and those resolved in the last 30 days. Deleting an incident (owners and admins) removes it and its history.

## Checks and uptime history

Each service on a published page is checked once a minute. Every check adds a rectangle on the right of the service's row, which shows the last 60. Point at one, tap it, or focus the row and use the arrow keys to read it. A rectangle is green when all was well, yellow for a degraded service, a minor incident or maintenance, and red for an outage or a major or critical incident.

The percentage beside the row covers 90 days, kept per day (UTC). History starts when the service is first added to a page. A redeploy does not count as downtime; a crashed, stopped or unhealthy service, or an offline server, does.

## Languages

Each page lists the languages it offers: English, French, Spanish, Arabic, Chinese, Hindi,
Portuguese, Russian, Bengali, German, Japanese and Indonesian. Tick them in the page’s settings and
pick the default. A visitor gets their browser’s language when it is ticked, can switch with the menu
at the top, and Arabic reads right to left.

Only the page’s own words are translated. Titles, descriptions, service names and incident updates
show as you wrote them.
