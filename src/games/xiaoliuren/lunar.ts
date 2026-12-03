// lunar-typescript 桥接层：公历 → 农历/时辰换算
// 单独隔离成文件：小程序复刻时替换此层即可，engine 不依赖外部库

import { Lunar } from 'lunar-typescript';
import { ZHI_NAMES } from './config';
import type { DivineInput } from './types';

/** 农历换算结果 */
export interface LunarInfo {
  /** 农历年（数字） */
  year: number;
  /** 农历月 1-12（闰月已按流派约定取当月绝对值） */
  month: number;
  /** 农历日 1-30 */
  day: number;
  /** 时辰地支序号 0=子 */
  hourZhi: number;
  /** 展示用文案，如「二〇二五年 闰六月初三 巳时」 */
  label: string;
}

/**
 * 公历日期 → 农历信息
 * 流派约定：闰月按当月论（取绝对值）；时辰 23-1 点为子时，日期不因晚子时换日
 */
export function solarToLunar(date: Date): LunarInfo {
  const lunar = Lunar.fromDate(date);
  const month = Math.abs(lunar.getMonth()); // getMonth 闰月为负，小六壬按当月论
  const leap = lunar.getMonth() < 0;
  const day = lunar.getDay();
  const hourZhi = hourZhiFromDate(date);
  return {
    year: lunar.getYear(),
    month,
    day,
    hourZhi,
    label: `${lunar.getYearInChinese()}年 ${leap ? '闰' : ''}${lunar.getMonthInChinese()}月${lunar.getDayInChinese()} ${ZHI_NAMES[hourZhi]}时`,
  };
}

/** 日期 → 时辰地支序号（0=子）。23-1 点子时，每两小时一辰 */
export function hourZhiFromDate(date: Date): number {
  return Math.floor((date.getHours() + 1) / 2) % 12;
}

/** 用农历信息直接构造占卜输入（页面手选农历时用） */
export function lunarInput(month: number, day: number, hourZhi: number): DivineInput {
  return { mode: 'lunar', lunar: { month, day, hourZhi } };
}
