# Private page ideas

Candidates for new signed-in pages. Build them from [template/](template/) (see its README). Tick an item when it's built, and move it to **Done** with a link. Ideas marked `[-]` aren't planned; they're kept, folded, under **Not planned** at the end.

Remember: page code is public; only data saved through `Sync` or Supabase tables is private.

Storage hint after each: **kv** = one synced key (small, whole value), **table** = its own Supabase table with the
usual RLS rule (grows over time, needs querying), **storage** = a private Storage bucket (files).

## Personal records

- [ ] **Reading / wishlist**: books, games and things to buy, with status, priority and price. A "bought" button could match it to the statement charge later.

## Utility

- [ ] **Packing & routine lists**: reusable checklists (trip, gym bag, monthly chores) that reset on each use, unlike the daily tasks.
- [ ] **Snippets vault**: code snippets, commands and templates with tags and one-click copy.
- [ ] **Quotes & highlights**: lines from books, anime, games and songs with source, episode/page and tags; a random one on the hub. *table*

## Home & life admin

- [ ] **Pet care**: feeding schedule, vet visits, vaccines, weight chart and medication doses with reminders. *table*
- [ ] **Trip planner**: itinerary by day, bookings, budget in several currencies (soles, US$, rupiah), documents and a packing list; a map of everywhere visited. *table*

## Tools & infrastructure

- [ ] **Private vault**: notes encrypted in the browser with a passphrase (Web Crypto, AES-GCM) before upload, so even the database only holds ciphertext. For recovery codes, Wi-Fi passwords and similar. *table*
- [x] **Flashcard engine**: done: `/assets/srs.js` (FSRS, card store, offline queue), with an SQL template and example in [flashcards.md](flashcards.md). Any page (art terms, programming, trivia) can now have its own deck. *table*

## Indonesian

- [ ] **Bahasa Indonesia** (`/personal/learning/indonesian/`, in progress: data, Today and Review are built): casual Indonesian for VTubers, chat and social media. Spaced repetition, affixes, drills, sentence mining, slang, lessons and a time log, on a 1-year plan at 5 h a week; data prepared in Python, progress in Supabase. Design: [indonesian.md](indonesian.md), tables: [indonesian-database.md](indonesian-database.md), plan: [indonesian-study-plan.md](indonesian-study-plan.md).

## Third batch

Practical tools and life admin that build on the pages already there, rather than more tracking or stats.

### Dates and reminders

- [ ] **Free trials & return windows**: "trial ends", "return by" and "warranty claim by" dates as another kind in the calendar's + Add popup (like renewals), shown in the countdowns the same way (no Calendar entries). A trial about to turn into a charge is the one reminder that saves money directly. *kv*

### Files and tools

- [ ] **Accounts directory**: which services you have accounts with, the email and username used, the 2FA method and where the recovery codes are (in the vault), but no passwords. Answers "which email did I sign up with?". *kv*

## Done

