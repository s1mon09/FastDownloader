/**
 * 在线工具：常用单位换算
 */

export type UnitCategory = 'length' | 'weight' | 'data' | 'time' | 'temperature';

export interface UnitDef {
  id: string;
  label: string;
}

export const UNIT_GROUPS: Record<UnitCategory, { label: string; units: UnitDef[] }> = {
  length: {
    label: '长度',
    units: [
      { id: 'm', label: '米 m' },
      { id: 'km', label: '千米 km' },
      { id: 'cm', label: '厘米 cm' },
      { id: 'mm', label: '毫米 mm' },
      { id: 'mile', label: '英里 mile' },
      { id: 'ft', label: '英尺 ft' },
      { id: 'in', label: '英寸 in' },
      { id: 'yd', label: '码 yd' },
    ],
  },
  weight: {
    label: '重量',
    units: [
      { id: 'kg', label: '千克 kg' },
      { id: 'g', label: '克 g' },
      { id: 't', label: '吨 t' },
      { id: 'lb', label: '磅 lb' },
      { id: 'oz', label: '盎司 oz' },
    ],
  },
  data: {
    label: '数据',
    units: [
      { id: 'B', label: '字节 B' },
      { id: 'KB', label: 'KB' },
      { id: 'MB', label: 'MB' },
      { id: 'GB', label: 'GB' },
      { id: 'TB', label: 'TB' },
    ],
  },
  time: {
    label: '时间',
    units: [
      { id: 'ms', label: '毫秒 ms' },
      { id: 's', label: '秒 s' },
      { id: 'min', label: '分钟 min' },
      { id: 'h', label: '小时 h' },
      { id: 'day', label: '天 day' },
    ],
  },
  temperature: {
    label: '温度',
    units: [
      { id: 'C', label: '摄氏度 °C' },
      { id: 'F', label: '华氏度 °F' },
      { id: 'K', label: '开尔文 K' },
    ],
  },
};

/** 非温度单位的基准倍率：长度→米、重量→千克、数据→字节、时间→秒 */
const FACTORS: Record<Exclude<UnitCategory, 'temperature'>, Record<string, number>> = {
  length: { m: 1, km: 1000, cm: 0.01, mm: 0.001, mile: 1609.344, ft: 0.3048, in: 0.0254, yd: 0.9144 },
  weight: { kg: 1, g: 0.001, t: 1000, lb: 0.45359237, oz: 0.028349523125 },
  data: { B: 1, KB: 1024, MB: 1024 ** 2, GB: 1024 ** 3, TB: 1024 ** 4 },
  time: { ms: 0.001, s: 1, min: 60, h: 3600, day: 86400 },
};

function toCelsius(value: number, unit: string): number {
  if (unit === 'C') return value;
  if (unit === 'F') return (value - 32) * (5 / 9);
  if (unit === 'K') return value - 273.15;
  throw new Error('不支持的温度单位');
}

function fromCelsius(value: number, unit: string): number {
  if (unit === 'C') return value;
  if (unit === 'F') return value * (9 / 5) + 32;
  if (unit === 'K') return value + 273.15;
  throw new Error('不支持的温度单位');
}

export function convertUnit(
  value: number,
  category: UnitCategory,
  from: string,
  to: string,
): number {
  if (!Number.isFinite(value)) throw new Error('请输入有效数字');
  if (category === 'temperature') {
    return fromCelsius(toCelsius(value, from), to);
  }
  const factors = FACTORS[category];
  const fromFactor = factors[from];
  const toFactor = factors[to];
  if (!fromFactor || !toFactor) throw new Error('不支持的单位');
  return (value * fromFactor) / toFactor;
}

/** 结果格式化：保留最多 8 位有效小数，避免 0.30000000000000004 */
export function formatUnitResult(value: number): string {
  if (!Number.isFinite(value)) return '—';
  if (value === 0) return '0';
  const rounded = Number(value.toPrecision(10));
  if (Math.abs(rounded) >= 1e15 || Math.abs(rounded) < 1e-9) {
    return rounded.toExponential(6);
  }
  return String(rounded);
}
