# Files on the Share page (`personal/share/`)

The Files part of the Share page (which also holds bookmarks): a private file drop for scans, receipts and documents. Files go to a **private Supabase Storage bucket**, not the
`kv` table, so they don't count against key sizes and aren't copied into the browser. Assumes
[sync-setup.md](sync-setup.md) is done.

- Each file is stored as `<your user id>/<file name>` in the bucket `files`. The rules below let a signed-in user
  read, add, rename and delete only files in their own folder, the same idea as the `kv` row rule.
- The page lists the folder on each visit and opens files through **signed links** that stop working after an
  hour. Anyone holding a signed link can open that file until it expires, so don't paste them anywhere.
- Names are cleaned to what Storage accepts (accents dropped, unusual characters become `_`). A name that's
  taken gets ` (2)`. Pasted screenshots are named by date.
- Deleting is permanent (the button asks for a second tap). There's no bin.
- The page needs the network; the service worker never caches Storage requests.

## Shared from other apps

On Android, with the Personal app installed from Chrome, **Share → Personal** in any app (gallery, screenshot
preview, files) uploads the files here. The service worker ([personal/sw.js](../personal/sw.js)) takes the share,
keeps the files in the browser's `personal-share` cache and opens this page, which uploads them the same way as a
drop. Each one is removed from the cache once uploaded (or skipped for being over 50 MB). If you're signed out or
offline they wait there and go up on the next visit to the page.

The service worker has to be running for this, which it is once the app has been opened from the hub. A share
right after a fresh install may fail once; share again.

## Sharing a file

**Share** on a file makes a signed link that works for 1 hour, 1 day, 7 or 30 days, with a QR code to scan from
another phone, **Copy link**, and the phone's share sheet where there is one. Whoever has the link can open that one
file without an account until it expires. Storage can't cancel a single link early, but renaming or deleting the
file stops every link to it (the link names the file's path). The QR code is drawn by `qrcode-generator` from
jsDelivr, loaded only when the popup first opens.

## Scanning paper

**Scan** in the header opens the scanner ([personal/share/scan.js](../personal/share/scan.js)). On a phone it opens
the camera; on a computer it asks for image files.

1. Each photo opens with four corners already placed on the paper (it looks for the bright area that stands out
   from the background). Drag them onto the paper's corners if they're off, **Rotate** if needed, then **Use this
   page**. **Whole photo** uses the photo as it is.
2. **+ Add a page** for more. Pages can be moved earlier (‹), adjusted again or removed.
3. **Colour**, **Grey** or **Document** (grey with the paper pushed to white and the text darkened) applies to every page.
4. **Save PDF to Files** joins the pages into one PDF, A4 wide and as tall as each page, and uploads it like a drop.

Everything happens in the browser; only the PDF is uploaded. Photograph the paper from above on something darker
than it, with even light, for the best corners and contrast. Pages are about 170 dpi JPEGs, so a page is typically
150–400 KB.

## One-time setup: create the bucket and its rules

In Supabase: **SQL Editor → New query**, paste, **Run**. It should say *Success. No rows returned*. It's safe to
run again: an existing `files` bucket is set to private with the 50 MB limit, and the four rules are replaced.

```sql
-- Private bucket (public = false: no file is reachable without a signed-in user or a signed link).
-- 50 MB per file, the most Supabase's free plan allows.
insert into storage.buckets (id, name, public, file_size_limit)
values ('files', 'files', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

drop policy if exists "files: own folder, read" on storage.objects;
drop policy if exists "files: own folder, add" on storage.objects;
drop policy if exists "files: own folder, change" on storage.objects;
drop policy if exists "files: own folder, delete" on storage.objects;

-- Only the signed-in user's own folder: the first part of the path must be their user id.
create policy "files: own folder, read" on storage.objects
  for select to authenticated
  using (bucket_id = 'files' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "files: own folder, add" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'files' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Needed for renaming (a move is an update)
create policy "files: own folder, change" on storage.objects
  for update to authenticated
  using (bucket_id = 'files' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'files' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "files: own folder, delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'files' and (storage.foldername(name))[1] = (select auth.uid())::text);
```

Check it under **Storage**: the bucket `files` should show as **Private**. Until this is run, the page says the
bucket isn't set up.

If the bucket already existed before this setup, check under **Storage → Policies** that it has no other rules
for `files` (for example one allowing `anon` or `public` to read). Rules are combined with OR, so an extra, wider
rule would still let others in. Delete any besides the four above.

## Limits on the free plan

- **1 GB** of files in total (the page shows how much is used), **50 MB** per file.
- Downloads count toward the project's monthly egress (5 GB). Image previews in the list are only loaded for
  images under 4 MB, to keep that low.
- Removing a user in **Authentication → Users** doesn't delete their files. Empty their folder under **Storage** first.
