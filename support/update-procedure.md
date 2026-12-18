# Updating Bodeket while the teacher uses it

Every new version of the artifact reloads her open page at its next quiet moment.
A grading run in progress stops and she has to press „בדיקת כל השאר” again.
Her edits are saved as she types and flushed when the page unloads.

So every update goes in three steps:

1. **Before.** Write the notice, then wait about 5 minutes:
   `db_write` `set` `notices/update` = `{ "state": "soon", "at": <now in ms>, "text": "" }`
   A yellow bar under the top menu tells her an update is coming.
   You can put one short Hebrew sentence in `text` about what is coming.
2. **Update.** Run `publish_files` (or `declare_capabilities`).
3. **After.** Write the notice again:
   `db_write` `set` `notices/update` = `{ "state": "done", "at": <now in ms>, "text": "<what changed, one or two Hebrew sentences>" }`
   A green bar tells her what changed. It shows until she closes it, for at most 12 hours.

The rule `notices` is: read `view`, write `admin`.
Only the owner and editors write it.
