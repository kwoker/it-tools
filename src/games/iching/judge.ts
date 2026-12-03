// 变爻占断：严格按朱熹《易学启蒙》七条规则

import type { CastResult, Judgment, Yao } from './types';

/** 爻位名：初→上，按阴阳称九/六 */
export function lineLabel(idx: number, yao: Yao): string {
  const CN = ['二', '三', '四', '五'];
  if (idx === 0) return yao === 'yang' ? '初九' : '初六';
  if (idx === 5) return yao === 'yang' ? '上九' : '上六';
  return (yao === 'yang' ? '九' : '六') + CN[idx - 1];
}

/** 规则三：三爻变，占两卦卦辞，本卦为贞、之卦为悔 */
function judgeThree(cast: CastResult): Judgment {
  return {
    rule: '三爻变',
    basis: '占本卦及之卦卦辞，以本卦为贞（当前）、之卦为悔（发展）',
    main: cast.benGua.judgement,
    mainLabel: `${cast.benGua.name}卦卦辞（贞）`,
    aux: cast.zhiGua.judgement,
    auxLabel: `${cast.zhiGua.name}卦卦辞（悔）`,
    advice: `前后两卦参看：本卦${cast.benGua.name}观当下，之卦${cast.zhiGua.name}观走向。`,
  };
}

/** 规则六：六爻全变，乾坤用用九用六，余卦占之卦卦辞 */
function judgeSix(cast: CastResult): Judgment {
  if (cast.benGua.name === '乾' || cast.benGua.name === '坤') {
    const isQian = cast.benGua.name === '乾';
    return {
      rule: '六爻变',
      basis: `乾坤两卦占用${isQian ? '九' : '六'}`,
      main: cast.benGua.yong!,
      mainLabel: `${cast.benGua.name}卦用${isQian ? '九' : '六'}`,
      advice: isQian
        ? '六爻全动：群龙无首则吉，满而不居、功成身退方为上策。'
        : '六爻全动：利在永守正道，长久坚贞则吉。',
    };
  }
  return {
    rule: '六爻变',
    basis: '乾坤之外，六爻全变占之卦卦辞',
    main: cast.zhiGua.judgement,
    mainLabel: `${cast.zhiGua.name}卦卦辞`,
    advice: '全卦尽变，局面彻底翻转，以变后之卦论断。',
  };
}

/**
 * 变爻占断入口（朱熹《易学启蒙》七条）：
 * 0 变占本卦卦辞；1 变占本卦变爻辞；2 变占本卦两变爻辞以上爻为主；
 * 3 变贞悔并占；4 变占之卦二不变爻以下爻为主；5 变占之卦不变爻辞；6 变见上
 */
export function judge(cast: CastResult): Judgment {
  const n = cast.changingIdx.length;
  const ben = cast.benGua;
  const zhi = cast.zhiGua;

  switch (n) {
    case 0:
      return {
        rule: '无爻变',
        basis: '六爻皆不变，占本卦卦辞',
        main: ben.judgement,
        mainLabel: `${ben.name}卦卦辞`,
        advice: ben.advice,
      };
    case 1: {
      const i = cast.changingIdx[0]!;
      return {
        rule: '一爻变',
        basis: '以本卦变爻辞占',
        main: ben.lines[i]!,
        mainLabel: `${ben.name}卦 ${lineLabel(i, cast.lines[i]!.yao)}爻辞`,
        advice: `动在一爻，吉凶系于此爻。${ben.advice}`,
      };
    }
    case 2: {
      const [i1, i2] = cast.changingIdx;
      const upperIdx = i2!; // changingIdx 自下而上，后者为上
      return {
        rule: '二爻变',
        basis: '占本卦二变爻辞，以上爻为主',
        main: ben.lines[upperIdx]!,
        mainLabel: `${ben.name}卦 ${lineLabel(upperIdx, cast.lines[upperIdx]!.yao)}爻辞（主）`,
        aux: ben.lines[i1!]!,
        auxLabel: `${ben.name}卦 ${lineLabel(i1!, cast.lines[i1!]!.yao)}爻辞（辅）`,
        advice: '两爻齐动，上爻为最末定论，下爻参看。',
      };
    }
    case 3:
      return judgeThree(cast);
    case 4: {
      const stable = cast.lines
        .map((l, i) => (l.changing ? -1 : i))
        .filter((i) => i >= 0);
      const lowerIdx = stable[0]!;
      return {
        rule: '四爻变',
        basis: '占之卦二不变爻辞，以下爻为主',
        main: zhi.lines[lowerIdx]!,
        mainLabel: `${zhi.name}卦 ${lineLabel(lowerIdx, cast.lines[lowerIdx]!.yao)}爻辞（主）`,
        aux: zhi.lines[stable[1]!]!,
        auxLabel: `${zhi.name}卦 ${lineLabel(stable[1]!, cast.lines[stable[1]!]!.yao)}爻辞（辅）`,
        advice: '四爻皆动大势已易，看变卦中静守的两爻。',
      };
    }
    case 5: {
      const stableIdx = cast.lines.findIndex((l) => !l.changing);
      return {
        rule: '五爻变',
        basis: '占之卦不变爻辞',
        main: zhi.lines[stableIdx]!,
        mainLabel: `${zhi.name}卦 ${lineLabel(stableIdx, cast.lines[stableIdx]!.yao)}爻辞`,
        advice: '五爻尽动，唯余一爻不动，此静爻即全局之锚。',
      };
    }
    case 6:
      return judgeSix(cast);
    default:
      throw new Error(`变爻数非法: ${n}`);
  }
}
