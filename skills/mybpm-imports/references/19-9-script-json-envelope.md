## 9. Script JSON envelope

- A copied/pasted fragment is JSON with `copiedType: "SCRIPT_BLOCKS"`, roots in `startBlockIds`, plus a
  `blocks` map and an `expressions` map, both keyed by id. Several roots in one fragment are syntactically
  possible; a multi-method paste was never tested `[U]`.
- Ids are 16 characters of letters, digits, `@` and `~` (`zngRL2KpAU1YQ4tn`, `CnTkEwA@Ybn4tOeF`,
  `9qzhdpJfhU~cu4Uj`). `[C]`
- **External references are not part of the fragment**: `actId`, `targetArrowId`, `boiId` point outside the
  JSON — a dangling-reference checker must skip them.
- **A copied fragment gets fresh block and expression ids** on every copy, so its ids match nothing in an
  export. To tell which script of an archive it came from, compare the act codes (`F-…-K-…` names in
  `ExprAct`), variable names and constant texts with each `ScriptDefStructDto`. Nothing in common = the
  fragment is from another process, or from a version on the stand that differs from the export (an export
  is a snapshot); say that, and keep what the archive proves (§5c «Check what the person says»). `[I]`
- A process script is the same shape plus `startBlockIds` holding entry points and other top-level keys a
  block patch must not touch. Size reference: 684 blocks / 1726 expressions ≈ 554 KB.
- **The same two maps ride inside a structure archive** as `ScriptDefStructDto.blocks` / `.expressions`,
  with `"@class": "…bo.process.block.BlockNewVarStruct"` in place of `"type": "BlockNewVar"` and no
  envelope at all — §5d, which is also how to read a live script off a stand without the IDE. `[C]`

