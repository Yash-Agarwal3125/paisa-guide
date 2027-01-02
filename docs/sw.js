// Keeps a copy of the whole guide so that it opens without internet. Its scope is the folder it is
// served from (/paisa-guide/), so it cannot see requests for anything else on the same site.
const PREFIX = 'paisa-guide-';
const CACHE = PREFIX + '39ee198d398e';
const FILES = ["./", "accounts.html", "architecture.html", "backup-format.html", "backup.html", "budgets.html", "calculations.html", "data.html", "debts.html", "developer.html", "disaster.html", "encryption.html", "goals.html", "img/about.webp", "img/account-form.webp", "img/accounts.webp", "img/add-details.webp", "img/add.webp", "img/backup-ready.webp", "img/backup.webp", "img/breakdown.webp", "img/budget-form.webp", "img/budget-history.webp", "img/budgets.webp", "img/card-pay.webp", "img/cards.webp", "img/categories.webp", "img/category-form.webp", "img/claim-detail.webp", "img/claims.webp", "img/correct-balance.webp", "img/create-backup.webp", "img/dark.webp", "img/deposit-detail.webp", "img/deposits.webp", "img/desktop.webp", "img/detail.webp", "img/documents.webp", "img/filters.webp", "img/forecast.webp", "img/goal-detail.webp", "img/goal-form.webp", "img/goals.webp", "img/loan-detail.webp", "img/loans.webp", "img/more.webp", "img/overview-budget.webp", "img/overview-charts.webp", "img/overview-month.webp", "img/overview.webp", "img/passphrase.webp", "img/preferences-form.webp", "img/preferences.webp", "img/purchase-detail.webp", "img/purchase-form.webp", "img/purchases.webp", "img/recurring-form.webp", "img/recurring.webp", "img/refund.webp", "img/repay.webp", "img/report-table.webp", "img/reports-compare.webp", "img/reports.webp", "img/restore-summary.webp", "img/safe-spend.webp", "img/schedule-detail.webp", "img/schedules.webp", "img/security.webp", "img/select.webp", "img/set-aside.webp", "img/split-detail.webp", "img/split.webp", "img/storage.webp", "img/subscriptions.webp", "img/transactions.webp", "img/transfer.webp", "img/unlock.webp", "img/welcome.webp", "index.html", "offline-hosting.html", "overview.html", "purchases-documents.html", "recurring.html", "release.html", "reports.html", "search-index.json?v=6ef41d3716", "settings.html", "site.js?v=6ef41d3716", "start.html", "style.css?v=6ef41d3716", "threat-model.html", "transactions.html", "troubleshooting.html", "vault-cleanup.html", "vault-recovery.html", "vault-use.html", "vault.html"];
const ROOT = new URL('./', self.location).pathname;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(FILES.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  // Other sites under the same address share this cache storage: remove only our own old copies.
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(names.filter((n) => n.startsWith(PREFIX) && n !== CACHE).map((n) => caches.delete(n))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith(ROOT)) return;

  if (request.mode === 'navigate') {
    // Pages come from the network first, so that updates arrive.
    event.respondWith(
      fetch(request.url, { cache: 'no-cache' }).catch(async () => {
        const cache = await caches.open(CACHE);
        return (await cache.match(url.pathname)) || (await cache.match('./'));
      }),
    );
    return;
  }
  event.respondWith(
    caches.open(CACHE).then(async (cache) => (await cache.match(request)) || fetch(request)),
  );
});
