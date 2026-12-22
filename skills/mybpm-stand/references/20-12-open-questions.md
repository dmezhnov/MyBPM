## 12. Open questions

The record-format questions moved with the format itself — `MYBPM-IMPORTS.md` §20.

- The create-record iframe URL in a browser with no stand login: does it open, and whose record is it (§5m)?
- §5n settings kinds: how to unset a migration monitor BO; what the `languageTag` an import writes
  into every language changes; whether an org unit (`D-<id>` + its record line) resolves on ANOTHER stand; TELEPHONY,
  IN/OUT_MIGRATION, APPEARANCE imports (need a provider / Kafka / ownership).
- §5n OTP: whether «Создать нового пользователя в текущей компании» makes this company's row the stand-wide one
  (OTP sign-ups land in it, other companies can no longer change theirs — needs a second company); what an OTP
  sign-in creates on a stand with a real SMS provider.
- §5n: how to clear a messenger chat registry once set (the API ignores `null`); why Telegram's `isConnected` turned
  `true` with no field values set (WhatsApp stayed `false`); the per-BO telephony and
  Kafka migration lists (need a provider / Kafka).
- §5o: whether the other 13 settings
  kinds (physical removal, messengers, offline …) round-trip through `CompanySettingsStructDto` like
  `SCRIPT_SETTINGS`, and whether they too REPLACE the stand's list; what caused the one-minute 502 after a TEST call.
- Processes: does a `SCHEDULED` run way ever fire (`startTime` a few minutes ahead, poll for a new process
  record); a process local method called from a Script figure, and whether publishing or copying a version
  carries it; what `go` does on a DEV record standing in a Form; a Form timer (`createTimer` 1 min, watch
  `load-process-steps`).
- Renaming a method (the hat's name input = `Set blocks.<hat>.methodName`): do its callers keep translating?
  Call it from a hook, rename it, `translate-script` the hook. Does a global method's body reach «эта инстанция»
  (`__gsm_self__`), and how is it written in the def?
- Rights: the head / employees / department flags of «Из поля» (second non-admin login, one flag at a time,
  `totalHits`); whether a «Пользователи» record created by the §6a draft cycle or by an xlsx sends the invitation (a probe
  user only with the user's OK and an address they own — it mails a real person); switching tenant as a multi-company user (look for a company-selector call).
- Records: the empty value of `save-boi-value` for non-date types (`""`, `null`, `[]` on a probe record,
  `load-boi-values`); whether `save-boi-value` stores a bare option id (one call + read-back); a rollback of an
  applied records import (look for `bo-transfer/*rollback*`); deleting a dictionary row still used by records'
  dropdowns (re-read a record); whether mass change (§6c) and `copy-bo-instance` run the BO's scripts (a field
  script that counts, then each action once) and whether a duplicate copies the participants.

- Whether a `CHECKLIST`'s items can be carried by an archive at all (an undocumented key?) or whether the
  exporter simply omits them — see trap 42.
- SIGNATURE: what clears `signFieldUnsupported` for MASS signing — nothing on the stand does (§5i), a
  vendor question — and what a real signing (OTP code / EDS through NCALayer) writes into the record.
