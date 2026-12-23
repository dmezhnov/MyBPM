/** Builds a Block IDE script (the clipboard JSON of MYBPM-IMPORTS.md §0S) statement by statement — for the tests of the script lint. */
type Dto = Record<string, unknown>;
export class Script {
  n = 0; blocks: Record<string, Dto> = {}; expressions: Record<string, Dto> = {};
  id() { return `t${String(++this.n).padStart(4, "0")}`.padEnd(16, "0"); }
  block(d: Dto) { const i = this.id(); this.blocks[i] = d; return i; }
  expr(d: Dto) { const i = this.id(); this.expressions[i] = d; return i; }
  text(value: string) { return this.expr({ type: "ExprValue", exprValueType: "CONST", constType: "String", value }); }
  num(value: string) { return this.expr({ type: "ExprValue", exprValueType: "CONST", constType: "BigDecimal", value }); }
  ref(varBlockId: string) { return this.expr({ type: "ExprValue", exprValueType: "VAR_REF", varBlockId }); }
  self() { return this.expr({ type: "ExprValue", exprValueType: "THIS_PROCESS", constType: "BoiRefCode" }); }
  act(leftExprId: string, actId: string) { return this.expr({ type: "ExprAct", leftExprId, actId }); }
  field(of: string, code: string) { return this.act(of, `F-${code}-K-DYN-S-boi_fields`); }
  value(of: string) { return this.act(of, "F-VALUE-K-DYN-R-D-S-boi_fields"); }
  op(opType: string, leftExprId: string, rightExprId: string, ...more: string[]) {
    return this.expr({ type: "ExprOp", opType, leftExprId, rightExprId, more: Object.fromEntries(more.map((exprId, i) => [this.id(), { opType, order: 10 * (i + 1), exprId }])) });
  }
  let(varName: string, valueExprId: string) { return this.block({ type: "BlockNewVar", varName, valueExprId }); }
  set(leftExprId: string, rightExprId: string) { return this.block({ type: "BlockAssign", leftExprId, rightExprId }); }
  if(ifExprId: string, ...then: string[]) { return this.block({ type: "BlockIf", ifExprId, thenBlockId: this.chain(then) }); }
  chain(ids: string[]) { ids.forEach((x, i) => { if (ids[i + 1]) this.blocks[x].downBlockId = ids[i + 1]; }); return ids[0]; }
  loop(elementVarName: string, srcExprId: string, body: (loop: string) => string[]) {
    const i = this.block({ type: "BlockForeach", elementVarName, srcExprId });
    this.blocks[i].bodyBlockId = this.chain(body(i));
    return i;
  }
  next(circleBlockId: string) { return this.block({ type: "BlockExit", exitType: "FROM_CIRCLE_ITER", circleBlockId }); }
  /** The whole file: the entry-point hat, the statements, the exit from the method; pure ASCII (0S.3). */
  file(...body: string[]): string {
    const start = this.chain([this.block({ type: "BlockFixEntryPoint" }), ...body, this.block({ type: "BlockExit", exitType: "FROM_METHOD" })]);
    return ascii({ copiedType: "SCRIPT_BLOCKS", mouseX: 1, mouseY: 1, startBlockIds: [start], blocks: this.blocks, expressions: this.expressions });
  }
}
export const ascii = (v: unknown) => JSON.stringify(v).replace(/[^\x00-\x7f]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