- [x] **Page hub**: index of all private pages with live status (today's progress, next countdown, latest statement, current expense cycle). [personal/](../personal/)
- [x] **Today**: today's checklist, upcoming countdowns, and a general synced notepad. The notepad also covers the "quick notes / clipboard" idea (paste on one device, copy on another). Now also has everything the Dashboard had (below), which forwards here. [personal/today/](../personal/today/)
- [x] **Dashboard**: month calendar coloured by task completion with a Today button, the selected day's checklist and events, countdowns (⏱ on an event, shown when at most 2 weeks away), exchange rate, to-do list. Events (one-time or recurring), birthdays and renewals (one + Add popup with a switch), daily tasks (with counters) and the list of everything open as popups from the calendar's title row; clicking a countdown opens it for editing. (Replaced the separate Calendar and Birthdays & renewals pages.) Merged into Today: countdowns are a section of the calendar card shown only when something is coming up, and the to-do list shares the checklist's card. `/personal/dashboard/` forwards to [personal/today/](../personal/today/)
- [x] **Bank statements**: BCP credit/debit PDFs parsed locally (`tools/parse-statements.py`), stored in Supabase, with a filterable viewer, categories and notes. Covers the import side of the "money in two currencies" idea. [personal/statements/](../personal/statements/), [statements.md](statements.md)
- [x] **Expenses** (was "Subscriptions"): reads the saved statements and sorts spending into bills & utilities, subscriptions and transport (DiDi), detected automatically with per-line corrections synced across devices. Forecasts the current cycle: real amounts once a statement is imported, estimates before that (fixed amounts repeat, variable bills average the last 3). Yearly payments (Namecheap, Zoho) are due 12 months after their last charge and listed with the yearly total. Also a 12-month history and a searchable "everything else" list. [personal/expenses/](../personal/expenses/), [expenses.md](expenses.md)
- [x] **Spending insights** (on the Expenses page): the month's real spending by category (groceries, food & delivery, games, transfers…) and top merchants, US$ share and biggest charge, each against the 3 months before. Categories from the Statements page take priority over the automatic ones.
- [x] **Expenses on the hub**: the current cycle's estimate on the hub tile, from a small `expense-summary` key the Expenses page saves, so the hub doesn't load any transactions.
- [x] **Shopping list**: items grouped by store (Market, Corner store, Mass, Plaza Vea), free-text amounts, ✓ bought or × removed. Bought items are remembered with their last store and become suggestions that pick that store by themselves. Synced keys `shopping-list` and `shopping-items`; live line on the hub. [personal/shopping/](../personal/shopping/)
- [x] **Renaming lines**: ✎ on any Expenses line. Names live in `expense-lines` next to the original description; the statement rows are never changed. [expenses.md](expenses.md#renaming)
- [x] **Subscription review**: subscriptions running a year or more with their total cost, "Still using" (asks again in 6 months) or "Cancelled" (stops the forecast). [expenses.md](expenses.md#subscription-review)
- [x] **Yearly payments in the Calendar**: kept in step by the Expenses page as yearly events with a countdown. [expenses.md](expenses.md#on-the-calendar)
- [x] **Import reminder**: on the hub, Today and Expenses when a statement should be out but isn't imported. `/assets/statements-due.js`, [expenses.md](expenses.md#import-reminder)
- [x] **Install as an app**: `/personal/` installs from the hub (manifest, icons, network-first service worker), with shortcuts to Today, Expenses and more. [private-pages.md](private-pages.md#installed-app)
- [x] **Birthdays & renewals** (in the calendar's + Add popup; was its own page): documents with an expiry date, how often they're renewed (Renewed, in the edit popup, moves the date on) and an optional earlier reminder; birthdays with an optional year for the age. Both show on the calendar and in every countdown list from 2 weeks before (`Tasks.REMIND_DAYS`), read from their own keys (`renewals`, `birthdays`) at render time, never stored as calendar events, so nothing is doubled. An expired renewal stays in the countdowns until renewed, unless set to lapse. [/assets/tasks.js](../assets/tasks.js)
- [x] **Bookmarks / read later**: link board with tags, search, pinned tiles at the top (usable as a start page) and a Read later inbox. Links shared to the installed app on Android (`share_target` in the manifest), from an iOS Shortcut or from a bookmarklet land in Read later; a link already saved is moved up instead of added twice. Key `bookmarks`; live line on the hub. Now part of the Share page: [personal/share/](../personal/share/) (`/personal/bookmarks/` forwards there)
- [x] **Private file drop**: drop, paste or pick files into a private Storage bucket (one folder per user), with previews, rename, download and delete through signed links. Files shared to the installed app on Android are uploaded here. Now part of the Share page: [personal/share/](../personal/share/) (`/personal/files/` forwards there), [file-drop.md](file-drop.md)
- [x] **Settings page**: theme (dark, light or like the device) and colour for every private page, which hub tiles show, the devices that have been signed in (named, renamable) with "sign out other devices" and "sign out everywhere". Look and tiles in the key `prefs`, applied by `/assets/sync.js` before a page is drawn; devices in `devices`. [personal/settings/](../personal/settings/)
- [x] **Backup & export** (on the Settings page): every synced key and the statement, receipt and Indonesian tables in one JSON file, and a restore that shows what's in the file and upserts the ticked parts (nothing is deleted). The daily-tasks-only backup with merge and CSV moved here from the Dashboard.
- [x] **Share a file** (Share page): a signed link to one file for 1 hour, 1 day, 7 or 30 days, with a QR code and the phone's share sheet. [file-drop.md](file-drop.md#sharing-a-file)
- [x] **Scan to Files** (Share page): photos of paper, corners found and adjustable, straightened, colour/grey/document look, several pages joined into one PDF and uploaded; all in the browser. [file-drop.md](file-drop.md#scanning-paper)

### Groundwork

- [x] Sign-in and cross-device sync for private pages (Supabase). [sync-setup.md](sync-setup.md)
- [x] Page template and guide. [template/](template/)
- [x] Shared look with the main site: theme, hue and shapes in `/assets/base.css`, tool-page layout in `/assets/app.css` (sized like the main site at about 90%; three columns on wide screens for Today), task/calendar feature in `/assets/tasks.js` + `tasks.css` (one shared data set).

## Not planned

<details>
<summary>Ideas set aside (47)</summary>

### Built on what's already tracked

- [-] **Habit insights**: streaks, best/worst weekdays and completion rate per task, from the daily-task history. Read-only, so it adds no new data.

### Expenses page, next steps

- [-] **Card payment due**: the card statement's closing balance (already in `statements.balances`), its due date and how much of it the debit account has paid so far. The forecast covers what's charged; this covers what has to be paid, and when.
- [-] **Price changes**: flag a subscription or fixed bill whose amount changed from the previous month (Microsoft 21.99 → 37.99, Claro 53.90 → 49.90, YouTube creeping up with the exchange rate).
- [-] **Seasonal estimates**: electricity and water swing with the season. Blend the last-3 average with the same month last year once there are two years of data.
- [-] **Budgets**: a monthly limit per group or insight category (transport, food & delivery) with a bar on each tile, plus a days-left-in-cycle pace ("S/ 240 of 300, 9 days to go").
- [-] **Transport stats**: DiDi rides per week, average fare, busiest weekdays (posting dates are in the rows, times aren't).
- [-] **Insight trends**: a 12-month view per insight category (is food delivery growing?), and a click on a category or merchant that opens the Statements viewer filtered to its rows.
- [-] **Income side**: money in (salary, refunds) against money out per month, and the savings rate.

### Personal records

- [-] **Journal**: one entry per day, linked from the Calendar page. Split storage per year (`journal-2026`, `journal-2027`) or use its own table.
- [-] **Mood / sleep log**: one tap a day, shown as a heatmap with the calendar's colour scale.
- [-] **Health**: weight, workouts, medication/supplement checklist; doctor and pharmacy visits could be linked from the Health insight category.
- [-] **Collection**: figures, games, art books and other things owned, with where they're kept, what they cost and a wishlist side. Game purchases are already in the Games insight category.
- [-] **Learning log**: courses, languages or skills with a streak counter (like the daily tasks) and notes.
- [-] **Savings goals**: a target, a date and what's put aside each month, with the Expenses page's yearly "set aside per month" as one goal.
- [-] **People**: gift ideas and small notes per person (sizes, likes, last gift given). Birthdays are done (see **Done**); this could grow from the `birthdays` key.

### Utility

- [-] **Recipes / meal plan**: weekly plan that builds a shopping list. Could compare against the Groceries & snacks insight to see what cooking at home saves over delivery.
- [-] **Focus timer**: a Pomodoro timer whose sessions count toward a daily-task counter.

### Bigger

- [-] **Year in review**: automatic summary combining tasks, watch log, spending and journal.
- [-] **Shared pages**: a second account (e.g. a partner) with a shared list. The database rules currently allow per-user rows only, so this needs a policy change.

### Reflection & time

- [-] **Decision journal**: write down a decision, what you expect to happen and how sure you are (50–95%), plus a "check back" date that becomes a Calendar countdown. Scoring old decisions shows how well calibrated you are. *table*
- [-] **Weekly review**: a short guided form every Sunday (what went well, what didn't, three priorities for next week), with last week's priorities shown so they can be ticked off. *table*
- [-] **Letters to future me**: write a note and seal it until a date; it can't be opened early (the page hides it, and it's stored encrypted with a passphrase). *table*
- [-] **Life in weeks**: every week of a life as one small square, past weeks filled, milestones marked and labelled. A quiet perspective page. *kv*
- [-] **"Last time I…"**: days since haircut, changing the toothbrush, calling family, backing up the PC; each with a target interval, turning amber then red when overdue. One tap resets it. *kv*
- [-] **Idea garden**: project and content ideas that "ripen": new ones sit for a week before they can be promoted, old ones get a monthly prompt to keep, merge or compost. *kv*

### Games & hobbies

- [-] **Gacha tracker**: per game (Wuthering Waves, Arknights, Genshin, Reverse 1999…), pity counter, guaranteed status, premium currency, pull history and current banners with their end dates as Calendar countdowns. *table*
- [-] **Daily check-ins**: games and apps with a daily reset (login rewards, dailies, energy), each with its server's reset time shown as a local countdown, and a checkbox that clears at that reset rather than at midnight. *kv*
- [-] **Tonight picker**: answer "how much time / how much energy / alone or with friends", get a game, show or book from your own lists, with a reroll and a "not this" that remembers. *kv*
- [-] **Commissions**: art commissions in progress: artist, what was ordered, price and currency, paid/deposit, stage (queued, sketch, final), delivery files. *table + storage*
- [-] **Art practice**: timed gesture/figure drawing sessions from your own reference folder, random prompts, and a practice log with thumbnails to see progress over months. *table + storage*

### Home & life admin

- [-] **Plants**: watering and fertilising intervals per plant, a photo timeline, and a "water today" list. *kv + storage*
- [-] **Bucket list**: things to do once, with a photo and date when done, grouped by place or theme. *kv*
- [-] **Home maintenance**: interval chores that aren't daily (filters, descaling, deep cleaning, pet supplies), with "due in" bars, the next ones on Today. *kv*
- [-] **Where is it?**: a searchable home inventory of *where things are* (which box has the HDMI cables), with optional photos. *table + storage*
- [-] **Restock**: things that run out on a rhythm (coffee, toothpaste, cat litter). Learns the usual interval from when they're ticked off on the Shopping list and puts them back on the list when they're due. *kv*
- [-] **Manuals & warranties**: devices and appliances with model, serial number, purchase date, and the receipt and manual from the Files bucket; the warranty end shows up as a renewal date without being entered twice. Pairs with **Where is it?**. *kv + storage*

### Across all pages

- [-] **Quick search (Ctrl+K)**: one box on every private page that searches tasks, events, notes, statements and expense lines, and jumps to the right page.
- [-] **Reminders**: browser notifications for countdowns, yearly payments and the import reminder, while a private page is open.

### Dates and reminders

- [-] **Orders & deliveries**: things ordered online with the shop, a tracking link and the expected date; a countdown until it arrives, red once it's late, and "Received" clears it. Could be filled in from a shared link. *kv* *Set aside: an event added by hand on the calendar is enough, if anything.*
- [-] **Push reminders**: browser notifications for countdowns, arriving with the app closed: Web Push from a scheduled Supabase Edge Function that reads the same countdown data. *table (push subscriptions)* *Set aside: not wanted (built once, then removed).*

### Money

- [-] **IOUs**: money lent to or borrowed from friends, with currency, date and a "settled" tick; the open total per person. Could live on the **People** page. *kv* *Set aside: a note or to-do item covers it.*
- [-] **Currency converter**: soles, US$ and rupiah (and others) at the rate Today already shows; a small "what's this in soles" box, handy for the Trip planner and US$ prices. *none*

### Tools & infrastructure

- [-] **Personal wiki**: Markdown pages with `[[links]]` and backlinks, for notes that outgrow the notepad. *table*
- [-] **Time zones**: friends and places with their local time and "good time to message?" shading, handy for Discord friends abroad. *kv*
- [-] **On this day**: everything from this date in earlier years across pages (events, finished tasks, journal, quotes added, places visited). *reads other pages*
- [-] **Quick capture**: add a task, link or note from the phone without opening the site. On Android the share target already takes links (to Bookmarks) and files (to Files); what's left is tasks and notes, and iOS (a Shortcut posting to a small Supabase Edge Function with a personal token). *table* *Set aside: mostly there already (Android's Share sends links to Bookmarks and files to Files); only tasks, notes and iOS were missing.*
- [-] **Dev toolbox**: small tools that run only in the browser: JSON format/validate, Base64 and URL encode, timestamps to dates, UUIDs, a regex tester and colour conversion. Pairs with **Snippets vault**. *none*

</details>
