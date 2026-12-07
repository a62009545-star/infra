import { describe, expect, it } from 'vitest';
import { asScalar, evaluate, FormulaError, FormulaSyntaxError, parseFormula, type EvalContext, type Scalar } from './formula';

const cols: Record<string, Scalar[]> = {
  Circle: ['Delhi', 'delhi', 'Kerala', 'Punjab', null],
  Impact: ['SA', 'NSA', 'SA', 'SA', 'NSA'],
  Res: [2, 4, 10, '6', null],
  Start: ['2025-03-01 10:00:00', '2025-03-02 00:00:00', '2025-03-05 12:00:00', 'bad', null],
  Up: ['2025-03-01 12:30:00', '2025-03-02 06:00:00', '2025-03-05 13:00:00', null, null],
  Remarks: ['Fiber cut near hub', 'Power', 'fiber splice', '', null],
};

function ctx(row: number | null): EvalContext {
  return { rowCount: 5, row, column: (n) => cols[n], cache: new Map() };
}
const agg = (f: string) => asScalar(evaluate(parseFormula(f), ctx(null)));
const at = (f: string, row: number) => asScalar(evaluate(parseFormula(f), ctx(row)));

describe('formula engine – aggregates', () => {
  it('SUM / AVERAGE / COUNT family', () => {
    expect(agg('=SUM([Res])')).toBe(22);
    expect(agg('=AVERAGE([Res])')).toBe(5.5);
    expect(agg('=COUNTA([Circle])')).toBe(4);
    expect(agg('=COUNTBLANK([Res])')).toBe(1);
    expect(agg('=COUNTUNIQUE([Circle])')).toBe(3);
    expect(agg('=MEDIAN([Res])')).toBe(5);
    expect(agg('=MAX([Res])-MIN([Res])')).toBe(8);
  });
  it('COUNTIF(S) / SUMIF(S) / AVERAGEIF(S) with Excel criteria', () => {
    expect(agg('=COUNTIF([Circle],"Delhi")')).toBe(2); // case-insensitive
    expect(agg('=COUNTIFS([Circle],"delhi",[Impact],"SA")')).toBe(1);
    expect(agg('=COUNTIF([Res],">=4")')).toBe(3);
    expect(agg('=COUNTIF([Impact],"<>SA")')).toBe(2);
    expect(agg('=COUNTIF([Remarks],"*fiber*")')).toBe(2);
    expect(agg('=COUNTIF([Circle],"")')).toBe(1);
    expect(agg('=SUMIF([Impact],"SA",[Res])')).toBe(18);
    expect(agg('=SUMIF([Res],">3")')).toBe(20);
    expect(agg('=SUMIFS([Res],[Impact],"SA",[Circle],"<>Punjab")')).toBe(12);
    expect(agg('=AVERAGEIF([Impact],"SA",[Res])')).toBe(6);
    expect(agg('=MAXIFS([Res],[Impact],"SA")')).toBe(10);
  });
  it('array arithmetic and SUMPRODUCT', () => {
    expect(agg('=SUMPRODUCT(([Impact]="SA")*1)')).toBe(3);
    expect(agg('=SUM(IF([Impact]="SA",1,0))')).toBe(3);
    expect(agg('=ROUND(COUNTIF([Impact],"SA")/COUNTA([Impact])*100,1)')).toBe(60);
  });
});

describe('formula engine – row (calculated column) mode', () => {
  it('row references and logic', () => {
    expect(at('=[@Res]*2', 0)).toBe(4);
    expect(at('=[Res]*2', 1)).toBe(8); // bare ref outside aggregates = this row
    expect(at('=IF([@Res]>4,"Delayed","OK")', 2)).toBe('Delayed');
    expect(at('=IF(AND([@Impact]="SA",[@Res]<5),"Quick SA","Other")', 0)).toBe('Quick SA');
    expect(at('=UPPER(LEFT([@Circle],3))&"-"&[@Impact]', 2)).toBe('KER-SA');
    expect(at('=ISNUMBER(SEARCH("fiber",[@Remarks]))', 0)).toBe(true);
    expect(at('=ISBLANK([@Circle])', 4)).toBe(true);
  });
  it('bare refs inside aggregates use the whole column (Excel table semantics)', () => {
    expect(at('=COUNTIF([Circle],[@Circle])', 0)).toBe(2);
    expect(at('=[@Res]/SUM([Res])', 2)).toBeCloseTo(10 / 22);
  });
  it('date arithmetic uses serial numbers', () => {
    expect(at('=([@Up]-[@Start])*24', 0)).toBeCloseTo(2.5);
    expect(at('=HOURSBETWEEN([@Start],[@Up])', 1)).toBeCloseTo(6);
    expect(at('=MONTH([@Start])', 0)).toBe(3);
    expect(at('=TEXT([@Start],"yyyy-mm")', 2)).toBe('2025-03');
    expect(at('=[@Start]>DATE(2025,3,2)', 2)).toBe(true);
  });
  it('errors', () => {
    expect(at('=[@Res]/0', 0)).toBeInstanceOf(FormulaError);
    expect(at('=IFERROR([@Res]/0,-1)', 0)).toBe(-1);
    expect(at('=([@Up]-[@Start])*24', 3)).toBeInstanceOf(FormulaError);
    expect(at('=[@Nope]', 0)).toEqual(new FormulaError('#REF!'));
    expect(() => parseFormula('=FOO(1)')).toThrow(FormulaSyntaxError);
    expect(() => parseFormula('=SUM([Res]')).toThrow(FormulaSyntaxError);
    expect(() => parseFormula('=Circle')).toThrow(FormulaSyntaxError);
  });
});
