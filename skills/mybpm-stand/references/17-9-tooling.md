## 9. Tooling

**Read this section only when** you patch an xlsx by hand or move files through Google Drive.

### xlsx with a spreadsheet library

- The Excel table `displayName` must be Latin (`Table1`…) — a Cyrillic one makes Excel offer to «repair».
- `tableColumns` names must match the header cells exactly, else Excel «repairs» the file. When inserting
  columns, rebuild `tableColumns` by header name and extend the table `ref`, the autoFilter and the
  conditional-format `sqref`.
- **A library's load-and-save DROPS Google's `xl/metadata` part** → if it must survive, patch the XML inside the zip
  instead of loading the workbook.
- Moving rows: move the values AND the row heights together; leave cell styles bound to the row
  index when stripes are explicit per-row fills.
- Appended rows get no style (no borders, looks foreign) — copy the style from a sample row. MyBPM stand
  rows have thin left/bottom borders (whether the importer cares about data-row borders was never tested;
  its header detection uses freeze/double border, `MYBPM-IMPORTS.md` §19.1).
- **A spreadsheet library does not widen an existing table**: after adding or removing rows update BOTH the sheet
  `dimension` and the table `ref` (e.g. `A1:D35`), otherwise Excel reports the table as broken. A hand-made
  sheet without a table part needs only `dimension` `[C]`.
- **A header cell left out of the XML loses its column** `[C]`: writing only the non-empty header cells drops the
  last header row's empty ones, and a column whose cell is missing from that row is not read — no error, its
  values are lost. Write a cell for every column of every header row.
- Readers of such sheets are usually positional — adding a column means updating every reader.

### Google Sheets grid cropping — UNSOLVED, postponed

Google-exported xlsx keep the visible grid size in `xl/metadata` (protobuf `f1="1.0"`, `f3={f1="1",
f2=sheetId, f4=rows, f5=cols}`), linked through `workbook.xml.rels` type
`http://customschemas.google.com/relationships/workbookmetadata`, a `Content_Types` override
`application/binary` and `workbook.xml` `<extLst><ext uri="GoogleSheetsCustomDataVersion2">`.

- Do not retry: hidden columns H:XFD + `zeroHeight` still show cells outside the table, and injecting
  that metadata after a library save does not crop either.
- **Verification methods that prove NOTHING, do not repeat them**: Drive import with conversion + export
  back (1000 rows for ours and for a genuine example alike, even with the example's raw metadata swapped
  in); counting columns in the export (Google omits default-width columns); ODS export (pads to
  1048576×1024); the Sheets API with rclone's token (403 SERVICE_DISABLED).
- Hypothesis: genuinely cropped files are produced by Google itself. Reliable fix: convert to a Google
  Sheet, delete the rows/columns outside the table, File → Download → xlsx. **Do not keep tweaking
  `xl/metadata`.**

### Google Drive via rclone

- Remote `gdrive-personal` is the working route: `rclone copy <src> gdrive-personal: --drive-root-folder-id
  <folderId>`; filters `--include "*.xlsx"`; verify with `rclone check --size-only`; delete with
  `rclone deletefile`. Upload raw xlsx (no conversion). A folder shared view-only gives 403 — edit access
  is required.
- **Shared drives** are invisible to `rclone lsf` and `rclone backend drives` (empty) and are addressable
  only by id. Upload into a shared-drive ROOT with `--drive-root-folder-id <driveId>` (**not**
  `--drive-team-drive`), and only after the rclone account has been added as a MEMBER (before that:
  `drives.get` 404, copy «The caller does not have permission»). A folder's `driveId` metadata reveals the
  drive id — ask for the id/link instead of walking the tree.
- Shared-drive sharing: the drive root cannot be link-shared at all, only members; objects inside can be
  link-shared only if the role is Manager/Content manager, the drive allows non-members and the Workspace
  admin permits it. A shared drive can only be created by a Workspace account.
- rclone's shared client_id is being retired and hits `rateLimitExceeded` — if uploads start failing,
  give the remote its own client_id.

