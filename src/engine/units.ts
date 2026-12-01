// Unit converter tables. Linear units are stored as a factor to the category's base unit.
export type UnitCat = 'length' | 'mass' | 'area' | 'volume' | 'temperature' | 'speed' | 'time' | 'data' | 'energy' | 'pressure';

export interface Unit {
  id: string;
  label: string;
  factor?: number; // value × factor = base unit
}

export const UNITS: Record<UnitCat, Unit[]> = {
  length: [
    { id: 'mm', label: 'mm', factor: 0.001 },
    { id: 'cm', label: 'cm', factor: 0.01 },
    { id: 'm', label: 'm', factor: 1 },
    { id: 'km', label: 'km', factor: 1000 },
    { id: 'in', label: 'in', factor: 0.0254 },
    { id: 'ft', label: 'ft', factor: 0.3048 },
    { id: 'yd', label: 'yd', factor: 0.9144 },
    { id: 'mi', label: 'mi', factor: 1609.344 },
    { id: 'nmi', label: 'nmi', factor: 1852 },
  ],
  mass: [
    { id: 'mg', label: 'mg', factor: 1e-6 },
    { id: 'g', label: 'g', factor: 0.001 },
    { id: 'kg', label: 'kg', factor: 1 },
    { id: 'q', label: 'quintal', factor: 100 },
    { id: 't', label: 't', factor: 1000 },
    { id: 'oz', label: 'oz', factor: 0.028349523125 },
    { id: 'lb', label: 'lb', factor: 0.45359237 },
  ],
  area: [
    { id: 'cm2', label: 'cm²', factor: 1e-4 },
    { id: 'm2', label: 'm²', factor: 1 },
    { id: 'ha', label: 'ha', factor: 1e4 },
    { id: 'km2', label: 'km²', factor: 1e6 },
    { id: 'ft2', label: 'ft²', factor: 0.09290304 },
    { id: 'acre', label: 'acre', factor: 4046.8564224 },
  ],
  volume: [
    { id: 'ml', label: 'mL', factor: 0.001 },
    { id: 'l', label: 'L', factor: 1 },
    { id: 'm3', label: 'm³', factor: 1000 },
    { id: 'tsp', label: 'tsp', factor: 0.00492892 },
    { id: 'tbsp', label: 'tbsp', factor: 0.0147868 },
    { id: 'cup', label: 'cup', factor: 0.2365882365 },
    { id: 'gal', label: 'gal (US)', factor: 3.785411784 },
  ],
  temperature: [
    { id: 'c', label: '°C' },
    { id: 'f', label: '°F' },
    { id: 'k', label: 'K' },
  ],
  speed: [
    { id: 'kmh', label: 'km/h', factor: 1 / 3.6 },
    { id: 'ms', label: 'm/s', factor: 1 },
    { id: 'mph', label: 'mph', factor: 0.44704 },
    { id: 'kn', label: 'kn', factor: 0.514444 },
  ],
  time: [
    { id: 's', label: 's', factor: 1 },
    { id: 'min', label: 'min', factor: 60 },
    { id: 'h', label: 'h', factor: 3600 },
    { id: 'd', label: 'd', factor: 86400 },
    { id: 'wk', label: 'wk', factor: 604800 },
    { id: 'yr', label: 'yr', factor: 31557600 },
  ],
  data: [
    { id: 'b', label: 'B', factor: 1 },
    { id: 'kb', label: 'KB', factor: 1024 },
    { id: 'mb', label: 'MB', factor: 1024 ** 2 },
    { id: 'gb', label: 'GB', factor: 1024 ** 3 },
    { id: 'tb', label: 'TB', factor: 1024 ** 4 },
    { id: 'bit', label: 'bit', factor: 1 / 8 },
    { id: 'mbit', label: 'Mbit', factor: 1e6 / 8 },
  ],
  energy: [
    { id: 'j', label: 'J', factor: 1 },
    { id: 'kj', label: 'kJ', factor: 1000 },
    { id: 'cal', label: 'cal', factor: 4.184 },
    { id: 'kcal', label: 'kcal', factor: 4184 },
    { id: 'wh', label: 'Wh', factor: 3600 },
    { id: 'kwh', label: 'kWh', factor: 3.6e6 },
  ],
  pressure: [
    { id: 'pa', label: 'Pa', factor: 1 },
    { id: 'kpa', label: 'kPa', factor: 1000 },
    { id: 'bar', label: 'bar', factor: 1e5 },
    { id: 'atm', label: 'atm', factor: 101325 },
    { id: 'psi', label: 'psi', factor: 6894.757 },
    { id: 'mmhg', label: 'mmHg', factor: 133.322 },
  ],
};

export function convertUnit(cat: UnitCat, value: number, from: string, to: string): number {
  if (cat === 'temperature') {
    const c = from === 'c' ? value : from === 'f' ? ((value - 32) * 5) / 9 : value - 273.15;
    return to === 'c' ? c : to === 'f' ? (c * 9) / 5 + 32 : c + 273.15;
  }
  const f = UNITS[cat].find((u) => u.id === from)?.factor ?? 1;
  const t = UNITS[cat].find((u) => u.id === to)?.factor ?? 1;
  return (value * f) / t;
}

/** Up to 8 significant digits, no exponent for everyday magnitudes. */
export function fmtNum(v: number): string {
  if (!Number.isFinite(v)) return '—';
  if (v !== 0 && (Math.abs(v) >= 1e12 || Math.abs(v) < 1e-6)) return v.toExponential(4);
  return String(Number(v.toPrecision(8)));
}
